import { NextResponse } from "next/server";
import { unaFila } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Comprobación pública de estado (monitoreo, equipos al arrancar). */
export async function GET() {
  const inicio = Date.now();
  try {
    await unaFila("SELECT 1");
    return NextResponse.json({ estado: "ok", base_de_datos: "ok", latencia_ms: Date.now() - inicio });
  } catch {
    return NextResponse.json({ estado: "degradado", base_de_datos: "sin conexión" }, { status: 503 });
  }
}
