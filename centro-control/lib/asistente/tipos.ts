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
};
