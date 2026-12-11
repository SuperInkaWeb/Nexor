import "server-only";
import { consulta, unaFila, Filtros } from "../db";
import { ErrorApi, noEncontrado } from "../errores";
import type { Actor } from "../sesion";
import type { Movimiento } from "../tipos";
import type { MovimientoNuevo } from "../validacion";

const SELECT_MOVIMIENTO = `
  SELECT m.id::text, m.tipo, m.creado, p.sku, p.nombre AS producto, l.codigo AS lote,
         uo.codigo AS origen, ud.codigo AS destino, m.estiba_codigo, m.cantidad,
         m.motivo, m.referencia, m.actor_tipo,
         coalesce(us.nombre, ak.nombre) AS actor,
         coalesce(m.dispositivo, ak.dispositivo) AS dispositivo
  FROM movimientos m
  JOIN lotes l          ON l.id = m.lote_id
  JOIN productos p      ON p.id = l.producto_id
  LEFT JOIN ubicaciones uo ON uo.id = m.ubicacion_origen_id
  LEFT JOIN ubicaciones ud ON ud.id = m.ubicacion_destino_id
  LEFT JOIN usuarios us    ON us.id = m.usuario_id
  LEFT JOIN api_keys ak    ON ak.id = m.api_key_id`;

export type FiltrosMovimientos = {
  empresa: number;
  pagina: number;
  por_pagina: number;
  tipo?: string;
  sku?: string;
  ubicacion?: string;
  dispositivo?: string;
  desde?: string;
  hasta?: string;
};

export async function listar(f: FiltrosMovimientos) {
  const w = new Filtros()
    .agregar("m.empresa_id = ?", f.empresa)
    .agregar("m.tipo = ?", f.tipo)
    .agregar("p.sku = ?", f.sku?.toUpperCase())
    .agregar("(uo.codigo = ? OR ud.codigo = ?)", f.ubicacion?.toUpperCase())
    .agregar("coalesce(m.dispositivo, ak.dispositivo) = ?", f.dispositivo?.toUpperCase())
    .agregar("m.creado >= (?::date AT TIME ZONE 'America/Bogota')", f.desde)
    .agregar("m.creado < ((?::date + 1) AT TIME ZONE 'America/Bogota')", f.hasta);

  const limite = w.siguiente(f.por_pagina);
  const desplazamiento = w.siguiente((f.pagina - 1) * f.por_pagina);

  const [filas, total] = await Promise.all([
    consulta<Movimiento>(
      `${SELECT_MOVIMIENTO} ${w.where()} ORDER BY m.creado DESC, m.id DESC LIMIT ${limite} OFFSET ${desplazamiento}`,
      w.valores,
    ),
    unaFila<{ n: number }>(
      `SELECT count(*)::int AS n FROM movimientos m
       JOIN lotes l ON l.id = m.lote_id JOIN productos p ON p.id = l.producto_id
       LEFT JOIN ubicaciones uo ON uo.id = m.ubicacion_origen_id
       LEFT JOIN ubicaciones ud ON ud.id = m.ubicacion_destino_id
       LEFT JOIN api_keys ak ON ak.id = m.api_key_id ${w.where()}`,
      w.valores.slice(0, -2),
    ),
  ]);
  const n = total?.n ?? 0;
  return {
    filas,
    meta: { pagina: f.pagina, por_pagina: f.por_pagina, total: n, paginas: Math.max(1, Math.ceil(n / f.por_pagina)) },
  };
}

export async function obtener(empresa: number, id: string) {
  return unaFila<Movimiento>(`${SELECT_MOVIMIENTO} WHERE m.empresa_id = $1 AND m.id = $2`, [empresa, id]);
}

/** Resuelve códigos → ids y registra el movimiento en una sola transacción SQL. */
export async function registrar(m: MovimientoNuevo, actor: Actor) {
  const ref = await unaFila<{ producto_id: number | null; vida_util_dias: number | null; lote_id: number | null; origen_id: number | null; destino_id: number | null }>(
    `SELECT p.id AS producto_id, p.vida_util_dias,
            (SELECT l.id FROM lotes l WHERE l.producto_id = p.id AND l.codigo = $2) AS lote_id,
            (SELECT id FROM ubicaciones WHERE empresa_id = $5 AND codigo = $3) AS origen_id,
            (SELECT id FROM ubicaciones WHERE empresa_id = $5 AND codigo = $4) AS destino_id
     FROM (SELECT 1) x LEFT JOIN productos p ON p.sku = $1 AND p.activo AND p.empresa_id = $5`,
    [m.sku.toUpperCase(), m.lote, m.origen?.toUpperCase() ?? null, m.destino?.toUpperCase() ?? null, actor.empresa.id],
  );

  if (!ref?.producto_id) throw noEncontrado(`El producto ${m.sku}`);
  if (m.origen && !ref.origen_id) throw noEncontrado(`La ubicación ${m.origen}`);
  if (m.destino && !ref.destino_id) throw noEncontrado(`La ubicación ${m.destino}`);

  let loteId = ref.lote_id;
  if (!loteId) {
    if (m.tipo !== "ENTRADA" || !m.fecha_produccion) {
      throw new ErrorApi(
        404,
        "LOTE_NO_EXISTE",
        `El lote ${m.lote} no existe. Para crearlo en una ENTRADA envía fecha_produccion.`,
      );
    }
    if (!m.fecha_vencimiento && !ref.vida_util_dias) {
      throw new ErrorApi(422, "VALIDACION", "El producto no tiene vida útil configurada; envía fecha_vencimiento");
    }
    // vencimiento = el enviado, o producción + vida útil del producto
    const nuevo = await unaFila<{ id: number }>(
      `INSERT INTO lotes (producto_id, codigo, fecha_produccion, fecha_vencimiento)
       VALUES ($1, $2, $3::date, coalesce($4::date, $3::date + $5::int))
       ON CONFLICT (producto_id, codigo) DO UPDATE SET codigo = EXCLUDED.codigo
       RETURNING id`,
      [ref.producto_id, m.lote, m.fecha_produccion, m.fecha_vencimiento ?? null, ref.vida_util_dias ?? 0],
    );
    loteId = nuevo!.id;
  }

  const fila = await unaFila<{ id: string }>(
    `SELECT registrar_movimiento($13, $1::tipo_movimiento, $2, $3, $4, $5, $6, $7, $8, $9::tipo_actor, $10, $11, $12)::text AS id`,
    [
      m.tipo,
      loteId,
      m.tipo === "ENTRADA" || m.tipo === "AJUSTE" ? null : ref.origen_id,
      m.tipo === "SALIDA" ? null : ref.destino_id,
      m.cantidad,
      m.estiba ?? "",
      m.motivo ?? null,
      m.referencia ?? null,
      actor.tipo,
      actor.tipo === "USUARIO" ? actor.id : null,
      actor.tipo === "ROBOT" ? actor.apiKeyId : null,
      actor.tipo === "ROBOT" ? (m.dispositivo ?? actor.dispositivo) : (m.dispositivo ?? null),
      actor.empresa.id,
    ],
  );
  return obtener(actor.empresa.id, fila!.id);
}
