import { z } from "zod";
import { ok, parametros, ruta } from "@/lib/api";
import { exigirPermiso } from "@/lib/sesion";
import { listar } from "@/lib/repos/alertas";
import { SEVERIDADES } from "@/lib/validacion";

const filtros = z.object({ severidad: z.enum(SEVERIDADES).optional(), tipo: z.string().optional() });

/** Alertas calculadas en vivo: mínimos, vencimientos (90/30/7 días) y cadena de frío. */
export const GET = ruta(async (req) => {
  const { empresa } = await exigirPermiso(req, "inventario:leer");
  const filas = await listar(empresa.id, filtros.parse(parametros(req)));
  return ok(filas, { meta: { total: filas.length } });
});
