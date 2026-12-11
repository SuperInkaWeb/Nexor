import { ok, parametros, ruta } from "@/lib/api";
import { exigirPermiso } from "@/lib/sesion";
import { sugerenciaDespacho } from "@/lib/repos/inventario";
import { sugerenciaDespacho as esquema } from "@/lib/validacion";

/**
 * Qué estibas debe recoger el AGV para despachar una cantidad.
 * GET /api/v1/despacho/sugerencia?sku=CG-ALA&cantidad=50
 */
export const GET = ruta(async (req) => {
  const { empresa } = await exigirPermiso(req, "inventario:leer");
  const { sku, cantidad } = esquema.parse(parametros(req));
  return ok(await sugerenciaDespacho(empresa.id, sku, cantidad));
});
