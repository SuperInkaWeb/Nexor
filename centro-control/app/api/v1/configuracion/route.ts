import { leerJson, ok, ruta } from "@/lib/api";
import { consulta } from "@/lib/db";
import { exigirPermiso, exigirUsuario } from "@/lib/sesion";
import { umbralesVencimiento } from "@/lib/repos/inventario";
import { auditar } from "@/lib/repos/auditoria";
import { configuracionEdicion } from "@/lib/validacion";

/** Umbrales de vencimiento de la empresa: alerta (90), FEFO (30) y caducado (7). */
export const GET = ruta(async (req) => {
  const { empresa } = await exigirPermiso(req, "inventario:leer");
  const u = await umbralesVencimiento(empresa.id);
  return ok({ dias_alerta_vencimiento: u.alerta, dias_fefo: u.fefo, dias_caducado: u.caducado });
});

export const PUT = ruta(async (req) => {
  const actor = exigirUsuario(await exigirPermiso(req, "configuracion:gestionar"));
  const c = configuracionEdicion.parse(await leerJson(req));
  for (const [clave, valor] of Object.entries(c)) {
    await consulta(
      `INSERT INTO configuracion (empresa_id, clave, valor, descripcion)
       SELECT $1, $2, $3, descripcion FROM configuracion WHERE empresa_id IS NULL AND clave = $2
       ON CONFLICT (coalesce(empresa_id, 0), clave) DO UPDATE SET valor = EXCLUDED.valor, actualizado = now()`,
      [actor.empresa.id, clave, String(valor)],
    );
  }
  await auditar(actor.empresa.id, actor.id, "configuracion.editada", "configuracion", actor.empresa.id, c);
  return ok(c);
});
