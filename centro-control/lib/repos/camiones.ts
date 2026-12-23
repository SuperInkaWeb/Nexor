import "server-only";
import { consulta } from "../db";
import { ErrorApi } from "../errores";

// Camiones de recepción programados de cada bodega (tabla `camiones`, migración 006).
// El simulador guarda aquí la programación; el asistente la consulta.

export type CamionGuardado = {
  id: string;
  fecha: string;
  hora: string;
  placa: string;
  proveedor: string;
  fase: string;
  estibas: number;
  mezcla: Record<string, number>;
  datos: Record<string, unknown>;
  actualizado: string;
};

export type CamionEntrada = {
  id: string;
  fecha: string;
  hora: string;
  placa: string;
  proveedor: string;
  fase: string;
  mezcla: Record<string, number>;
  datos: Record<string, unknown>;
};

const SELECT = `
  SELECT id, to_char(fecha, 'YYYY-MM-DD') AS fecha, to_char(hora, 'HH24:MI') AS hora, placa, proveedor,
         fase, estibas, mezcla, datos, actualizado
  FROM camiones`;

/** Camiones de la bodega entre dos fechas (YYYY-MM-DD), por fecha y hora. */
export async function listarCamiones(empresa: number, desde?: string, hasta?: string) {
  return consulta<CamionGuardado>(
    `${SELECT}
     WHERE empresa_id = $1
       AND ($2::date IS NULL OR fecha >= $2::date)
       AND ($3::date IS NULL OR fecha <= $3::date)
     ORDER BY fecha, hora, id`,
    [empresa, desde ?? null, hasta ?? null],
  );
}

/** Crea o actualiza camiones de la bodega (la programación del simulador). */
export async function guardarCamiones(empresa: number, lista: CamionEntrada[], actor: string) {
  if (!lista.length) return 0;
  await consulta(
    `INSERT INTO camiones (empresa_id, id, fecha, hora, placa, proveedor, fase, estibas, mezcla, datos, actualizado, actualizado_por)
     SELECT $1, c.id, c.fecha::date, c.hora::time, c.placa, c.proveedor, c.fase,
            (SELECT coalesce(sum(v::int), 0) FROM jsonb_each_text(c.mezcla) AS m(k, v)),
            c.mezcla, c.datos, now(), $3
     FROM jsonb_to_recordset($2::jsonb) AS c(id text, fecha text, hora text, placa text, proveedor text, fase text, mezcla jsonb, datos jsonb)
     ON CONFLICT (empresa_id, id) DO UPDATE SET
       fecha = EXCLUDED.fecha, hora = EXCLUDED.hora, placa = EXCLUDED.placa, proveedor = EXCLUDED.proveedor,
       fase = EXCLUDED.fase, estibas = EXCLUDED.estibas, mezcla = EXCLUDED.mezcla, datos = EXCLUDED.datos,
       actualizado = now(), actualizado_por = EXCLUDED.actualizado_por`,
    [empresa, JSON.stringify(lista), actor],
  );
  return lista.length;
}

/**
 * Revisa que los productos que traen los camiones existan y estén activos en la bodega.
 * Así un camión no puede anunciar mercancía de otra bodega ni un SKU inventado.
 */
export async function exigirProductosDeBodega(empresa: number, skus: string[]) {
  const unicos = [...new Set(skus)];
  if (!unicos.length) return;
  const filas = await consulta<{ sku: string }>(
    `SELECT sku FROM productos WHERE empresa_id = $1 AND activo AND sku = ANY($2::text[])`,
    [empresa, unicos],
  );
  const hay = new Set(filas.map((f) => f.sku));
  const faltan = unicos.filter((s) => !hay.has(s));
  if (faltan.length)
    throw new ErrorApi(422, "PRODUCTO_INVALIDO", `Estos productos no están activos en esta bodega: ${faltan.join(", ")}`, [
      { campo: "productos", mensaje: "Elige productos del catálogo de esta bodega" },
    ]);
}

/** Quita un camión de la programación. Devuelve si existía. */
export async function quitarCamion(empresa: number, id: string) {
  const filas = await consulta<{ id: string }>(`DELETE FROM camiones WHERE empresa_id = $1 AND id = $2 RETURNING id`, [empresa, id]);
  return filas.length > 0;
}
