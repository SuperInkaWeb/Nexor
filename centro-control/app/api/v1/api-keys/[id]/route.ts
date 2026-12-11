import { idNumerico, ok, ruta } from "@/lib/api";
import { exigirPermiso, exigirUsuario } from "@/lib/sesion";
import { revocarApiKey } from "@/lib/repos/usuarios";

/** Revoca la clave: el equipo deja de poder operar de inmediato. */
export const DELETE = ruta<{ id: string }>(async (req, { id }) => {
  const actor = exigirUsuario(await exigirPermiso(req, "apikeys:gestionar"));
  await revocarApiKey(actor.empresa.id, idNumerico(id), actor.id);
  return ok({ revocada: true });
});
