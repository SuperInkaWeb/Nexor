import { ok, ruta } from "@/lib/api";
import { exigirPermiso, exigirUsuario } from "@/lib/sesion";
import { enviarPrueba } from "@/lib/correo";

/** Envía un correo de prueba a quien lo pide, para confirmar la configuración. */
export const POST = ruta(async (req) => {
  const actor = exigirUsuario(await exigirPermiso(req, "usuarios:gestionar"));
  return ok({ para: actor.email, correo: await enviarPrueba(actor.email, actor.empresa.nombre) });
});
