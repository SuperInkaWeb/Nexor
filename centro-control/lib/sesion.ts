import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { createHash, randomBytes } from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { auth0, audienciaApi, emisorAuth0 } from "./auth0";
import { consulta, unaFila } from "./db";
import { noAutenticado, sinPermiso, ErrorApi } from "./errores";
import { puede, type Permiso, type RolUsuario } from "./permisos";

export type Empresa = { id: number; slug: string; nombre: string; color: string };
export type EmpresaConRol = Empresa & { rol: RolUsuario };

export type ActorUsuario = {
  tipo: "USUARIO";
  id: number;
  nombre: string;
  email: string;
  superadmin: boolean;
  /** Rol en la empresa activa */
  rol: RolUsuario;
  empresa: Empresa;
  /** Empresas a las que puede entrar (para el selector) */
  empresas: EmpresaConRol[];
};

export type ActorEquipo = {
  tipo: "ROBOT";
  apiKeyId: number;
  rol: "equipo";
  nombre: string;
  dispositivo: string;
  superadmin: false;
  empresa: Empresa;
};

export type Actor = ActorUsuario | ActorEquipo;

/** Estado de la sesión para las páginas (más detallado que el actor). */
export type EstadoSesion =
  | { estado: "SIN_SESION" }
  | { estado: "DESACTIVADO" }
  | { estado: "SIN_EMPRESA"; usuarioId: number; email: string; nombre: string; correoVerificado: boolean }
  | { estado: "OK"; actor: ActorUsuario };

export const COOKIE_EMPRESA = "ccb_empresa";
const PREFIJO_CLAVE = "ccb_";

export function hashClave(clave: string) {
  return createHash("sha256").update(clave).digest("hex");
}

export function generarClave() {
  const clave = PREFIJO_CLAVE + randomBytes(32).toString("base64url");
  return { clave, prefijo: clave.slice(0, 12), hash: hashClave(clave) };
}

export function generarToken() {
  return randomBytes(24).toString("base64url");
}

