import { idNumerico, leerJson, ok, ruta } from "@/lib/api";
import { exigirPermiso, exigirUsuario } from "@/lib/sesion";
import { editarUbicacion } from "@/lib/repos/ubicaciones";
import { ubicacionEdicion } from "@/lib/validacion";

/** Cambia capacidad o pone una ubicación fuera de servicio. */
export const PATCH = ruta<{ id: string }>(async (req, { id }) => {
  const actor = exigirUsuario(await exigirPermiso(req, "ubicaciones:gestionar"));
  const cambios = ubicacionEdicion.parse(await leerJson(req));
  return ok(await editarUbicacion(actor.empresa.id, idNumerico(id), cambios, actor.id));
});
