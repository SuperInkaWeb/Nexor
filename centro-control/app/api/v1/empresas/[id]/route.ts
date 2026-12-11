import { idNumerico, leerJson, ok, ruta } from "@/lib/api";
import { exigirSuperadmin } from "@/lib/sesion";
import { editarEmpresa } from "@/lib/repos/empresas";
import { empresaEdicion } from "@/lib/validacion";

export const PATCH = ruta<{ id: string }>(async (req, { id }) => {
  const actor = await exigirSuperadmin(req);
  await editarEmpresa(idNumerico(id), empresaEdicion.parse(await leerJson(req)), actor.id);
  return ok({ actualizada: true });
});
