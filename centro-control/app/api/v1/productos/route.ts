import { leerJson, ok, parametros, ruta } from "@/lib/api";
import { exigirPermiso, exigirUsuario } from "@/lib/sesion";
import { crearProducto, listarProductos } from "@/lib/repos/catalogo";
import { productoNuevo } from "@/lib/validacion";

export const GET = ruta(async (req) => {
  const { empresa } = await exigirPermiso(req, "inventario:leer");
  const filas = await listarProductos(empresa.id, parametros(req).inactivos === "true");
  return ok(filas, { meta: { total: filas.length } });
});

export const POST = ruta(async (req) => {
  const actor = exigirUsuario(await exigirPermiso(req, "catalogo:gestionar"));
  const datos = productoNuevo.parse(await leerJson(req));
  return ok(await crearProducto(actor.empresa.id, datos, actor.id), { estado: 201 });
});
