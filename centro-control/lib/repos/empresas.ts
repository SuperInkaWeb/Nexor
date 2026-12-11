import "server-only";
import { consulta, unaFila } from "../db";
import { noEncontrado } from "../errores";
import type { RolUsuario } from "../permisos";
import { auditar } from "./auditoria";
import { invitar } from "./usuarios";

export type EmpresaDetalle = {
  id: number; slug: string; nombre: string; nit: string | null; sector: string | null; color: string;
  activa: boolean; creado: string; miembros: number; invitaciones_pendientes: number; productos: number; ubicaciones: number;
};

export async function listarEmpresas() {
  return consulta<EmpresaDetalle>(
    `SELECT e.*,
            (SELECT count(*) FROM membresias m WHERE m.empresa_id = e.id AND m.activo)::int AS miembros,
            (SELECT count(*) FROM invitaciones i WHERE i.empresa_id = e.id AND i.aceptada IS NULL
               AND i.revocada IS NULL AND i.expira > now())::int AS invitaciones_pendientes,
            (SELECT count(*) FROM productos p WHERE p.empresa_id = e.id AND p.activo)::int AS productos,
            (SELECT count(*) FROM ubicaciones u WHERE u.empresa_id = e.id)::int AS ubicaciones
     FROM empresas e ORDER BY e.activa DESC, e.nombre`,
  );
}

export function slugDe(nombre: string) {
  return nombre
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "empresa";
}

/**
 * Crea una empresa cliente. Por defecto le arma la bodega estándar (zonas,
 * racks, puesto de caducados y muelles) e invita a su primer administrador.
 */
export async function crearEmpresa(
  d: { nombre: string; nit?: string; sector?: string; color?: string; bodega_estandar: boolean; email_admin?: string },
  quien: number,
) {
  const base = slugDe(d.nombre);
  const existentes = await consulta<{ slug: string }>(`SELECT slug FROM empresas WHERE slug LIKE $1`, [`${base}%`]);
  let slug = base;
  for (let i = 2; existentes.some((e) => e.slug === slug); i++) slug = `${base}-${i}`;

  const fila = await unaFila<{ id: number }>(
    `INSERT INTO empresas (slug, nombre, nit, sector, color) VALUES ($1, $2, $3, $4, coalesce($5, '#1668E3')) RETURNING id`,
    [slug, d.nombre, d.nit ?? null, d.sector ?? null, d.color ?? null],
  );
  const id = fila!.id;
  if (d.bodega_estandar) await consulta(`SELECT crear_bodega_estandar($1)`, [id]);
  await auditar(id, quien, "empresa.creada", "empresas", id, d);

  const invitacion = d.email_admin ? await invitar(id, { email: d.email_admin, rol: "admin" as RolUsuario }, quien) : null;
  return { id, slug, invitacion };
}

export async function editarEmpresa(id: number, c: { nombre?: string; nit?: string | null; sector?: string | null; activa?: boolean }, quien: number) {
  const fila = await unaFila<{ id: number }>(
    `UPDATE empresas SET nombre = coalesce($2, nombre), nit = CASE WHEN $3::boolean THEN $4 ELSE nit END,
            sector = CASE WHEN $5::boolean THEN $6 ELSE sector END, activa = coalesce($7, activa)
     WHERE id = $1 RETURNING id`,
    [id, c.nombre ?? null, "nit" in c, c.nit ?? null, "sector" in c, c.sector ?? null, c.activa ?? null],
  );
  if (!fila) throw noEncontrado("La empresa");
  await auditar(id, quien, "empresa.editada", "empresas", id, c);
}

/** Recuerda la última empresa usada por la persona. */
export async function fijarEmpresaActiva(usuarioId: number, empresaId: number) {
  await consulta(`UPDATE usuarios SET empresa_activa_id = $2 WHERE id = $1`, [usuarioId, empresaId]);
}

/**
 * La persona que aún no pertenece a ninguna empresa registra la suya:
 * se crea con la bodega estándar y ella queda como administradora.
 */
export async function registrarBodegaPropia(usuarioId: number, d: { nombre: string; nit?: string; sector?: string }) {
  const empresa = await crearEmpresa({ ...d, bodega_estandar: true }, usuarioId);
  await consulta(
    `INSERT INTO membresias (usuario_id, empresa_id, rol) VALUES ($1, $2, 'admin')
     ON CONFLICT (usuario_id, empresa_id) DO UPDATE SET rol = 'admin', activo = true`,
    [usuarioId, empresa.id],
  );
  await fijarEmpresaActiva(usuarioId, empresa.id);
  await auditar(empresa.id, usuarioId, "empresa.registrada", "empresas", empresa.id, { nombre: d.nombre });
  return empresa;
}
