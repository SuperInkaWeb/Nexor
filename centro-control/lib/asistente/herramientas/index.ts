import "server-only";
import { tool } from "ai";
import { z } from "zod";
import type { Contexto } from "../responder";
import type { Respuesta } from "../tipos";
import { herramientasConsulta, paraModelo } from "./consultas";
import { prepararPropuesta } from "./ordenes";

/**
 * Todas las herramientas de la IA: 16 consultas de solo lectura (incluido «plan_optimizacion») y
 * «proponer_movimiento», que deja una orden lista para que la persona la confirme.
 * Cada resultado se guarda en `consultas` para mostrar la tabla real en pantalla.
 */
export function herramientas(ctx: Contexto, consultas: Respuesta[], puedeOrdenar: boolean) {
  return {
    ...herramientasConsulta(ctx, consultas),
    proponer_movimiento: tool({
      description:
        "Prepara una orden de TRASLADO (entre ubicaciones, a despacho o a caducados) o de SALIDA (despacho) de una estiba. " +
        "No mueve nada: valida stock, lote, temperatura, capacidad y permisos, y la persona la confirma con un botón. " +
        "Consulta antes dónde está el producto.",
      inputSchema: z.object({
        tipo: z.enum(["TRASLADO", "SALIDA"]),
        sku: z.string().describe("SKU del catálogo"),
        origen: z.string().describe("Ubicación actual, por ejemplo CG-R01-N1-P02"),
        destino: z.string().optional().describe("Ubicación de destino (solo TRASLADO)"),
        lote: z.string().optional().describe("Código de lote; obligatorio si en el origen hay varios"),
        estiba: z.string().optional(),
        cantidad: z.number().int().positive().optional().describe("Unidades; sin cantidad se mueve la estiba completa"),
        motivo: z.string().max(200).optional(),
      }),
      execute: async (entrada) => {
        const r = await prepararPropuesta(ctx, entrada, puedeOrdenar);
        if (!r.ok) return { error: r.error };
        consultas.push(r.respuesta);
        return { ...paraModelo(r.respuesta), lista_para_confirmar: true, advertencias: r.respuesta.propuesta?.advertencias };
      },
    }),
  };
}
