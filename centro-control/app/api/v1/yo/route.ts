import { ok, ruta } from "@/lib/api";
import { NOMBRE_ROL, puede, type Permiso } from "@/lib/permisos";
import { exigirActor } from "@/lib/sesion";

const PERMISOS: Permiso[] = [
  "inventario:leer", "movimientos:registrar", "movimientos:ajustar", "catalogo:gestionar",
  "ubicaciones:gestionar", "usuarios:gestionar", "apikeys:gestionar", "configuracion:gestionar",
];

/** Quién soy y qué puedo hacer (sirve para usuarios y equipos). */
export const GET = ruta(async (req) => {
  const actor = await exigirActor(req);
  return ok({
    ...actor,
    rol_nombre: NOMBRE_ROL[actor.rol],
    permisos: PERMISOS.filter((p) => puede(actor.rol, p)),
  });
});
