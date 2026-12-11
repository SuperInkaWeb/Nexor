import "server-only";
import { NextResponse } from "next/server";
import { z } from "zod";
import { ErrorApi, traducirErrorBD } from "./errores";

// Formato único de respuesta:
//   éxito → { data, meta? }
//   error → { error: { codigo, mensaje, detalles? } }

export function ok<T>(data: T, init?: { estado?: number; meta?: Record<string, unknown> }) {
  return NextResponse.json(
    init?.meta ? { data, meta: init.meta } : { data },
    { status: init?.estado ?? 200 },
  );
}

export function respuestaError(err: unknown) {
  const e =
    err instanceof ErrorApi
      ? err
      : err instanceof z.ZodError
        ? new ErrorApi(
            422,
            "VALIDACION",
            "Revisa los datos enviados",
            err.issues.map((i) => ({ campo: i.path.join("."), mensaje: i.message })),
          )
        : traducirErrorBD(err);

  if (!e) {
    console.error("[api] error no controlado", err);
    return NextResponse.json(
      { error: { codigo: "ERROR_INTERNO", mensaje: "Ocurrió un error inesperado" } },
      { status: 500 },
    );
  }
  return NextResponse.json(
    { error: { codigo: e.codigo, mensaje: e.message, ...(e.detalles ? { detalles: e.detalles } : {}) } },
    { status: e.estado },
  );
}

type Contexto<P> = { params: Promise<P> };

/** Envuelve un handler para responder siempre con el formato estándar. */
export function ruta<P = Record<string, string>>(
  fn: (req: Request, params: P) => Promise<Response>,
) {
  return async (req: Request, ctx: Contexto<P>) => {
    try {
      return await fn(req, (await ctx?.params) ?? ({} as P));
    } catch (err) {
      return respuestaError(err);
    }
  };
}

export async function leerJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new ErrorApi(400, "JSON_INVALIDO", "El cuerpo de la petición no es JSON válido");
  }
}

export function parametros(req: Request) {
  return Object.fromEntries(new URL(req.url).searchParams);
}

export function idNumerico(valor: string) {
  const id = Number(valor);
  if (!Number.isInteger(id) || id <= 0) throw new ErrorApi(400, "ID_INVALIDO", "El identificador no es válido");
  return id;
}
