import { ok, ruta } from "@/lib/api";
import { exigirPermiso } from "@/lib/sesion";
import { ocupacionZonas, resumen } from "@/lib/repos/inventario";

export const GET = ruta(async (req) => {
  const { empresa } = await exigirPermiso(req, "inventario:leer");
  const [indicadores, zonas] = await Promise.all([resumen(empresa.id), ocupacionZonas(empresa.id)]);
  return ok({ empresa, indicadores, zonas });
});
