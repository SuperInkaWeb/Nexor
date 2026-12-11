import "server-only";
import { consulta, unaFila, Filtros } from "../db";
import type { Actor } from "../sesion";
import type { CeldaMapa, Existencia, OcupacionZona, StockProducto } from "../tipos";

const ZONAS_ALMACEN = "('CONGELADO','REFRIGERADO','SECO')";

export type Resumen = {
  productos: number;
  unidades: number;
  peso_kg: number;
  estibas: number;
  ubicaciones: number;
  ubicaciones_ocupadas: number;
  ocupacion: number;
  alertas_criticas: number;
  alertas_advertencia: number;
  movimientos_hoy: number;
  caducados_pendientes: number;
  estibas_fefo: number;
};

export async function resumen(empresa: number): Promise<Resumen> {
  const r = (await unaFila<Resumen>(
    `SELECT
       (SELECT count(*) FROM productos WHERE activo AND empresa_id = $1)::int AS productos,
       (SELECT coalesce(sum(cantidad), 0) FROM v_existencias WHERE empresa_id = $1 AND estado_lote <> 'CADUCADO')::int AS unidades,
       (SELECT coalesce(sum(peso_kg), 0) FROM v_existencias WHERE empresa_id = $1 AND estado_lote <> 'CADUCADO')::float8 AS peso_kg,
       (SELECT count(DISTINCT estiba_codigo) FROM v_existencias WHERE empresa_id = $1 AND estiba_codigo <> '' AND NOT en_caducados)::int AS estibas,
       (SELECT coalesce(sum(ubicaciones), 0) FROM v_ocupacion_zona WHERE empresa_id = $1 AND tipo::text IN ${ZONAS_ALMACEN})::int AS ubicaciones,
       (SELECT coalesce(sum(ocupadas), 0)    FROM v_ocupacion_zona WHERE empresa_id = $1 AND tipo::text IN ${ZONAS_ALMACEN})::int AS ubicaciones_ocupadas,
       0::float8 AS ocupacion,
       (SELECT count(*) FROM v_alertas WHERE empresa_id = $1 AND severidad = 'CRITICA')::int     AS alertas_criticas,
       (SELECT count(*) FROM v_alertas WHERE empresa_id = $1 AND severidad = 'ADVERTENCIA')::int AS alertas_advertencia,
       (SELECT count(*) FROM movimientos WHERE empresa_id = $1
          AND creado >= date_trunc('day', now() AT TIME ZONE 'America/Bogota') AT TIME ZONE 'America/Bogota')::int AS movimientos_hoy,
       (SELECT count(*) FROM v_existencias WHERE empresa_id = $1 AND estado_lote = 'CADUCADO' AND NOT en_caducados)::int AS caducados_pendientes,
       (SELECT count(*) FROM v_existencias WHERE empresa_id = $1 AND estado_lote = 'FEFO')::int AS estibas_fefo`,
    [empresa],
  ))!;
  r.ocupacion = r.ubicaciones ? Math.round((1000 * r.ubicaciones_ocupadas) / r.ubicaciones) / 10 : 0;
  return r;
}

export async function stockPorProducto(empresa: number, f: { q?: string; clase?: string; estado?: string; cliente?: number } = {}) {
  const w = new Filtros()
    .agregar("empresa_id = ?", empresa)
    .agregar("cliente_id = ?", f.cliente)
    .agregar("(sku ILIKE ? OR producto ILIKE ?)", f.q ? `%${f.q}%` : undefined)
    .agregar("clase_temperatura = ?", f.clase)
    .agregar("estado = ?", f.estado);
  return consulta<StockProducto>(
    `SELECT * FROM v_stock_producto ${w.where()}
     ORDER BY CASE estado WHEN 'AGOTADO' THEN 0 WHEN 'BAJO' THEN 1 WHEN 'SOBRESTOCK' THEN 2 ELSE 3 END, sku`,
    w.valores,
  );
}

export async function existencias(
  empresa: number,
  f: { sku?: string; zona?: string; ubicacion?: string; lote?: string; estado?: string; cliente?: number } = {},
) {
  const w = new Filtros()
    .agregar("empresa_id = ?", empresa)
    .agregar("cliente_id = ?", f.cliente)
    .agregar("sku = ?", f.sku?.toUpperCase())
    .agregar("zona_codigo = ?", f.zona?.toUpperCase())
    .agregar("ubicacion = ?", f.ubicacion?.toUpperCase())
    .agregar("lote = ?", f.lote)
    .agregar("estado_lote = ?", f.estado?.toUpperCase());
  return consulta<Existencia>(
    `SELECT * FROM v_existencias ${w.where()}
     ORDER BY sku, orden_despacho NULLS LAST, fecha_vencimiento LIMIT 1000`,
    w.valores,
  );
}

