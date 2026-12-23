import "server-only";
import { consulta } from "@/lib/db";
import { n } from "@/lib/formato";
import { calcularPlan, type EstibaPlan, type Motivo, type PosicionPlan, type StockPlan } from "./plan-bodega";
import type { Contexto } from "./responder";
import type { Celda, Respuesta } from "./tipos";

// Plan de optimización por espacio y por tipo de producto: lee las estibas, las
// posiciones y el stock de la empresa y arma la lista de traslados con
// calcularPlan (lógica pura en plan-bodega.ts). No mueve nada: cada traslado se
// confirma por separado (la IA puede prepararlo con «proponer_movimiento»).

const MOTIVO: Record<Motivo, { texto: string; tono: "critico" | "advertencia" | "info" | "primario" }> = {
  CADUCADO: { texto: "Caducado a CAD", tono: "critico" },
  FEFO: { texto: "FEFO al nivel 1", tono: "advertencia" },
  PESO: { texto: "Pesada al nivel 1", tono: "info" },
  AGRUPAR: { texto: "Juntar lote", tono: "primario" },
};

export async function datosPlan(empresa: number, zonas: string[] = []) {
  const [estibas, posiciones, stock] = await Promise.all([
    consulta<EstibaPlan>(
      `SELECT ubicacion, zona_codigo AS zona, zona_tipo::text AS zona_tipo, rack, nivel, posicion,
              sku, producto, lote, estiba_codigo AS estiba, cantidad::int AS cantidad, peso_kg::float8 AS peso_kg,
              estado_lote::text AS estado_lote, dias_para_vencer::int AS dias_para_vencer
       FROM v_existencias WHERE empresa_id = $1 ORDER BY ubicacion, estiba_codigo`,
      [empresa],
    ),
    consulta<PosicionPlan>(
      `SELECT u.codigo, z.codigo AS zona, z.tipo::text AS zona_tipo, u.rack, u.nivel, u.posicion,
              u.capacidad_estibas AS capacidad, u.activo,
              count(DISTINCT e.estiba_codigo)::int AS estibas
       FROM ubicaciones u JOIN zonas z ON z.id = u.zona_id
       LEFT JOIN existencias e ON e.ubicacion_id = u.id
       WHERE u.empresa_id = $1
       GROUP BY u.id, z.codigo, z.tipo`,
      [empresa],
    ),
    consulta<StockPlan>(
      `SELECT sku, producto, cantidad, cantidad_caducada, stock_minimo, stock_maximo, estado::text AS estado
       FROM v_stock_producto WHERE empresa_id = $1 ORDER BY sku`,
      [empresa],
    ),
  ]);
  return { estibas, posiciones, stock, zonas };
}

export async function planOptimizacion(ctx: Contexto, zonas: string[] = []): Promise<Respuesta> {
  const d = await datosPlan(ctx.empresa.id);
  const plan = calcularPlan(d.estibas, d.posiciones, d.stock);
  // Con zonas pedidas, solo los traslados que salen de ellas (los caducados también)
  const traslados = zonas.length
    ? plan.traslados.filter((t) => zonas.some((z) => t.origen.startsWith(`${z}-`)))
    : plan.traslados;

  const racks = plan.ocupacion.filter((z) => ["CONGELADO", "REFRIGERADO", "SECO"].includes(z.zona_tipo));
  const usadas = racks.reduce((s, z) => s + z.estibas, 0);
  const total = racks.reduce((s, z) => s + z.capacidad, 0);
  const cuenta = (m: Motivo) => traslados.filter((t) => t.motivo === m).length;

  const lineas: string[] = [];
  lineas.push(
    `Los racks usan **${n(usadas)} de ${n(total)} posiciones** (${total ? Math.round((100 * usadas) / total) : 0} %): ` +
    racks.map((z) => `${z.zona} ${z.uso} %`).join(", ") + ".",
  );
  if (!traslados.length) {
    lineas.push("La bodega ya está ordenada: no hay caducados fuera de CAD, FEFO arriba, estibas pesadas en altura ni lotes repartidos.");
  } else {
    lineas.push(
      `Plan de **${traslados.length} traslados**, en este orden: ` +
      [
        cuenta("CADUCADO") && `**${cuenta("CADUCADO")}** caducados a CAD (primero, por seguridad)`,
        cuenta("FEFO") && `**${cuenta("FEFO")}** FEFO al nivel 1 para despacharlas primero`,
        cuenta("PESO") && `**${cuenta("PESO")}** estibas pesadas al nivel 1`,
        cuenta("AGRUPAR") && `**${cuenta("AGRUPAR")}** para juntar ${n(plan.lotes_repartidos)} lotes repartidos en varios racks`,
      ].filter(Boolean).join("; ") + ".",
    );
    lineas.push("Cada producto se queda en su zona de temperatura; ningún destino está lleno en el momento de su traslado.");
  }
  if (plan.posiciones_reestibando) {
    lineas.push(`Si además se reestiban en una sola las estibas pequeñas de un mismo lote, se liberan **${n(plan.posiciones_reestibando)} posiciones** más.`);
  }
  if (plan.caducados_en_cad.estibas) {
    lineas.push(`En CAD quedan **${plan.caducados_en_cad.estibas} estibas** vencidas (${n(plan.caducados_en_cad.unidades)} u) pendientes de baja.`);
  }
  if (plan.reponer.length) {
    lineas.push("Reponer: " + plan.reponer.map((r) => `**${r.producto}** (${n(r.vigente)} de mínimo ${n(r.minimo)}; pedir ~${n(r.sugerido)})`).join(", ") + ".");
  }
  if (plan.sobrestock.length) {
    lineas.push("No pedir (sobrestock): " + plan.sobrestock.map((r) => `**${r.producto}** (${n(r.vigente)} de máximo ${n(r.maximo)})`).join(", ") + ".");
  }
  if (plan.sin_destino.length) {
    lineas.push(`Sin lugar para ${plan.sin_destino.length} estibas: ${plan.sin_destino.map((s) => `${s.sku} en ${s.origen}`).join(", ")}.`);
  }

  const filas: Celda[][] = traslados.map((t) => [
    t.orden,
    { texto: MOTIVO[t.motivo].texto, tono: MOTIVO[t.motivo].tono },
    `${t.sku} · ${t.lote}`,
    n(t.cantidad),
    { texto: t.origen, href: `/inventario?q=${encodeURIComponent(t.origen)}` },
    t.destino,
    t.porque,
  ]);

  return {
    intencion: "OPTIMIZAR",
    texto: lineas.join("\n"),
    tabla: filas.length ? { columnas: ["#", "Motivo", "Producto y lote", "Unidades", "Origen", "Destino", "Por qué"], filas, numericas: [0, 3] } : undefined,
    enlace: { texto: "Registrar traslados", href: "/movimientos" },
    sugerencias: traslados.length
      ? [`Prepara el traslado 1: ${traslados[0].sku} de ${traslados[0].origen} a ${traslados[0].destino}`, "¿Qué productos hay que reponer?", "¿Hay espacios libres?"]
      : ["¿Qué productos hay que reponer?", "¿Cómo está la bodega?"],
  };
}
