import { idNumerico, leerJson, ok, ruta } from "@/lib/api";
import { noEncontrado } from "@/lib/errores";
import { exigirPermiso, exigirUsuario } from "@/lib/sesion";
import { editarCliente, obtenerCliente } from "@/lib/repos/clientes";
import { clienteEdicion } from "@/lib/validacion";

export const GET = ruta<{ id: string }>(async (req, { id }) => {
  const { empresa } = await exigirPermiso(req, "inventario:leer");
  const cliente = await obtenerCliente(empresa.id, idNumerico(id));
  if (!cliente) throw noEncontrado("El cliente");
  return ok(cliente);
});

/** Edita datos del cliente o lo desactiva (sus productos y su historial se conservan). */
export const PATCH = ruta<{ id: string }>(async (req, { id }) => {
  const actor = exigirUsuario(await exigirPermiso(req, "catalogo:gestionar"));
  const cambios = clienteEdicion.parse(await leerJson(req));
  return ok(await editarCliente(actor.empresa.id, idNumerico(id), cambios, actor.id));
});
