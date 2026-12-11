import { NextResponse } from "next/server";
import { leerJson, ruta } from "@/lib/api";
import { ErrorApi, noAutenticado } from "@/lib/errores";
import { COOKIE_EMPRESA, sesionActual } from "@/lib/sesion";
import { registrarBodegaPropia } from "@/lib/repos/empresas";
import { registroBodega } from "@/lib/validacion";

/**
 * Cada BODEGA se registra sola: quien ingresa y aún no pertenece a ninguna registra la suya
 * (con la bodega estándar) y queda como administrador. Así cada empresa
 * entra a su propio espacio; el resto de su equipo llega por invitación.
 */
export const POST = ruta(async (req) => {
  const s = await sesionActual();
  if (s.estado === "SIN_SESION") throw noAutenticado();
  if (s.estado === "DESACTIVADO") throw new ErrorApi(403, "CUENTA_DESACTIVADA", "Tu cuenta está desactivada");
  if (s.estado === "OK") throw new ErrorApi(409, "YA_TIENE_EMPRESA", "Tu cuenta ya pertenece a una bodega");
  if (!s.correoVerificado) {
    throw new ErrorApi(403, "CORREO_NO_VERIFICADO", "Verifica tu correo (revisa el mensaje que te envió el sistema de ingreso) y vuelve a entrar para registrar tu bodega");
  }

  const datos = registroBodega.parse(await leerJson(req));
  const empresa = await registrarBodegaPropia(s.usuarioId, datos);
  const res = NextResponse.json({ data: { empresa: { id: empresa.id, slug: empresa.slug, nombre: datos.nombre } } }, { status: 201 });
  res.cookies.set(COOKIE_EMPRESA, String(empresa.id), {
    httpOnly: true, sameSite: "lax", secure: true, path: "/", maxAge: 60 * 60 * 24 * 180,
  });
  return res;
});
