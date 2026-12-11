import { ok, ruta } from "@/lib/api";
import { exigirPermiso } from "@/lib/sesion";
import { listarCategorias } from "@/lib/repos/catalogo";

export const GET = ruta(async (req) => {
  const { empresa } = await exigirPermiso(req, "inventario:leer");
  return ok(await listarCategorias(empresa.id));
});