export async function ocupacionZonas(empresa: number) {
  return consulta<OcupacionZona>(`SELECT * FROM v_ocupacion_zona WHERE empresa_id = $1 ORDER BY orden, codigo`, [empresa]);
}

/** Celdas de una zona para dibujar el mapa de racks. */
export async function mapaZona(empresa: number, zonaCodigo: string) {
  return consulta<CeldaMapa>(
    `SELECT u.id AS ubicacion_id, u.codigo, u.tipo, u.rack, u.nivel, u.posicion, u.activo, u.capacidad_estibas,
            count(DISTINCT e.estiba_codigo)::int AS estibas,
            coalesce(sum(e.cantidad), 0)::int     AS cantidad,
            string_agg(DISTINCT p.sku || ' · ' || l.codigo, ', ') AS contenido,
            coalesce(bool_or(estado_lote_producto(p.id, l.fecha_vencimiento) = 'FEFO'), false)     AS vence_pronto,
            coalesce(bool_or(estado_lote_producto(p.id, l.fecha_vencimiento) = 'CADUCADO'), false) AS caducado
     FROM ubicaciones u
     JOIN zonas z ON z.id = u.zona_id
     LEFT JOIN existencias e ON e.ubicacion_id = u.id
     LEFT JOIN lotes l ON l.id = e.lote_id
     LEFT JOIN productos p ON p.id = l.producto_id
     WHERE u.empresa_id = $1 AND z.codigo = $2
     GROUP BY u.id
     ORDER BY u.rack NULLS LAST, u.nivel DESC NULLS LAST, u.posicion, u.codigo`,
    [empresa, zonaCodigo.toUpperCase()],
  );
}

/**
 * Qué estibas despachar para cubrir una cantidad: primero los lotes FEFO
 * (≤ 30 días, por vencimiento) y luego FIFO. Nunca propone caducados.
 */
export async function sugerenciaDespacho(empresa: number, sku: string, cantidad: number) {
  const filas = await consulta<Existencia>(
    `SELECT * FROM v_existencias
     WHERE empresa_id = $1 AND sku = $2 AND estado_lote <> 'CADUCADO' AND zona_tipo::text IN ${ZONAS_ALMACEN}
     ORDER BY orden_despacho`,
    [empresa, sku.toUpperCase()],
  );
  const plan: Array<Existencia & { tomar: number }> = [];
  let faltan = cantidad;
  for (const f of filas) {
    if (faltan <= 0) break;
    const tomar = Math.min(f.cantidad, faltan);
    plan.push({ ...f, tomar });
    faltan -= tomar;
  }
  return { sku: sku.toUpperCase(), solicitado: cantidad, cubierto: cantidad - Math.max(faltan, 0), plan };
}

/** Umbrales de vencimiento de la empresa (días). */
export async function umbralesVencimiento(empresa: number) {
  const fila = await unaFila<{ alerta: number; fefo: number; caducado: number }>(
    `SELECT parametro($1, 'dias_alerta_vencimiento', 90) AS alerta,
            parametro($1, 'dias_fefo', 30)               AS fefo,
            parametro($1, 'dias_caducado', 7)            AS caducado`,
    [empresa],
  );
  return fila ?? { alerta: 90, fefo: 30, caducado: 7 };
}

/** Estibas caducadas que siguen fuera del puesto de caducados (tareas para el AGV). */
export async function caducadosPendientes(empresa: number) {
  return consulta<Existencia>(
    `SELECT * FROM v_existencias
     WHERE empresa_id = $1 AND estado_lote = 'CADUCADO' AND NOT en_caducados
     ORDER BY fecha_vencimiento, ubicacion`,
    [empresa],
  );
}

export async function caducadosEnPuesto(empresa: number) {
  return consulta<Existencia>(
    `SELECT * FROM v_existencias WHERE empresa_id = $1 AND en_caducados ORDER BY ubicacion, fecha_vencimiento`,
    [empresa],
  );
}

/** Registra el traslado de todos los caducados pendientes al puesto de caducados. */
export async function trasladarCaducados(actor: Actor) {
  const fila = await unaFila<{ n: number }>(
    `SELECT trasladar_caducados($1, $2::tipo_actor, $3, $4, $5) AS n`,
    [
      actor.empresa.id,
      actor.tipo,
      actor.tipo === "USUARIO" ? actor.id : null,
      actor.tipo === "ROBOT" ? actor.apiKeyId : null,
      actor.tipo === "ROBOT" ? actor.dispositivo : null,
    ],
  );
  return { trasladadas: fila?.n ?? 0 };
}
