// Errores de dominio con código estable y estado HTTP.

export class ErrorApi extends Error {
  constructor(
    public estado: number,
    public codigo: string,
    mensaje: string,
    public detalles?: unknown,
  ) {
    super(mensaje);
  }
}

export const noAutenticado = () =>
  new ErrorApi(401, "NO_AUTENTICADO", "Inicia sesión o envía una API key válida");
export const sinPermiso = () =>
  new ErrorApi(403, "SIN_PERMISO", "Tu rol no permite esta acción");
export const noEncontrado = (que: string) =>
  new ErrorApi(404, "NO_ENCONTRADO", `${que} no existe`);

// Las funciones SQL lanzan mensajes "CODIGO|mensaje legible".
const ESTADO_POR_CODIGO: Record<string, number> = {
  STOCK_INSUFICIENTE: 409,
  UBICACION_LLENA: 409,
  UBICACION_INACTIVA: 409,
  ZONA_INCOMPATIBLE: 422,
  DATOS_INVALIDOS: 422,
  CANTIDAD_INVALIDA: 422,
  LOTE_NO_EXISTE: 404,
  UBICACION_NO_EXISTE: 404,
  HISTORIAL_INMUTABLE: 409,
  LOTE_CADUCADO: 409,
  CADUCADOS_LLENO: 409,
  UMBRALES_INVALIDOS: 422,
};

/** Convierte errores de PostgreSQL en ErrorApi cuando se reconocen. */
export function traducirErrorBD(err: unknown): ErrorApi | null {
  const e = err as { message?: string; code?: string; constraint?: string; detail?: string };
  const msg = e?.message ?? "";
  const m = msg.match(/^([A-Z_]+)\|(.+)$/s);
  if (m && ESTADO_POR_CODIGO[m[1]]) return new ErrorApi(ESTADO_POR_CODIGO[m[1]], m[1], m[2]);
  if (e?.code === "23505") return new ErrorApi(409, "DUPLICADO", "Ya existe un registro con ese código", e.detail);
  if (e?.code === "23503") return new ErrorApi(422, "REFERENCIA_INVALIDA", "Un dato relacionado no existe", e.detail);
  if (e?.code === "23514") return new ErrorApi(422, "DATOS_INVALIDOS", "Un valor no cumple las reglas", e.constraint);
  return null;
}
