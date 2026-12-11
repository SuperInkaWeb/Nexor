import { NextResponse } from "next/server";
import { leerJson, ruta } from "@/lib/api";
import { ErrorApi, noAutenticado } from "@/lib/errores";
import { COOKIE_EMPRESA, usuarioActual } from "@/lib/sesion";
import { fijarEmpresaActiva } from "@/lib/repos/empresas";
import { cambioEmpresa } from "@/lib/validacion";

/** Cambia la empresa con la que trabaja la persona en el panel. */
export const POST = ruta(async (req) => {
  const actor = await usuarioActual();
  if (!actor) throw noAutenticado();
  const { empresa_id } = cambioEmpresa.parse(await leerJson(req));
  const destino = actor.empresas.find((e) => e.id === empresa_id);
  if (!destino) throw new ErrorApi(403, "SIN_ACCESO_EMPRESA", "No perteneces a esa empresa");

  await fijarEmpresaActiva(actor.id, destino.id);
  const res = NextResponse.json({ data: { empresa: destino } });
  res.cookies.set(COOKIE_EMPRESA, String(destino.id), {
    httpOnly: true, sameSite: "lax", secure: true, path: "/", maxAge: 60 * 60 * 24 * 180,
  });
  return res;
});
