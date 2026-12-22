// Forma de las respuestas del asistente (compartida entre servidor y navegador).

export type Tono = "critico" | "advertencia" | "correcto" | "info" | "primario";

export type Celda = string | number | { texto: string; tono?: Tono; href?: string };

export type Respuesta = {
  /** Qué entendió el asistente (para pruebas y para el registro). */
  intencion: string;
  /** Texto principal. Admite **negrita** y saltos de línea. */
  texto: string;
  /** Tabla opcional con el detalle. */
  tabla?: { columnas: string[]; filas: Celda[][]; numericas?: number[]; mas?: number };
  /** Enlace para ver o hacer más en la pantalla correspondiente. */
  enlace?: { texto: string; href: string };
  /** Preguntas que se pueden tocar para seguir. */
  sugerencias: string[];
  /** «ia» si respondió la IA; «reglas» si respondió el asistente sin IA (respaldo). */
  modo?: "ia" | "reglas";
  /** Orden preparada por la IA. Solo se registra si la persona toca «Confirmar». */
  propuesta?: Propuesta;
};

/**
 * Orden de traslado o salida que la IA deja lista. Al confirmarla, el navegador
 * la envía a POST /api/v1/movimientos, que vuelve a validar permisos, stock,
 * temperatura, capacidad y caducados. Los robots y la simulación la ejecutan
 * como cualquier otro movimiento registrado.
 */
export type Propuesta = {
  tipo: "TRASLADO" | "SALIDA";
  sku: string;
  producto: string;
  lote: string;
  cantidad: number;
  origen: string;
  destino?: string;
  estiba?: string;
  motivo: string;
  referencia: string;
  advertencias: string[];
};
