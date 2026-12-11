import "server-only";
import { redirect } from "next/navigation";
import { usuarioActual } from "./sesion";
import { puede, type Permiso } from "./permisos";

/** Usuario de la página actual, con su empresa activa (el layout ya garantiza que exista). */
export async function usuarioDePagina() {
  const u = await usuarioActual();
  if (!u) redirect("/auth/login");
  return { ...u, puede: (p: Permiso) => puede(u.rol, p) };
}

type Busqueda = Record<string, string | string[] | undefined>;

export function plano(sp: Busqueda): Record<string, string> {
  const r: Record<string, string> = {};
  for (const [k, v] of Object.entries(sp)) {
    const s = Array.isArray(v) ? v[0] : v;
    if (s) r[k] = s;
  }
  return r;
}
