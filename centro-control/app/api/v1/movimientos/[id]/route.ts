import { ok, ruta } from "@/lib/api";
import { ErrorApi, noEncontrado } from "@/lib/errores";
import { exigirPermiso } from "@/lib/sesion";
import { obtener } from "@/lib/repos/movimientos";

export const GET = ruta<{ id: string }>(async (req, { id }) => {
  const { empresa } = await exigirPermiso(req, "inventario:leer");
  if (!/^\d+$/.test(id)) throw new ErrorApi(400, "ID_INVALIDO", "El identificador no es válido");
  const mov = await obtener(empresa.id, id);
  if (!mov) throw noEncontrado("El movimiento");
  return ok(mov);
});
