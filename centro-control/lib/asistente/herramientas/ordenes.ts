import "server-only";
import { unaFila } from "@/lib/db";
import { fecha, n } from "@/lib/formato";
import { existencias, sugerenciaDespacho } from "@/lib/repos/inventario";
import type { Contexto } from "../responder";
import type { Propuesta, Respuesta } from "../tipos";

// Herramienta «proponer_movimiento»: la IA prepara un TRASLADO o una SALIDA con
// datos reales y aquí se valida antes de mostrarla. La validación definitiva la
// hace otra vez POST /api/v1/movimientos (y la función SQL registrar_movimiento)
// cuando la persona confirma: la IA nunca registra nada por su cuenta.

export type EntradaPropuesta = {
  tipo: "TRASLADO" | "SALIDA";
  sku: string;
  origen: string;
  destino?: string;
  lote?: string;
  estiba?: string;
  cantidad?: number;
  motivo?: string;
};

type Resultado = { ok: true; respuesta: Respuesta } | { ok: false; error: string };

export async function prepararPropuesta(ctx: Contexto, e: EntradaPropuesta, puedeOrdenar: boolean): Promise<Resultado> {
  if (!puedeOrdenar) {
    return { ok: false, error: "La persona tiene rol de solo consulta: no puede registrar movimientos. Debe pedirlo a un operador o supervisor." };
  }

  const sku = e.sku.trim().toUpperCase();
  const producto = ctx.productos.find((p) => p.sku === sku);
  if (!producto) return { ok: false, error: `El SKU ${e.sku} no está en el catálogo de esta bodega.` };

  const origen = buscarUbicacion(ctx, e.origen);
  if (!origen) return { ok: false, error: `La ubicación de origen ${e.origen} no existe en esta bodega.` };

  let filas = (await existencias(ctx.empresa.id, { sku, ubicacion: origen, lote: e.lote?.trim() || undefined })).filter((f) => f.cantidad > 0);
  if (!filas.length) {
    return { ok: false, error: `No hay ${producto.nombre}${e.lote ? ` del lote ${e.lote}` : ""} en ${origen}. Consulta primero dónde está con ubicacion_producto.` };
  }

  const lotes = [...new Set(filas.map((f) => f.lote))];
  if (lotes.length > 1) {
    const detalle = lotes.map((l) => `${l} (vence ${fecha(filas.find((f) => f.lote === l)!.fecha_vencimiento)})`).join(", ");
    return { ok: false, error: `En ${origen} hay varios lotes de ${producto.nombre}: ${detalle}. Indica cuál mover.` };
  }

  const advertencias: string[] = [];
  if (e.estiba) {
    const conEstiba = filas.filter((f) => f.estiba_codigo.toUpperCase() === e.estiba!.trim().toUpperCase());
    if (!conEstiba.length) return { ok: false, error: `La estiba ${e.estiba} no está en ${origen}.` };
    filas = conEstiba;
  } else if (filas.length > 1) {
    advertencias.push(`En ${origen} hay ${filas.length} estibas de este lote; se propone la ${filas[0].estiba_codigo || "primera"}.`);
  }

  const fila = filas[0];
  const cantidad = e.cantidad ?? fila.cantidad;
  if (!Number.isInteger(cantidad) || cantidad <= 0) return { ok: false, error: "La cantidad debe ser un número entero positivo." };
  if (cantidad > fila.cantidad) {
    return { ok: false, error: `Solo hay ${n(fila.cantidad)} unidades del lote ${fila.lote} en ${origen}; no se pueden mover ${n(cantidad)}.` };
  }
  const caducado = fila.estado_lote === "CADUCADO";

  let destino: string | undefined;
  if (e.tipo === "SALIDA") {
    if (caducado) {
      return { ok: false, error: `El lote ${fila.lote} está caducado: no se despacha. Solo puede ir al puesto de caducados (zona CAD).` };
    }
    // FEFO: avisar si hay otro lote que vence antes
    const primero = (await sugerenciaDespacho(ctx.empresa.id, sku, 1)).plan[0];
    if (primero && primero.lote !== fila.lote && new Date(primero.fecha_vencimiento).getTime() < new Date(fila.fecha_vencimiento).getTime()) {
      advertencias.push(`Por FEFO debería salir primero el lote ${primero.lote} (vence ${fecha(primero.fecha_vencimiento)}, en ${primero.ubicacion}).`);
    }
  } else {
    if (!e.destino) return { ok: false, error: "Falta la ubicación de destino del traslado." };
    destino = buscarUbicacion(ctx, e.destino);
    if (!destino) return { ok: false, error: `La ubicación de destino ${e.destino} no existe en esta bodega.` };
    if (destino === origen) return { ok: false, error: "El origen y el destino son la misma ubicación." };

    const d = await unaFila<{ activo: boolean; capacidad: number | null; estibas: number; zona: string; zona_tipo: string; compatible: boolean }>(
      `SELECT u.activo, u.capacidad_estibas AS capacidad, z.nombre AS zona, z.tipo::text AS zona_tipo,
              zona_compatible($3::clase_temperatura, z.tipo) AS compatible,
              (SELECT count(DISTINCT e.estiba_codigo) FROM existencias e WHERE e.ubicacion_id = u.id AND e.cantidad > 0)::int AS estibas
       FROM ubicaciones u JOIN zonas z ON z.id = u.zona_id
       WHERE u.empresa_id = $1 AND u.codigo = $2`,
      [ctx.empresa.id, destino, producto.clase_temperatura],
    );
    if (!d) return { ok: false, error: `La ubicación de destino ${destino} no existe en esta bodega.` };
    if (!d.activo) return { ok: false, error: `${destino} está fuera de servicio.` };
    if (caducado && d.zona_tipo !== "CADUCADOS") {
      return { ok: false, error: `El lote ${fila.lote} está caducado: solo puede ir al puesto de caducados (zona CAD), no a ${d.zona}.` };
    }
    if (!d.compatible) {
      return { ok: false, error: `${producto.nombre} es ${producto.clase_temperatura.toLowerCase()} y no puede ir a ${d.zona} (${destino}). Busca una posición compatible con «espacios».` };
    }
    if (d.capacidad != null && d.estibas >= d.capacidad) {
      return { ok: false, error: `${destino} está llena (${d.estibas} de ${d.capacidad} estibas). Busca otra posición con «espacios».` };
    }
  }
  if (fila.estado_lote === "FEFO" && e.tipo === "TRASLADO" && !caducado) {
    advertencias.push(`El lote vence pronto (${fecha(fila.fecha_vencimiento)}): conviene despacharlo primero.`);
  }

  const propuesta: Propuesta = {
    tipo: e.tipo,
    sku,
    producto: producto.nombre,
    lote: fila.lote,
    cantidad,
    origen,
    destino,
    estiba: fila.estiba_codigo || undefined,
    motivo: (e.motivo?.trim() || "Orden preparada por el asistente de IA").slice(0, 300),
    referencia: "ASISTENTE-IA",
    advertencias,
  };

  const accion = e.tipo === "SALIDA" ? `Salida de **${n(cantidad)} ${producto.nombre}** desde **${origen}**` : `Traslado de **${n(cantidad)} ${producto.nombre}** de **${origen}** a **${destino}**`;
  return {
    ok: true,
    respuesta: {
      intencion: "PROPUESTA",
      texto: `${accion} (lote **${fila.lote}**). Toca **Confirmar** para enviarla.`,
      tabla: {
        columnas: ["Dato", "Valor"],
        filas: [
          ["Orden", e.tipo === "SALIDA" ? "Salida" : "Traslado"],
          ["Producto", `${producto.nombre} (${sku})`],
          ["Lote", `${fila.lote} · vence ${fecha(fila.fecha_vencimiento)}`],
          ["Cantidad", n(cantidad)],
          ["Origen", origen],
          ...(destino ? [["Destino", destino]] : []),
          ...(propuesta.estiba ? [["Estiba", propuesta.estiba]] : []),
        ],
      },
      sugerencias: ["¿Qué productos están próximos a vencer?", "¿Hay espacios libres?"],
      propuesta,
    },
  };
}

function buscarUbicacion(ctx: Contexto, codigo: string) {
  const c = codigo.trim().toUpperCase();
  return ctx.ubicaciones.find((u) => u.toUpperCase() === c);
}
