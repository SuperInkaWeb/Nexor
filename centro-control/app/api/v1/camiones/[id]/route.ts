import { ok, ruta } from "@/lib/api";
import { noEncontrado } from "@/lib/errores";
import { quitarCamion } from "@/lib/repos/camiones";
import { exigirPermiso } from "@/lib/sesion";

/** Quita un camión de la programación de la bodega. */
export const DELETE = ruta<{ id: string }>(async (req, { id }) => {
  const actor = await exigirPermiso(req, "movimientos:registrar");
  if (!(await quitarCamion(actor.empresa.id, id))) throw noEncontrado("Camión");
  return ok({ eliminado: id });
});
