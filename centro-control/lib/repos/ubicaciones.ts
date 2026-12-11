import "server-only";
import { consulta, unaFila, Filtros } from "../db";
import { noEncontrado } from "../errores";
import { auditar } from "./auditoria";

export type Ubicacion = {
  id: number; codigo: string; zona: string; zona_tipo: string; tipo: string;
  rack: number | null; nivel: number | null; posicion: number | null;
  capacidad_estibas: number; activo: boolean; estibas: number; cantidad: number;
};

export async function listarUbicaciones(empresa: number, f: { zona?: string; tipo?: string; libres?: boolean } = {}) {
  const w = new Filtros()
    .agregar("u.empresa_id = ?", empresa)
    .agregar("z.codigo = ?", f.zona?.toUpperCase())
    .agregar("u.tipo = ?", f.tipo?.toUpperCase());
  const libres = f.libres ? "HAVING count(DISTINCT e.estiba_codigo) < u.capacidad_estibas AND u.activo" : "";
  return consulta<Ubicacion>(
    `SELECT u.id, u.codigo, z.codigo AS zona, z.tipo AS zona_tipo, u.tipo, u.rack, u.nivel, u.posicion,
            u.capacidad_estibas, u.activo,
            count(DISTINCT e.estiba_codigo)::int AS estibas, coalesce(sum(e.cantidad), 0)::int AS cantidad
     FROM ubicaciones u JOIN zonas z ON z.id = u.zona_id
     LEFT JOIN existencias e ON e.ubicacion_id = u.id
     ${w.where()}
     GROUP BY u.id, z.codigo, z.tipo, z.orden ${libres}
     ORDER BY z.orden, u.codigo`,
    w.valores,
  );
}

export async function crearUbicacion(
  empresa: number,
  d: { zona: string; codigo: string; tipo: string; rack?: number; nivel?: number; posicion?: number; capacidad_estibas: number },
  usuarioId: number,
) {
  const fila = await unaFila<{ id: number }>(
    `INSERT INTO ubicaciones (empresa_id, zona_id, codigo, tipo, rack, nivel, posicion, capacidad_estibas)
     SELECT $1, z.id, $3, $4, $5, $6, $7, $8 FROM zonas z WHERE z.empresa_id = $1 AND z.codigo = $2
     RETURNING id`,
    [empresa, d.zona.toUpperCase(), d.codigo, d.tipo, d.rack ?? null, d.nivel ?? null, d.posicion ?? null, d.capacidad_estibas],
  );
  if (!fila) throw noEncontrado(`La zona ${d.zona}`);
  await auditar(empresa, usuarioId, "ubicacion.creada", "ubicaciones", fila.id, d);
  return fila;
}

export async function editarUbicacion(
  empresa: number, id: number, c: { capacidad_estibas?: number; activo?: boolean }, usuarioId: number,
) {
  const fila = await unaFila<{ id: number }>(
    `UPDATE ubicaciones
     SET capacidad_estibas = coalesce($3, capacidad_estibas), activo = coalesce($4, activo)
     WHERE id = $1 AND empresa_id = $2 RETURNING id`,
    [id, empresa, c.capacidad_estibas ?? null, c.activo ?? null],
  );
  if (!fila) throw noEncontrado("La ubicación");
  await auditar(empresa, usuarioId, "ubicacion.editada", "ubicaciones", id, c);
  return fila;
}
