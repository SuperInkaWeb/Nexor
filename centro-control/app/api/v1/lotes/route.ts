import { leerJson, ok, parametros, ruta } from "@/lib/api";
import { exigirPermiso } from "@/lib/sesion";
import { crearLote, listarLotes } from "@/lib/repos/catalogo";
import { loteNuevo } from "@/lib/validacion";

export const GET = ruta(async (req) => {
  const { empresa } = await exigirPermiso(req, "inventario:leer");
  const filas = await listarLotes(empresa.id, parametros(req).sku);
  return ok(filas, { meta: { total: filas.length } });
});

/** Registra un lote de producción (la estación de inventario lo hace al etiquetar). */
export const POST = ruta(async (req) => {
  const { empresa } = await exigirPermiso(req, "movimientos:registrar");
  const datos = loteNuevo.parse(await leerJson(req));
  return ok(await crearLote(empresa.id, datos), { estado: 201 });
});
