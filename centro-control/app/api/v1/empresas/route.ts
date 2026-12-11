import { leerJson, ok, ruta } from "@/lib/api";
import { exigirActor, exigirSuperadmin } from "@/lib/sesion";
import { crearEmpresa, listarEmpresas } from "@/lib/repos/empresas";
import { empresaNueva } from "@/lib/validacion";
import { enviarInvitacion } from "@/lib/correo";

/** Superadmin: todas las empresas con métricas. Resto: las empresas a las que pertenece. */
export const GET = ruta(async (req) => {
  const actor = await exigirActor(req);
  if (actor.tipo === "USUARIO" && actor.superadmin) return ok(await listarEmpresas());
  return ok(actor.tipo === "USUARIO" ? actor.empresas : [actor.empresa]);
});

/** Crea una empresa cliente (opcional: bodega estándar + invitación al primer admin). */
export const POST = ruta(async (req) => {
  const actor = await exigirSuperadmin(req);
  const datos = empresaNueva.parse(await leerJson(req));
  const creada = await crearEmpresa(datos, actor.id);
  const origen = process.env.APP_BASE_URL || new URL(req.url).origin;
  const enlace = creada.invitacion ? `${origen}/invitacion/${creada.invitacion.token}` : null;
  const correo = creada.invitacion && enlace
    ? await enviarInvitacion({
        email: creada.invitacion.email, empresa: datos.nombre, rol: creada.invitacion.rol,
        enlace, invita: actor.nombre, expira: creada.invitacion.expira,
      })
    : null;
  return ok({ ...creada, enlace_invitacion: enlace, correo }, { estado: 201 });
});
