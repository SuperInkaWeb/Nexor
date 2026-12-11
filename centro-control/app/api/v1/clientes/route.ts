import { leerJson, ok, parametros, ruta } from "@/lib/api";
import { exigirPermiso, exigirUsuario } from "@/lib/sesion";
import { crearCliente, listarClientes } from "@/lib/repos/clientes";
import { clienteNuevo } from "@/lib/validacion";

/** Clientes de la bodega (dueños de la mercancía), con lo que tienen guardado. */
export const GET = ruta(async (req) => {
  const { empresa } = await exigirPermiso(req, "inventario:leer");
  const filas = await listarClientes(empresa.id, parametros(req).inactivos === "true");
  return ok(filas, { meta: { total: filas.length } });
});

/** Registra un cliente de la bodega. */
export const POST = ruta(async (req) => {
  const actor = exigirUsuario(await exigirPermiso(req, "catalogo:gestionar"));
  const datos = clienteNuevo.parse(await leerJson(req));
  return ok(await crearCliente(actor.empresa.id, datos, actor.id), { estado: 201 });
});
