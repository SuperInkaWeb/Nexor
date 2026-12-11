import "server-only";
import { consulta, unaFila } from "../db";
import { noEncontrado } from "../errores";
import { auditar } from "./auditoria";

/** Cliente de la bodega: empresa dueña de la mercancía que se guarda. */
export type Cliente = {
  id: number;
  nombre: string;
  nit: string | null;
  contacto: string | null;
  telefono: string | null;
  email: string | null;
  activo: boolean;
  productos: number;
  unidades: number;
  estibas: number;
  estibas_fefo: number;
  estibas_caducadas: number;
};

const SELECT_CLIENTE = `
  SELECT c.id, c.nombre, c.nit, c.contacto, c.telefono, c.email, c.activo,
         (SELECT count(*) FROM productos p WHERE p.cliente_id = c.id AND p.activo)::int AS productos,
         coalesce(sum(ve.cantidad) FILTER (WHERE ve.estado_lote <> 'CADUCADO'), 0)::int AS unidades,
         count(DISTINCT nullif(ve.estiba_codigo, '')) FILTER (WHERE ve.estado_lote <> 'CADUCADO')::int AS estibas,
         count(DISTINCT nullif(ve.estiba_codigo, '')) FILTER (WHERE ve.estado_lote = 'FEFO')::int AS estibas_fefo,
         count(DISTINCT nullif(ve.estiba_codigo, '')) FILTER (WHERE ve.estado_lote = 'CADUCADO')::int AS estibas_caducadas
  FROM clientes c
  LEFT JOIN v_existencias ve ON ve.cliente_id = c.id AND ve.empresa_id = c.empresa_id`;

export async function listarClientes(empresa: number, incluirInactivos = false) {
  return consulta<Cliente>(
    `${SELECT_CLIENTE} WHERE c.empresa_id = $1 ${incluirInactivos ? "" : "AND c.activo"}
     GROUP BY c.id ORDER BY c.activo DESC, lower(c.nombre)`,
    [empresa],
  );
}

export async function obtenerCliente(empresa: number, id: number) {
  return unaFila<Cliente>(`${SELECT_CLIENTE} WHERE c.empresa_id = $1 AND c.id = $2 GROUP BY c.id`, [empresa, id]);
}

export async function crearCliente(
  empresa: number,
  d: { nombre: string; nit?: string; contacto?: string; telefono?: string; email?: string },
  usuarioId: number | null,
) {
  const fila = await unaFila<{ id: number }>(
    `INSERT INTO clientes (empresa_id, nombre, nit, contacto, telefono, email) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [empresa, d.nombre, d.nit ?? null, d.contacto ?? null, d.telefono ?? null, d.email ?? null],
  );
  await auditar(empresa, usuarioId, "cliente.creado", "clientes", fila!.id, d);
  return obtenerCliente(empresa, fila!.id);
}

const EDITABLES = ["nombre", "nit", "contacto", "telefono", "email", "activo"] as const;

export async function editarCliente(
  empresa: number,
  id: number,
  cambios: Partial<Record<(typeof EDITABLES)[number], unknown>>,
  usuarioId: number | null,
) {
  const sets: string[] = [];
  const valores: unknown[] = [];
  for (const campo of EDITABLES) {
    if (campo in cambios) {
      valores.push(cambios[campo]);
      sets.push(`${campo} = $${valores.length}`);
    }
  }
  valores.push(id, empresa);
  const fila = await unaFila<{ id: number }>(
    `UPDATE clientes SET ${sets.join(", ")} WHERE id = $${valores.length - 1} AND empresa_id = $${valores.length} RETURNING id`,
    valores,
  );
  if (!fila) throw noEncontrado("El cliente");
  await auditar(empresa, usuarioId, "cliente.editado", "clientes", id, cambios);
  return obtenerCliente(empresa, id);
}
