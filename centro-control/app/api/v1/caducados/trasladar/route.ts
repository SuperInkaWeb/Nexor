import { ok, ruta } from "@/lib/api";
import { exigirPermiso } from "@/lib/sesion";
import { trasladarCaducados } from "@/lib/repos/inventario";

/** Registra el traslado de todos los caducados pendientes a posiciones libres del puesto de caducados. */
export const POST = ruta(async (req) => {
  const actor = await exigirPermiso(req, "movimientos:registrar");
  return ok(await trasladarCaducados(actor));
});
