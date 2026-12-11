import { idNumerico, ok, ruta } from "@/lib/api";
import { ErrorApi, noEncontrado } from "@/lib/errores";
import { exigirPermiso, exigirUsuario } from "@/lib/sesion";
import { obtenerInvitacion } from "@/lib/repos/usuarios";
import { enviarInvitacion } from "@/lib/correo";

/** Vuelve a enviar por correo una invitación pendiente. */
export const POST = ruta<{ id: string }>(async (req, { id }) => {
  const actor = exigirUsuario(await exigirPermiso(req, "usuarios:gestionar"));
  const inv = await obtenerInvitacion(actor.empresa.id, idNumerico(id));
  if (!inv) throw noEncontrado("La invitación");
  if (inv.estado !== "PENDIENTE") throw new ErrorApi(409, "INVITACION_NO_PENDIENTE", "Solo se reenvían invitaciones pendientes");
  const origen = process.env.APP_BASE_URL || new URL(req.url).origin;
  const correo = await enviarInvitacion({
    email: inv.email, empresa: actor.empresa.nombre, rol: inv.rol,
    enlace: `${origen}/invitacion/${inv.token}`, invita: actor.nombre, expira: inv.expira,
  });
  return ok({ correo });
});
