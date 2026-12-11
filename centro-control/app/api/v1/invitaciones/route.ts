import { leerJson, ok, ruta } from "@/lib/api";
import { exigirPermiso, exigirUsuario } from "@/lib/sesion";
import { invitar, listarInvitaciones } from "@/lib/repos/usuarios";
import { enviarInvitacion } from "@/lib/correo";
import { invitacionNueva } from "@/lib/validacion";

export const GET = ruta(async (req) => {
  const { empresa } = await exigirPermiso(req, "usuarios:gestionar");
  return ok(await listarInvitaciones(empresa.id));
});

/**
 * Invita un correo a la empresa activa con un rol y envía el correo de
 * invitación (si el envío está configurado). La respuesta incluye el enlace y
 * el resultado del envío en `correo`.
 */
export const POST = ruta(async (req) => {
  const actor = exigirUsuario(await exigirPermiso(req, "usuarios:gestionar"));
  const datos = invitacionNueva.parse(await leerJson(req));
  const inv = await invitar(actor.empresa.id, datos, actor.id);
  const origen = process.env.APP_BASE_URL || new URL(req.url).origin;
  const enlace = `${origen}/invitacion/${inv.token}`;
  const correo = await enviarInvitacion({
    email: inv.email, empresa: actor.empresa.nombre, rol: inv.rol, enlace, invita: actor.nombre, expira: inv.expira,
  });
  return ok({ ...inv, enlace, empresa: actor.empresa.nombre, correo }, { estado: 201 });
});
