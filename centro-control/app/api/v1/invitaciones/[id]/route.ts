import { idNumerico, ok, ruta } from "@/lib/api";
import { exigirPermiso, exigirUsuario } from "@/lib/sesion";
import { revocarInvitacion } from "@/lib/repos/usuarios";

export const DELETE = ruta<{ id: string }>(async (req, { id }) => {
  const actor = exigirUsuario(await exigirPermiso(req, "usuarios:gestionar"));
  await revocarInvitacion(actor.empresa.id, idNumerico(id), actor.id);
  return ok({ revocada: true });
});
