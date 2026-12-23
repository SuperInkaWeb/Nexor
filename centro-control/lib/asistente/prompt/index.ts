import type { Contexto } from "../responder";
import { identidad } from "./identidad";
import { CUANDO_NO_RESPONDER, FORMA_RESPUESTA, OPTIMIZACION, ORDENES, REGLAS_NEGOCIO } from "./reglas";
import { EJEMPLOS } from "./ejemplos";
import { SEGURIDAD } from "./seguridad";

// Prompt maestro de la IA de bodega, armado por módulos (identidad, reglas,
// ejemplos y seguridad) más los datos de la bodega activa (catálogo y zonas).
// Cada cambio de texto sube la versión, que se guarda con los resultados de la
// evaluación (npm run evaluar:ia) para comparar versiones.

export const VERSION_PROMPT = "1.2.0";

export function instrucciones(ctx: Contexto, opciones: { qwen3?: boolean; puedeOrdenar?: boolean } = {}) {
  const hoy = new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", dateStyle: "full" }).format(new Date());
  const productos = ctx.productos
    .slice(0, 150)
    .map((p) => `${p.sku} · ${p.nombre} (${p.clase_temperatura.toLowerCase()})${p.cliente ? ` · cliente: ${p.cliente}` : ""}`)
    .join("\n");
  const zonas = ctx.zonas.map((z) => `${z.codigo} · ${z.nombre} (${z.tipo.toLowerCase()})`).join("\n");
  const permiso = opciones.puedeOrdenar
    ? "La persona puede registrar movimientos: puedes preparar órdenes."
    : "La persona tiene rol de solo consulta: no prepares órdenes; explica que debe pedirlas a un operador o supervisor.";

  return [
    identidad(ctx, hoy),
    REGLAS_NEGOCIO,
    FORMA_RESPUESTA,
    ORDENES,
    permiso,
    OPTIMIZACION,
    CUANDO_NO_RESPONDER,
    EJEMPLOS,
    SEGURIDAD,
    `CATÁLOGO DE PRODUCTOS (SKU · nombre · cliente dueño)\n${productos || "(sin productos)"}`,
    `ZONAS (código · nombre)\n${zonas || "(sin zonas)"}`,
    // Qwen3: responde sin el modo de razonamiento extendido (más rápido)
    opciones.qwen3 ? "/no_think" : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}
