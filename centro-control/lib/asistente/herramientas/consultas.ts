import "server-only";
import { tool } from "ai";
import { z } from "zod";
import { ejecutar, type Contexto } from "../responder";
import { listarClientes } from "@/lib/repos/clientes";
import type { Intencion, Interpretacion } from "../interpretar";
import type { Celda, Respuesta } from "../tipos";

// Herramientas de consulta (solo lectura). Son las mismas consultas del
// asistente por reglas, siempre limitadas a la bodega de la sesión: las cifras
// salen de la base de datos, no de la IA.

/** Herramientas de solo lectura. Cada una guarda su resultado en `consultas`. */
export function herramientasConsulta(ctx: Contexto, consultas: Respuesta[]) {
  const skus = z.array(z.string()).describe("SKU del catálogo, por ejemplo [\"CG-ALA\"]");
  const zonas = z.array(z.string()).describe("Códigos de zona, por ejemplo [\"CG\"]");

  // Consultas que no tienen sentido sin un producto válido de esta empresa
  const necesitaProducto: Intencion[] = ["STOCK", "DESPACHO"];

  const consultar = (intencion: Intencion, datos: Partial<Interpretacion> = {}) => async () => {
    const productos = limpiarSkus(ctx, datos.productos);
    if (necesitaProducto.includes(intencion) && !productos.length) {
      return { error: `No hay productos con esos SKU (${(datos.productos ?? []).join(", ") || "ninguno"}) en el catálogo de esta empresa.` };
    }
    const i: Interpretacion = {
      intencion,
      productos,
      zonas: limpiarZonas(ctx, datos.zonas),
      ubicacion: datos.ubicacion,
      dispositivo: datos.dispositivo,
      dias: datos.dias,
      cantidad: datos.cantidad,
      hoy: datos.hoy,
      manana: datos.manana,
      fecha: datos.fecha,
      lote: datos.lote,
    };
    const r = await ejecutar(ctx, i);
    consultas.push(r);
    return paraModelo(r);
  };

  return {
    ubicacion_producto: tool({
      description: "Dónde está un producto o un lote: estibas, ubicaciones, cantidades, vencimiento y turno de despacho.",
      inputSchema: z.object({ skus: skus.optional(), lote: z.string().optional().describe("Código de lote") }),
      execute: ({ skus: s, lote }) => consultar("UBICACION", { productos: s, lote: lote?.toUpperCase() })(),
    }),
    por_vencer: tool({
      description:
        "Lotes próximos a vencer. Sin «dias» usa el plazo de alerta de cada producto; con SKU y sin días lista todos los lotes del producto.",
      inputSchema: z.object({
        skus: skus.optional(),
        zonas: zonas.optional(),
        dias: z.number().int().min(0).max(730).optional().describe("Vencen en los próximos N días"),
      }),
      execute: ({ skus: s, zonas: zs, dias }) => consultar("POR_VENCER", { productos: s, zonas: zs, dias })(),
    }),
    fefo: tool({
      description: "Estibas en FEFO, que deben despacharse primero porque vencen pronto.",
      inputSchema: z.object({ skus: skus.optional() }),
      execute: ({ skus: s }) => consultar("FEFO", { productos: s })(),
    }),
    caducados: tool({
      description: "Estibas caducadas: las que faltan por trasladar al puesto de caducados y las que ya están ahí.",
      inputSchema: z.object({ skus: skus.optional() }),
      execute: ({ skus: s }) => consultar("CADUCADOS", { productos: s })(),
    }),
    espacios: tool({
      description:
        "Espacio libre por zona: posiciones con espacio, vacías, estibas que caben y primeras posiciones libres. Con un SKU, solo zonas compatibles con su temperatura (para saber dónde guardarlo).",
      inputSchema: z.object({ zonas: zonas.optional(), sku: z.string().optional() }),
      execute: ({ zonas: zs, sku }) => consultar("ESPACIOS", { zonas: zs, productos: sku ? [sku] : [] })(),
    }),
    stock: tool({
      description: "Cantidad disponible de uno o más productos, peso, estibas, mínimo, FEFO y caducado.",
      inputSchema: z.object({ skus }),
      execute: ({ skus: s }) => consultar("STOCK", { productos: s })(),
    }),
    stock_bajo: tool({
      description: "Productos agotados o por debajo del mínimo (qué hay que reponer).",
      inputSchema: z.object({}),
      execute: consultar("STOCK_BAJO"),
    }),
    alertas: tool({
      description: "Alertas activas de la bodega por gravedad.",
      inputSchema: z.object({}),
      execute: consultar("ALERTAS"),
    }),
    movimientos: tool({
      description: "Historial reciente de entradas, salidas, traslados y ajustes; filtrable por robot, producto, ubicación o solo hoy.",
      inputSchema: z.object({
        dispositivo: z.string().optional().describe("Robot o equipo, por ejemplo AMR-01 o AGV-CG-01"),
        sku: z.string().optional(),
        ubicacion: z.string().optional(),
        solo_hoy: z.boolean().optional(),
      }),
      execute: ({ dispositivo, sku, ubicacion, solo_hoy }) =>
        consultar("MOVIMIENTOS", {
          dispositivo: dispositivo?.toUpperCase(),
          productos: sku ? [sku] : [],
          ubicacion: ubicacion?.toUpperCase(),
          hoy: solo_hoy,
        })(),
    }),
    camiones_programados: tool({
      description:
        "Camiones de recepción programados para llegar a la bodega (hora, placa, proveedor, productos que traen, estibas por zona y estado). " +
        "Sin fecha muestra los de hoy y los próximos 7 días.",
      inputSchema: z.object({
        cuando: z.enum(["hoy", "manana", "proximos"]).optional().describe("hoy, mañana o los próximos 7 días"),
        fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe("Un día puntual AAAA-MM-DD"),
      }),
      execute: ({ cuando, fecha }) => consultar("CAMIONES", { hoy: cuando === "hoy", manana: cuando === "manana", fecha })(),
    }),
    plan_despacho: tool({
      description: "Qué estibas tomar para despachar un producto (FEFO y luego FIFO). Sin cantidad devuelve el orden completo.",
      inputSchema: z.object({ sku: z.string(), cantidad: z.number().int().positive().optional() }),
      execute: ({ sku, cantidad }) => consultar("DESPACHO", { productos: [sku], cantidad })(),
    }),
    contenido_ubicacion: tool({
      description: "Qué hay en una ubicación (por ejemplo CG-R01-N2-P03) y cuánto espacio le queda.",
      inputSchema: z.object({ codigo: z.string() }),
      execute: async ({ codigo }) => {
        const real = ctx.ubicaciones.find((u) => u.toUpperCase() === codigo.trim().toUpperCase());
        if (!real) return { error: `La ubicación ${codigo} no existe en esta bodega.` };
        return consultar("CONTENIDO_UBICACION", { ubicacion: real })();
      },
    }),
    contenido_zona: tool({
      description: "Qué productos hay en una o más zonas y su ocupación.",
      inputSchema: z.object({ zonas }),
      execute: ({ zonas: zs }) => consultar("CONTENIDO_ZONA", { zonas: zs })(),
    }),
    clientes: tool({
      description: "Clientes de la bodega (dueños de la mercancía) con productos, unidades, estibas, estibas en FEFO y caducadas de cada uno.",
      inputSchema: z.object({}),
      execute: async () => {
        const filas = await listarClientes(ctx.empresa.id);
        const r: Respuesta = {
          intencion: "CLIENTES",
          texto: filas.length ? `La bodega tiene ${filas.length} clientes.` : "La bodega aún no tiene clientes registrados.",
          tabla: filas.length
            ? {
                columnas: ["Cliente", "Productos", "Unidades", "Estibas", "FEFO", "Caducadas"],
                filas: filas.map((c) => [{ texto: c.nombre, href: `/inventario?cliente=${c.id}` }, c.productos, c.unidades, c.estibas, c.estibas_fefo, c.estibas_caducadas]),
                numericas: [1, 2, 3, 4, 5],
              }
            : undefined,
          enlace: { texto: "Ver clientes", href: "/clientes" },
          sugerencias: ["¿Qué productos están próximos a vencer?", "¿Cómo está la bodega?"],
        };
        consultas.push(r);
        return paraModelo(r);
      },
    }),
    inventario: tool({
      description:
        "Qué hay en la bodega: cada producto con existencias (cantidad, estibas, temperatura, próximo vencimiento y estado). " +
        "Si la bodega está vacía, lo dice y explica cómo empezar. Úsala para «¿qué hay en la bodega?» o «¿qué productos tengo?».",
      inputSchema: z.object({}),
      execute: () => consultar("INVENTARIO")(),
    }),
    plan_optimizacion: tool({
      description:
        "Plan para optimizar la bodega por espacio y por tipo de producto: lista ordenada de traslados (caducados a CAD, FEFO al nivel 1, " +
        "estibas pesadas al nivel 1, juntar lotes repartidos), ocupación por zona, qué reponer y qué está en sobrestock. " +
        "Úsala cuando pidan optimizar, reorganizar, acomodar u ordenar la bodega, o un plan de ubicación.",
      inputSchema: z.object({ zonas: zonas.optional().describe("Solo los traslados que salen de estas zonas") }),
      execute: ({ zonas: zs }) => consultar("OPTIMIZAR", { zonas: zs })(),
    }),
    resumen_bodega: tool({
      description: "Resumen general: unidades, ocupación de racks, FEFO, caducados pendientes, alertas y movimientos de hoy.",
      inputSchema: z.object({}),
      execute: consultar("RESUMEN"),
    }),
  };
}

function limpiarSkus(ctx: Contexto, lista?: string[]) {
  const validos = new Set(ctx.productos.map((p) => p.sku));
  return (lista ?? []).map((s) => s.trim().toUpperCase()).filter((s) => validos.has(s));
}

function limpiarZonas(ctx: Contexto, lista?: string[]) {
  const validas = new Set(ctx.zonas.map((z) => z.codigo));
  return (lista ?? []).map((s) => s.trim().toUpperCase()).filter((s) => validas.has(s));
}

/** Versión compacta del resultado para el modelo (menos tokens, sin estilos). */
export function paraModelo(r: Respuesta) {
  const celda = (c: Celda) => (typeof c === "object" ? c.texto : String(c));
  return {
    resumen: r.texto,
    tabla: r.tabla
      ? {
          columnas: r.tabla.columnas,
          filas: r.tabla.filas.map((f) => f.map(celda)),
          filas_no_mostradas: r.tabla.mas ?? 0,
        }
      : undefined,
  };
}
