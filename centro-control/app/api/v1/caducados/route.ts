import { ok, ruta } from "@/lib/api";
import { exigirPermiso } from "@/lib/sesion";
import { caducadosEnPuesto, caducadosPendientes, umbralesVencimiento } from "@/lib/repos/inventario";

/**
 * Lotes caducados (≤ 7 días para vencer, configurable):
 *  - pendientes: siguen en racks o muelles y el AGV debe llevarlos al puesto de caducados
 *  - en_puesto: ya están en el puesto de caducados, esperando disposición final
 */
export const GET = ruta(async (req) => {
  const { empresa } = await exigirPermiso(req, "inventario:leer");
  const [pendientes, en_puesto, umbral] = await Promise.all([
    caducadosPendientes(empresa.id), caducadosEnPuesto(empresa.id), umbralesVencimiento(empresa.id),
  ]);
  return ok({ umbral_dias: umbral.caducado, pendientes, en_puesto });
});
