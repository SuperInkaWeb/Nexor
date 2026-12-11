import { z } from "zod";
import { leerJson, ok, parametros, ruta } from "@/lib/api";
import { exigirPermiso, exigirUsuario } from "@/lib/sesion";
import { crearUbicacion, listarUbicaciones } from "@/lib/repos/ubicaciones";
import { ubicacionNueva } from "@/lib/validacion";

const filtros = z.object({
  zona: z.string().optional(),
  tipo: z.string().optional(),
  libres: z.enum(["true", "false"]).optional().transform((v) => v === "true"),
});

/** ?libres=true devuelve solo las que aún aceptan estibas (útil para el AGV). */
export const GET = ruta(async (req) => {
  const { empresa } = await exigirPermiso(req, "inventario:leer");
  const filas = await listarUbicaciones(empresa.id, filtros.parse(parametros(req)));
  return ok(filas, { meta: { total: filas.length } });
});

export const POST = ruta(async (req) => {
  const actor = exigirUsuario(await exigirPermiso(req, "ubicaciones:gestionar"));
  const datos = ubicacionNueva.parse(await leerJson(req));
  return ok(await crearUbicacion(actor.empresa.id, datos, actor.id), { estado: 201 });
});
