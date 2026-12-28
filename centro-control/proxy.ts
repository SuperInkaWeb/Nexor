import { NextResponse, type NextRequest } from "next/server";
import { auth0 } from "@/lib/auth0";

// Next.js 16: este archivo reemplaza a middleware.ts.
// 1) Deja que Auth0 atienda /auth/* y renueve la sesión.
// 2) Protege las páginas del panel: sin sesión → pantalla de ingreso.
//    La API (/api/*) responde 401 en JSON por su cuenta, para que los
//    equipos con API key no reciban redirecciones HTML.
const PUBLICAS = ["/", "/favicon.ico"];
// /marca: logos públicos (los usa la pantalla de inicio de sesión de Auth0)
const PREFIJOS_PUBLICOS = ["/auth", "/api", "/invitacion", "/marca"];

export async function proxy(request: NextRequest) {
  const respuestaAuth = await auth0.middleware(request);
  const { pathname, search } = request.nextUrl;

  if (PREFIJOS_PUBLICOS.some((p) => pathname.startsWith(p)) || PUBLICAS.includes(pathname)) {
    return respuestaAuth;
  }

  const sesion = await auth0.getSession(request);
  if (!sesion) {
    const login = new URL("/auth/login", request.nextUrl.origin);
    login.searchParams.set("returnTo", pathname + search);
    return NextResponse.redirect(login);
  }
  return respuestaAuth;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt).*)"],
};