function correosAdmin() {
  return (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((c) => c.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * Resuelve la sesión de Auth0:
 * 1. Registra o actualiza a la persona.
 * 2. Si su correo está verificado, acepta las invitaciones pendientes a ese correo.
 * 3. Elige la empresa activa (la última que usó, si todavía tiene acceso).
 */
export const sesionActual = cache(async (): Promise<EstadoSesion> => {
  const sesion = await auth0.getSession();
  if (!sesion?.user?.sub) return { estado: "SIN_SESION" };

  const u = sesion.user as Record<string, unknown>;
  const correo = String(u.email ?? "").toLowerCase();
  const nombre = String(u.name || u.nickname || correo || "Usuario");
  // Solo un correo verificado puede reclamar invitaciones o el rol de plataforma
  const verificado = u.email_verified === true;
  const esAdminPlataforma = verificado && correosAdmin().includes(correo);

  const usuario = await unaFila<{ id: number; activo: boolean; es_superadmin: boolean; empresa_activa_id: number | null }>(
    `INSERT INTO usuarios (auth0_sub, email, nombre, es_superadmin)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (auth0_sub) DO UPDATE
       SET email = EXCLUDED.email,
           es_superadmin = usuarios.es_superadmin OR EXCLUDED.es_superadmin,
           ultimo_acceso = now()
     RETURNING id, activo, es_superadmin, empresa_activa_id`,
    [sesion.user.sub, correo, nombre, esAdminPlataforma],
  );
  if (!usuario || !usuario.activo) return { estado: "DESACTIVADO" };

  if (verificado && correo) {
    await consulta(
      `WITH aceptadas AS (
         UPDATE invitaciones SET aceptada = now(), aceptada_por = $1
         WHERE email = $2 AND aceptada IS NULL AND revocada IS NULL AND expira > now()
         RETURNING empresa_id, rol
       )
       INSERT INTO membresias (usuario_id, empresa_id, rol)
       SELECT $1, empresa_id, rol FROM aceptadas
       ON CONFLICT (usuario_id, empresa_id) DO UPDATE SET rol = EXCLUDED.rol, activo = true`,
      [usuario.id, correo],
    );
  }

  const actor = await actorDeUsuario(
    { id: usuario.id, es_superadmin: usuario.es_superadmin, empresa_activa_id: usuario.empresa_activa_id, nombre, email: correo },
    Number((await cookies()).get(COOKIE_EMPRESA)?.value) || null,
  );
  if (!actor) return { estado: "SIN_EMPRESA", usuarioId: usuario.id, email: correo, nombre, correoVerificado: verificado };
  return { estado: "OK", actor };
});

/**
 * Arma el actor de una persona: sus empresas (todas si es superadmin) y la
 * empresa activa (la preferida si todavía tiene acceso). null si no tiene empresa.
 */
async function actorDeUsuario(
  usuario: { id: number; es_superadmin: boolean; empresa_activa_id: number | null; nombre: string; email: string },
  preferida: number | null,
): Promise<ActorUsuario | null> {
  // Superadmin: entra a todas las empresas como admin. Resto: sus membresías.
  const empresas = await consulta<EmpresaConRol>(
    usuario.es_superadmin
      ? `SELECT e.id, e.slug, e.nombre, e.color, coalesce(m.rol, 'admin') AS rol
         FROM empresas e LEFT JOIN membresias m ON m.empresa_id = e.id AND m.usuario_id = $1
         WHERE e.activa ORDER BY e.nombre`
      : `SELECT e.id, e.slug, e.nombre, e.color, m.rol
         FROM membresias m JOIN empresas e ON e.id = m.empresa_id
         WHERE m.usuario_id = $1 AND m.activo AND e.activa ORDER BY e.nombre`,
    [usuario.id],
  );

  if (!empresas.length) return null;

  const activa = empresas.find((e) => e.id === (preferida ?? usuario.empresa_activa_id)) ?? empresas[0];
  const rol: RolUsuario = usuario.es_superadmin ? "admin" : activa.rol;

  return {
    tipo: "USUARIO",
    id: usuario.id,
    nombre: usuario.nombre,
    email: usuario.email,
    superadmin: usuario.es_superadmin,
    rol,
    empresa: { id: activa.id, slug: activa.slug, nombre: activa.nombre, color: activa.color },
    empresas,
  };
}

export async function usuarioActual(): Promise<ActorUsuario | null> {
  const s = await sesionActual();
  return s.estado === "OK" ? s.actor : null;
}

/**
 * Actor desde la cabecera "Authorization: Bearer …":
 * - "ccb_…": clave de un robot o equipo (API key de la empresa).
 * - Token de acceso de Auth0 emitido para la API del Centro de Control
 *   (AUTH0_AUDIENCE). Tokens de otras APIs del mismo Auth0 (por ejemplo
 *   PyxisBot) se rechazan. La empresa se elige con la cabecera "X-Empresa"
 *   (id o slug); sin ella, la última que usó la persona.
 * undefined = no hay cabecera; null = credencial inválida.
 */
async function actorDesdeCabecera(req: Request): Promise<Actor | null | undefined> {
  const cabecera = req.headers.get("authorization") ?? "";
  const m = cabecera.match(/^Bearer\s+(\S+)$/i);
  if (!m) return undefined;
  if (!m[1].startsWith(PREFIJO_CLAVE)) return usuarioDesdeToken(m[1], req.headers.get("x-empresa"));

  const fila = await unaFila<{ id: number; nombre: string; dispositivo: string; empresa_id: number; slug: string; empresa: string; color: string }>(
    `UPDATE api_keys k SET ultimo_uso = now()
     FROM empresas e
     WHERE k.hash = $1 AND k.activo AND e.id = k.empresa_id AND e.activa
     RETURNING k.id, k.nombre, k.dispositivo, k.empresa_id, e.slug, e.nombre AS empresa, e.color`,
    [hashClave(m[1])],
  );
  if (!fila) return null;
  return {
    tipo: "ROBOT",
    apiKeyId: fila.id,
    rol: "equipo",
    nombre: fila.nombre,
    dispositivo: fila.dispositivo,
    superadmin: false,
    empresa: { id: fila.empresa_id, slug: fila.slug, nombre: fila.empresa, color: fila.color },
  };
}

let jwks: ReturnType<typeof createRemoteJWKSet> | undefined;

/** Persona autenticada con un token de acceso de Auth0 para la API del Centro de Control. */
async function usuarioDesdeToken(token: string, empresaPedida: string | null): Promise<ActorUsuario | null> {
  const audiencia = audienciaApi();
  const emisor = emisorAuth0();
  if (!audiencia || !emisor) return null; // la API de Auth0 no está configurada
  let sub: string;
  try {
    jwks ??= createRemoteJWKSet(new URL(`${emisor}.well-known/jwks.json`));
    const { payload } = await jwtVerify(token, jwks, { issuer: emisor, audience: audiencia, algorithms: ["RS256"] });
    if (typeof payload.sub !== "string") return null;
    sub = payload.sub;
  } catch {
    return null; // firma, emisor, audiencia o vencimiento inválidos
  }

  const usuario = await unaFila<{ id: number; activo: boolean; es_superadmin: boolean; empresa_activa_id: number | null; nombre: string; email: string }>(
    `UPDATE usuarios SET ultimo_acceso = now() WHERE auth0_sub = $1
     RETURNING id, activo, es_superadmin, empresa_activa_id, nombre, email`,
    [sub],
  );
  if (!usuario?.activo) return null; // debe haber ingresado al menos una vez por la web

  let preferida: number | null = null;
  if (empresaPedida) {
    const e = await unaFila<{ id: number }>(`SELECT id FROM empresas WHERE id::text = $1 OR slug = $1`, [empresaPedida.trim()]);
    if (!e) return null;
    preferida = e.id;
  }
  const actor = await actorDeUsuario(usuario, preferida);
  // Si pidió una empresa a la que no pertenece, no se cambia en silencio a otra
  if (actor && preferida && actor.empresa.id !== preferida) return null;
  return actor;
}

/** Quién hace la petición: equipo (API key), persona con token de Auth0 o persona con sesión web. */
export async function obtenerActor(req: Request): Promise<Actor | null> {
  const desdeCabecera = await actorDesdeCabecera(req);
  if (desdeCabecera !== undefined) return desdeCabecera;
  return usuarioActual();
}

async function sinActor(req: Request): Promise<ErrorApi> {
  if (!req.headers.get("authorization")) {
    const s = await sesionActual();
    if (s.estado === "SIN_EMPRESA") {
      return new ErrorApi(403, "SIN_EMPRESA", "Tu cuenta aún no pertenece a ninguna bodega: registra la tuya o pide una invitación");
    }
    if (s.estado === "DESACTIVADO") return new ErrorApi(403, "CUENTA_DESACTIVADA", "Tu cuenta está desactivada");
  }
  return noAutenticado();
}

/** Actor obligatorio, con un error claro si la cuenta aún no tiene empresa. */
export async function exigirActor(req: Request): Promise<Actor> {
  const actor = await obtenerActor(req);
  if (!actor) throw await sinActor(req);
  return actor;
}

export async function exigirPermiso(req: Request, permiso: Permiso): Promise<Actor> {
  const actor = await exigirActor(req);
  if (!puede(actor.rol, permiso)) throw sinPermiso();
  return actor;
}

export function exigirUsuario(actor: Actor): ActorUsuario {
  if (actor.tipo !== "USUARIO") {
    throw new ErrorApi(403, "SOLO_USUARIOS", "Esta acción solo la puede hacer una persona");
  }
  return actor;
}

export async function exigirSuperadmin(req: Request): Promise<ActorUsuario> {
  const actor = await obtenerActor(req);
  if (!actor) throw noAutenticado();
  if (actor.tipo !== "USUARIO" || !actor.superadmin) {
    throw new ErrorApi(403, "SOLO_PLATAFORMA", "Solo el administrador de la plataforma puede hacer esto");
  }
  return actor;
}
