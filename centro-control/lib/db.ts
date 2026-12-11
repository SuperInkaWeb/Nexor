import "server-only";
import { neon, type NeonQueryFunction } from "@neondatabase/serverless";

// Cliente HTTP de Neon: ideal para funciones serverless en Vercel
// (sin conexiones persistentes que agotar).
let cliente: NeonQueryFunction<false, false> | null = null;

function db() {
  if (!cliente) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("Falta la variable de entorno DATABASE_URL");
    cliente = neon(url);
  }
  return cliente;
}

/** Ejecuta una consulta parametrizada ($1, $2, …) y devuelve las filas. */
export async function consulta<T = Record<string, unknown>>(
  texto: string,
  parametros: unknown[] = [],
): Promise<T[]> {
  return (await db().query(texto, parametros)) as T[];
}

/** Devuelve la primera fila o null. */
export async function unaFila<T = Record<string, unknown>>(
  texto: string,
  parametros: unknown[] = [],
): Promise<T | null> {
  const filas = await consulta<T>(texto, parametros);
  return filas[0] ?? null;
}

/**
 * Constructor de filtros WHERE dinámicos sin concatenar valores en el SQL.
 *   const f = new Filtros();
 *   f.agregar("z.codigo = ?", zona);
 *   consulta(`SELECT … ${f.where()}`, f.valores)
 */
export class Filtros {
  private partes: string[] = [];
  valores: unknown[] = [];

  agregar(condicion: string, valor: unknown) {
    if (valor === undefined || valor === null || valor === "") return this;
    this.valores.push(valor);
    // cada "?" de la condición usa el mismo valor
    this.partes.push(condicion.replaceAll("?", `$${this.valores.length}`));
    return this;
  }

  siguiente(valor: unknown) {
    this.valores.push(valor);
    return `$${this.valores.length}`;
  }

  where() {
    return this.partes.length ? `WHERE ${this.partes.join(" AND ")}` : "";
  }
}
