// Doble de prueba de AI SDK: no llama a ningún modelo. Simula que la IA usa una
// herramienta (globalThis.__ia = { herramienta, entrada, texto }) o que falla.
type Herramienta = { execute: (entrada: unknown, opciones?: unknown) => Promise<unknown> };
type Opciones = { tools: Record<string, Herramienta>; messages: Array<{ role: string; content: string }>; instructions: string };

export const llamadas: Opciones[] = [];

export function tool<T>(definicion: T): T {
  return definicion;
}

export function isStepCount(n: number) {
  return n;
}

export async function generateText(opciones: Opciones) {
  const g = globalThis as { __ia?: { herramienta?: string; entrada?: unknown; texto?: string; falla?: boolean } };
  (globalThis as { __iaLlamadas?: Opciones[] }).__iaLlamadas = [...((globalThis as { __iaLlamadas?: Opciones[] }).__iaLlamadas ?? []), opciones];
  const ia = g.__ia ?? {};
  if (ia.falla) throw new Error("Sin crédito en AI Gateway (simulado)");
  const resultados: unknown[] = [];
  if (ia.herramienta) resultados.push(await opciones.tools[ia.herramienta].execute(ia.entrada ?? {}, {}));
  return { text: ia.texto ?? "Respuesta simulada de la IA.", steps: [{ toolResults: resultados }] };
}
