import { ok, ruta } from "@/lib/api";
import { exigirPermiso } from "@/lib/sesion";
import { listarMiembros } from "@/lib/repos/usuarios";

/** Personas que pertenecen a la empresa activa, con su rol. */
export const GET = ruta(async (req) => {
  const { empresa } = await exigirPermiso(req, "usuarios:gestionar");
  return ok(await listarMiembros(empresa.id));
});
