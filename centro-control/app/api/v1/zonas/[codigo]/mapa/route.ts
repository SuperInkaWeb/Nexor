import { ok, ruta } from "@/lib/api";
import { noEncontrado } from "@/lib/errores";
import { exigirPermiso } from "@/lib/sesion";
import { mapaZona } from "@/lib/repos/inventario";

/** Celdas de la zona (rack × nivel × posición) con su ocupación. */
export const GET = ruta<{ codigo: string }>(async (req, { codigo }) => {
  const { empresa } = await exigirPermiso(req, "inventario:leer");
  const celdas = await mapaZona(empresa.id, codigo);
  if (!celdas.length) throw noEncontrado(`La zona ${codigo}`);
  return ok(celdas);
});
