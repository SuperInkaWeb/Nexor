import { idNumerico, leerJson, ok, ruta } from "@/lib/api";
import { exigirPermiso, exigirUsuario } from "@/lib/sesion";
import { editarMiembro } from "@/lib/repos/usuarios";
import { miembroEdicion } from "@/lib/validacion";

/** Cambia el rol de un miembro o lo retira de la empresa (activo: false). */
export const PATCH = ruta<{ id: string }>(async (req, { id }) => {
  const actor = exigirUsuario(await exigirPermiso(req, "usuarios:gestionar"));
  const cambios = miembroEdicion.parse(await leerJson(req));
  return ok(await editarMiembro(actor.empresa.id, idNumerico(id), cambios, actor.id));
});
