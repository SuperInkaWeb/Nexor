import "server-only";
import { consulta, unaFila } from "../db";
import { ErrorApi, noEncontrado } from "../errores";
import type { RolUsuario } from "../permisos";
import { generarClave, generarToken } from "../sesion";
import { auditar } from "./auditoria";

// --- Miembros de la empresa ----------------------------------------------------
export type Miembro = {
  id: number; email: string; nombre: string; rol: RolUsuario; activo: boolean;
  usuario_activo: boolean; creado: string; ultimo_acceso: string;
};

export async function listarMiembros(empresa: number) {
  return consulta<Miembro>(
    `SELECT u.id, u.email, u.nombre, m.rol, m.activo, u.activo AS usuario_activo, m.creado, u.ultimo_acceso
     FROM membresias m JOIN usuarios u ON u.id = m.usuario_id
     WHERE m.empresa_id = $1
     ORDER BY m.activo DESC, u.nombre`,
    [empresa],
  );
}

export async function editarMiembro(
  empresa: number, usuarioId: number, c: { rol?: RolUsuario; activo?: boolean }, quien: number,
) {
  const actual = await unaFila<{ rol: RolUsuario; activo: boolean }>(
    `SELECT rol, activo FROM membresias WHERE empresa_id = $1 AND usuario_id = $2`, [empresa, usuarioId],
  );
  if (!actual) throw noEncontrado("El miembro");

  const pierdeAdmin = actual.rol === "admin" && ((c.rol && c.rol !== "admin") || c.activo === false);
  if (pierdeAdmin) {
    if (usuarioId === quien) {
      throw new ErrorApi(409, "AUTO_DEGRADACION", "No puedes quitarte tu propio rol de administrador");
    }
    const otros = await unaFila<{ n: number }>(
      `SELECT count(*)::int AS n FROM membresias WHERE empresa_id = $1 AND rol = 'admin' AND activo AND usuario_id <> $2`,
      [empresa, usuarioId],
    );
    if (!otros?.n) throw new ErrorApi(409, "ULTIMO_ADMIN", "La empresa debe conservar al menos un administrador activo");
  }

  await consulta(
    `UPDATE membresias SET rol = coalesce($3::rol_usuario, rol), activo = coalesce($4, activo)
     WHERE empresa_id = $1 AND usuario_id = $2`,
    [empresa, usuarioId, c.rol ?? null, c.activo ?? null],
  );
  await auditar(empresa, quien, "miembro.editado", "membresias", usuarioId, { antes: actual, despues: c });
  return unaFila<Miembro>(
    `SELECT u.id, u.email, u.nombre, m.rol, m.activo, u.activo AS usuario_activo, m.creado, u.ultimo_acceso
     FROM membresias m JOIN usuarios u ON u.id = m.usuario_id WHERE m.empresa_id = $1 AND m.usuario_id = $2`,
    [empresa, usuarioId],
  );
}

// --- Invitaciones por correo -----------------------------------------------------
export type Invitacion = {
  id: number; email: string; rol: RolUsuario; token: string; creado: string; expira: string;
  aceptada: string | null; revocada: string | null; invitado_por: string | null;
  estado: "PENDIENTE" | "ACEPTADA" | "REVOCADA" | "VENCIDA";
};

const SELECT_INVITACION = `
  SELECT i.id, i.email, i.rol, i.token, i.creado, i.expira, i.aceptada, i.revocada, u.nombre AS invitado_por,
         CASE WHEN i.aceptada IS NOT NULL THEN 'ACEPTADA'
              WHEN i.revocada IS NOT NULL THEN 'REVOCADA'
              WHEN i.expira < now() THEN 'VENCIDA'
              ELSE 'PENDIENTE' END AS estado
  FROM invitaciones i LEFT JOIN usuarios u ON u.id = i.invitado_por`;

export async function listarInvitaciones(empresa: number) {
  return consulta<Invitacion>(
    `${SELECT_INVITACION} WHERE i.empresa_id = $1 ORDER BY (i.aceptada IS NULL AND i.revocada IS NULL) DESC, i.creado DESC LIMIT 100`,
    [empresa],
  );
}

