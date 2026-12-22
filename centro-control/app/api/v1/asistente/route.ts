import { z } from "zod";
import { leerJson, ok, ruta } from "@/lib/api";
import { exigirPermiso } from "@/lib/sesion";
import { bienvenida } from "@/lib/asistente/responder";
import { responderConIA } from "@/lib/asistente/ia";
import { puede } from "@/lib/permisos";

const pregunta = z.object({
  pregunta: z.string().trim().min(1, "Escribe una pregunta").max(500, "Máximo 500 caracteres"),
  /** Últimos mensajes de la conversación, para entender preguntas de seguimiento («¿y cuántas hay?»). */
  historial: z
    .array(z.object({ rol: z.enum(["persona", "asistente"]), texto: z.string().max(2000) }))
    .max(10)
    .optional(),
});

// La IA puede usar varias herramientas antes de responder
// Hasta 5 minutos (máximo del plan Hobby): un servidor de IA sin GPU puede tardar
// más de un minuto en la primera pregunta tras encenderse.
export const maxDuration = 300;

/**
 * Asistente de bodega con IA: entiende preguntas libres en español y responde con
 * los datos de la empresa activa, consultados con herramientas de solo lectura.
 * También puede dejar una orden de traslado o salida lista (`propuesta`); se
 * registra solo cuando la persona la confirma con POST /api/v1/movimientos.
 * Si la IA no está disponible, responde el asistente por reglas (campo `modo`).
 */
export const POST = ruta(async (req) => {
  const actor = await exigirPermiso(req, "inventario:leer");
  const { pregunta: texto, historial } = pregunta.parse(await leerJson(req));
  const usuario = actor.tipo === "USUARIO" ? `usuario-${actor.id}` : `equipo-${actor.apiKeyId}`;
  // Solo quien puede registrar movimientos recibe órdenes listas para confirmar
  const puedeOrdenar = puede(actor.rol, "movimientos:registrar");
  return ok(await responderConIA(texto, historial ?? [], { id: actor.empresa.id, nombre: actor.empresa.nombre }, usuario, { puedeOrdenar }));
});

/** Saludo inicial con preguntas sugeridas armadas con los datos de la empresa. */
export const GET = ruta(async (req) => {
  const actor = await exigirPermiso(req, "inventario:leer");
  const nombre = actor.tipo === "USUARIO" ? actor.nombre.split(" ")[0] : actor.dispositivo ?? "equipo";
  return ok(await bienvenida({ id: actor.empresa.id, nombre: actor.empresa.nombre }, nombre));
});
