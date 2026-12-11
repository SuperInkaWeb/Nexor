import { leerJson, ok, ruta } from "@/lib/api";
import { exigirPermiso, exigirUsuario } from "@/lib/sesion";
import { crearApiKey, listarApiKeys } from "@/lib/repos/usuarios";
import { apiKeyNueva } from "@/lib/validacion";

export const GET = ruta(async (req) => {
  const { empresa } = await exigirPermiso(req, "apikeys:gestionar");
  return ok(await listarApiKeys(empresa.id));
});

/** Crea una clave para un equipo. La respuesta trae la clave completa una sola vez. */
export const POST = ruta(async (req) => {
  const actor = exigirUsuario(await exigirPermiso(req, "apikeys:gestionar"));
  const datos = apiKeyNueva.parse(await leerJson(req));
  return ok(await crearApiKey(actor.empresa.id, datos, actor.id), { estado: 201 });
});