/** Crea (o renueva) la invitación de un correo a la empresa. */
export async function invitar(empresa: number, d: { email: string; rol: RolUsuario }, quien: number | null) {
  const yaMiembro = await unaFila<{ n: number }>(
    `SELECT count(*)::int AS n FROM membresias m JOIN usuarios u ON u.id = m.usuario_id
     WHERE m.empresa_id = $1 AND u.email = $2 AND m.activo`,
    [empresa, d.email],
  );
  if (yaMiembro?.n) throw new ErrorApi(409, "YA_ES_MIEMBRO", "Esa persona ya pertenece a la empresa");

  // Una invitación pendiente al mismo correo se reemplaza
  await consulta(
    `UPDATE invitaciones SET revocada = now()
     WHERE empresa_id = $1 AND email = $2 AND aceptada IS NULL AND revocada IS NULL`,
    [empresa, d.email],
  );
  const fila = await unaFila<{ id: number }>(
    `INSERT INTO invitaciones (empresa_id, email, rol, token, invitado_por) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [empresa, d.email, d.rol, generarToken(), quien],
  );
  await auditar(empresa, quien, "invitacion.creada", "invitaciones", fila!.id, d);
  return (await unaFila<Invitacion>(`${SELECT_INVITACION} WHERE i.id = $1`, [fila!.id]))!;
}

export async function obtenerInvitacion(empresa: number, id: number) {
  return unaFila<Invitacion>(`${SELECT_INVITACION} WHERE i.empresa_id = $1 AND i.id = $2`, [empresa, id]);
}

export async function revocarInvitacion(empresa: number, id: number, quien: number) {
  const fila = await unaFila<{ id: number }>(
    `UPDATE invitaciones SET revocada = now()
     WHERE id = $1 AND empresa_id = $2 AND aceptada IS NULL AND revocada IS NULL RETURNING id`,
    [id, empresa],
  );
  if (!fila) throw noEncontrado("La invitación pendiente");
  await auditar(empresa, quien, "invitacion.revocada", "invitaciones", id);
}

/** Datos públicos de una invitación (para la página /invitacion/[token]). */
export async function invitacionPorToken(token: string) {
  return unaFila<{ email: string; rol: RolUsuario; empresa_id: number; empresa: string; estado: Invitacion["estado"]; expira: string }>(
    `SELECT i.email, i.rol, i.empresa_id, e.nombre AS empresa, i.expira,
            CASE WHEN i.aceptada IS NOT NULL THEN 'ACEPTADA'
                 WHEN i.revocada IS NOT NULL THEN 'REVOCADA'
                 WHEN i.expira < now() THEN 'VENCIDA'
                 ELSE 'PENDIENTE' END AS estado
     FROM invitaciones i JOIN empresas e ON e.id = i.empresa_id WHERE i.token = $1`,
    [token],
  );
}

// --- Claves de equipos --------------------------------------------------------------
export type ApiKey = {
  id: number; nombre: string; dispositivo: string; prefijo: string; activo: boolean;
  creado: string; ultimo_uso: string | null; creado_por: string | null;
};

export async function listarApiKeys(empresa: number) {
  return consulta<ApiKey>(
    `SELECT k.id, k.nombre, k.dispositivo, k.prefijo, k.activo, k.creado, k.ultimo_uso, u.nombre AS creado_por
     FROM api_keys k LEFT JOIN usuarios u ON u.id = k.creado_por
     WHERE k.empresa_id = $1
     ORDER BY k.activo DESC, k.dispositivo`,
    [empresa],
  );
}

/** Crea la clave y la devuelve completa UNA sola vez. */
export async function crearApiKey(empresa: number, d: { nombre: string; dispositivo: string }, quien: number) {
  const { clave, prefijo, hash } = generarClave();
  const fila = await unaFila<{ id: number }>(
    `INSERT INTO api_keys (empresa_id, nombre, dispositivo, prefijo, hash, creado_por) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [empresa, d.nombre, d.dispositivo, prefijo, hash, quien],
  );
  await auditar(empresa, quien, "apikey.creada", "api_keys", fila!.id, { ...d, prefijo });
  return { id: fila!.id, ...d, prefijo, clave };
}

export async function revocarApiKey(empresa: number, id: number, quien: number) {
  const fila = await unaFila<{ id: number }>(
    `UPDATE api_keys SET activo = false WHERE id = $1 AND empresa_id = $2 AND activo RETURNING id`, [id, empresa],
  );
  if (!fila) throw noEncontrado("La clave activa");
  await auditar(empresa, quien, "apikey.revocada", "api_keys", id);
}
