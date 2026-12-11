// Llamadas a la API desde componentes de cliente.
export class ErrorCliente extends Error {
  constructor(mensaje: string, public codigo: string, public detalles?: Array<{ campo: string; mensaje: string }>) {
    super(mensaje);
  }
}

export async function api<T = unknown>(metodo: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", url: string, cuerpo?: unknown): Promise<T> {
  const res = await fetch(url, {
    method: metodo,
    headers: cuerpo ? { "Content-Type": "application/json" } : undefined,
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const e = json?.error;
    throw new ErrorCliente(e?.mensaje ?? `Error ${res.status}`, e?.codigo ?? "ERROR", e?.detalles);
  }
  return json?.data as T;
}

/** Convierte un FormData en objeto, omitiendo campos vacíos. */
export function datosFormulario(form: HTMLFormElement) {
  const obj: Record<string, string> = {};
  new FormData(form).forEach((v, k) => {
    if (typeof v === "string" && v.trim() !== "") obj[k] = v.trim();
  });
  return obj;
}
