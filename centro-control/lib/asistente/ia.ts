import "server-only";
import { generateText, isStepCount } from "ai";
import { contexto, responder, type Empresa } from "./responder";
import { herramientas } from "./herramientas";
import { elegirModelo, limpiarTexto } from "./modelo";
import { instrucciones } from "./prompt";
import type { Respuesta } from "./tipos";

// Coordinador de la IA de bodega: une el modelo (modelo abierto propio en la nube,
// como Ollama Cloud o Qwen3 en vLLM, o el AI Gateway), el prompt maestro por módulos, las herramientas y la respuesta.
//
// El modelo entiende la pregunta libre y decide qué consultar, pero NO toca la
// base de datos: usa herramientas de solo lectura limitadas a la empresa de la
// sesión, y «proponer_movimiento», que solo deja una orden lista para que la
// persona la confirme (la registra POST /api/v1/movimientos con sus validaciones).
//
// Si la IA falla (servidor apagado, sin conexión, tiempo agotado) responde el
// asistente por reglas, para que el chat nunca quede sin respuesta.

const MAX_PASOS = 6;

export type Turno = { rol: "persona" | "asistente"; texto: string };

export function iaActiva() {
  return process.env.ASISTENTE_IA !== "off";
}

export async function responderConIA(
  pregunta: string,
  historial: Turno[],
  empresa: Empresa,
  usuario: string,
  opciones: { puedeOrdenar?: boolean } = {},
): Promise<Respuesta> {
  if (!iaActiva()) return { ...(await responder(pregunta, empresa)), modo: "reglas" };

  const ctx = await contexto(empresa);
  const consultas: Respuesta[] = [];
  const m = elegirModelo();
  const puedeOrdenar = opciones.puedeOrdenar ?? false;

  try {
    const { text } = await generateText({
      model: m.modelo,
      instructions: instrucciones(ctx, { qwen3: m.qwen3, puedeOrdenar }),
      messages: [
        ...historial.slice(-8).map((t) => ({
          role: t.rol === "persona" ? ("user" as const) : ("assistant" as const),
          content: t.texto.slice(0, 1500),
        })),
        { role: "user" as const, content: pregunta },
      ],
      tools: herramientas(ctx, consultas, puedeOrdenar),
      stopWhen: isStepCount(MAX_PASOS),
      maxOutputTokens: 700,
      temperature: m.proveedor === "propia" ? 0.2 : undefined,
      timeout: m.tiempoMs,
      providerOptions: m.proveedor === "gateway" ? { gateway: { user: usuario, tags: ["asistente-bodega"] } } : m.opciones,
    });

    // La propuesta (si hay) manda; si no, la tabla sale de la última consulta con datos
    const propuesta = [...consultas].reverse().find((c) => c.propuesta);
    const ultima = propuesta ?? [...consultas].reverse().find((c) => c.tabla) ?? consultas.at(-1);
    const texto = limpiarTexto(text);
    return {
      intencion: ultima?.intencion ?? "CONVERSACION",
      texto: texto || ultima?.texto || "No encontré una respuesta. ¿Puedes decirlo de otra forma?",
      tabla: ultima?.tabla,
      enlace: ultima?.enlace,
      sugerencias: ultima?.sugerencias ?? ["¿Cómo está la bodega?", "¿Qué productos están próximos a vencer?", "¿Hay espacios libres?"],
      propuesta: propuesta?.propuesta,
      modo: "ia",
    };
  } catch (e) {
    console.error(`[asistente] la IA (${m.proveedor}: ${m.nombre}) no respondió; se usan las reglas: ${detalleError(e)}`);
    return { ...(await responder(pregunta, empresa)), modo: "reglas" };
  }
}

/** Texto útil del error del servidor de IA: código HTTP y respuesta, sin la clave. */
function detalleError(e: unknown): string {
  if (!(e instanceof Error)) return String(e);
  const x = e as Error & { statusCode?: number; responseBody?: string; cause?: unknown };
  const partes = [`${e.name}: ${e.message || "(sin mensaje)"}`];
  if (x.statusCode) partes.push(`HTTP ${x.statusCode}`);
  if (x.responseBody) partes.push(`respuesta: ${x.responseBody.slice(0, 500)}`);
  if (x.cause instanceof Error) partes.push(`causa: ${x.cause.name}: ${x.cause.message}`);
  return partes.join(" · ");
}
