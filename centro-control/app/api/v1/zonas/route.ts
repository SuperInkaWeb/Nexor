import { ok, ruta } from "@/lib/api";
import { exigirPermiso } from "@/lib/sesion";
import { ocupacionZonas } from "@/lib/repos/inventario";

export const GET = ruta(async (req) => {
  const { empresa } = await exigirPermiso(req, "inventario:leer");
  return ok(await ocupacionZonas(empresa.id));
});
