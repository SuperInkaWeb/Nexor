import "server-only";
import { consulta, unaFila } from "@/lib/db";
import { fecha, fechaHora, n, n1, kg, ETIQUETA } from "@/lib/formato";
import { resumen, ocupacionZonas, sugerenciaDespacho, umbralesVencimiento } from "@/lib/repos/inventario";
import { listar as listarAlertas } from "@/lib/repos/alertas";
import { listar as listarMovimientos } from "@/lib/repos/movimientos";
import { listarCamiones } from "@/lib/repos/camiones";
import { NOMBRE_FASE, type FaseCamion } from "@/lib/recepcion";
import type { Existencia, StockProducto } from "@/lib/tipos";
import { interpretar, type Catalogo, type Interpretacion } from "./interpretar";
import { planOptimizacion } from "./optimizacion";
import { datosSector } from "@/lib/sectores";
import type { Celda, Respuesta, Tono } from "./tipos";

// El asistente responde con datos reales de la empresa activa. Cada intención
// tiene su consulta; todas filtran por empresa_id.

const MAX_FILAS = 12;
const ZONAS_ALMACEN = ["CONGELADO", "REFRIGERADO", "SECO"];

export type Empresa = { id: number; nombre: string; sector?: string | null };
export type Contexto = Catalogo & { empresa: Empresa; nombres: Map<string, string> };

export async function catalogo(empresa: number): Promise<Catalogo> {
  const [productos, zonas, ubicaciones] = await Promise.all([
    consulta<{ sku: string; nombre: string; clase_temperatura: string; cliente: string | null }>(
      `SELECT p.sku, p.nombre, p.clase_temperatura, c.nombre AS cliente
       FROM productos p LEFT JOIN clientes c ON c.id = p.cliente_id
       WHERE p.empresa_id = $1 AND p.activo ORDER BY p.sku`, [empresa]),
    consulta<{ codigo: string; nombre: string; tipo: string }>(
      `SELECT codigo, nombre, tipo::text AS tipo FROM zonas WHERE empresa_id = $1 ORDER BY orden, codigo`, [empresa]),
    consulta<{ codigo: string }>(`SELECT codigo FROM ubicaciones WHERE empresa_id = $1`, [empresa]),
  ]);
  return { productos, zonas, ubicaciones: ubicaciones.map((u) => u.codigo) };
}

export async function contexto(empresa: Empresa): Promise<Contexto> {
  const [cat, sector] = await Promise.all([
    catalogo(empresa.id),
    empresa.sector !== undefined ? Promise.resolve(empresa.sector) : sectorDe(empresa.id),
  ]);
  return { ...cat, empresa: { ...empresa, sector }, nombres: new Map(cat.productos.map((p) => [p.sku, p.nombre])) };
}

async function sectorDe(empresa: number) {
  return (await unaFila<{ sector: string | null }>(`SELECT sector FROM empresas WHERE id = $1`, [empresa]))?.sector ?? null;
}

/** Producto y zona para los ejemplos: primero los de la bodega, si no, los típicos de su sector. */
function ejemplos(ctx: Contexto) {
  const s = datosSector(ctx.empresa.sector);
  const zona = ctx.zonas.find((z) => z.nombre.toLowerCase().includes(s.zona.slice(0, 6)));
  return {
    producto: ctx.productos[0] ? minuscula(ctx.productos[0].nombre) : s.producto,
    zona: zona ? minuscula(zona.nombre) : s.zona,
    sector: s,
  };
}

/** Asistente por reglas: entiende la pregunta con el intérprete y responde. */
export async function responder(pregunta: string, empresa: Empresa): Promise<Respuesta> {
  const ctx = await contexto(empresa);
  return ejecutar(ctx, interpretar(pregunta, ctx));
}

/**
 * Ejecuta una consulta del asistente. La usan las reglas y también la IA
 * (cada herramienta de la IA arma una Interpretacion y llama aquí).
 */
export async function ejecutar(ctx: Contexto, i: Interpretacion): Promise<Respuesta> {
  switch (i.intencion) {
    case "AYUDA": return ayuda(ctx);
    case "UBICACION":
    case "FICHA_PRODUCTO": return ubicacionProducto(ctx, i);
    case "POR_VENCER": return porVencer(ctx, i);
    case "FEFO": return fefo(ctx, i);
    case "CADUCADOS": return caducados(ctx, i);
    case "ESPACIOS": return espacios(ctx, i);
    case "STOCK": return stock(ctx, i);
    case "STOCK_BAJO": return stockBajo(ctx);
    case "ALERTAS": return alertas(ctx);
    case "MOVIMIENTOS": return movimientos(ctx, i);
    case "CAMIONES": return camionesProgramados(ctx, i);
    case "DESPACHO": return despacho(ctx, i);
    case "CONTENIDO_UBICACION": return contenidoUbicacion(ctx, i.ubicacion!);
    case "CONTENIDO_ZONA": return contenidoZona(ctx, i);
    case "RESUMEN": return resumenBodega(ctx);
    case "INVENTARIO": return inventarioGeneral(ctx);
    case "OPTIMIZAR": return planOptimizacion(ctx, i.zonas);
    case "PRODUCTO_DESCONOCIDO": return productoDesconocido(ctx);
    default: return noEntendido(ctx);
  }
}

/** Primer mensaje del asistente, con preguntas armadas con los datos de la empresa. */
export async function bienvenida(empresa: Empresa, nombrePersona: string): Promise<Respuesta> {
  const sector = datosSector(empresa.sector !== undefined ? empresa.sector : await sectorDe(empresa.id));
  const [conStock, zona, pendientes] = await Promise.all([
    unaFila<{ producto: string }>(
      `SELECT producto FROM v_stock_producto WHERE empresa_id = $1 AND cantidad > 0 ORDER BY cantidad DESC LIMIT 1`, [empresa.id]),
    unaFila<{ nombre: string }>(
      `SELECT nombre FROM zonas WHERE empresa_id = $1 AND tipo::text = ANY($2) ORDER BY orden LIMIT 1`, [empresa.id, ZONAS_ALMACEN]),
    unaFila<{ n: number }>(
      `SELECT count(*)::int AS n FROM v_existencias WHERE empresa_id = $1 AND estado_lote = 'CADUCADO' AND NOT en_caducados`, [empresa.id]),
  ]);
  const sugerencias = [
    "¿Qué productos están próximos a vencer?",
    conStock ? `¿Dónde hay ${minuscula(conStock.producto)}?` : "¿Qué hay en la bodega?",
    zona ? `¿Hay espacios libres en ${minuscula(zona.nombre)}?` : "¿Hay espacios libres?",
    "¿Qué hay que despachar primero?",
  ];
  if (pendientes?.n) sugerencias.unshift("¿Qué caducados faltan por trasladar?");
  else sugerencias.push("¿Qué productos hay que reponer?");
  return {
    intencion: "BIENVENIDA",
    texto:
      `Hola, ${nombrePersona}. Soy el asistente de la bodega de **${empresa.nombre}**` +
      (sector.nombre ? ` (${sector.nombre.toLowerCase()}). ` : ". ") +
      "Pregúntame con tus palabras: dónde está un producto, qué está por vencer, cuánto espacio queda, qué despachar o qué movió un robot.",
    sugerencias: sugerencias.slice(0, 5),
  };
}

// ---------------------------------------------------------------------------
// Respuestas por intención
// ---------------------------------------------------------------------------

function ayuda(ctx: Contexto): Respuesta {
  const e = ejemplos(ctx);
  const p = e.producto;
  return {
    intencion: "AYUDA",
    texto: [
      "Puedo responder con los datos de la bodega en este momento:",
      `• **Inventario**: «¿Qué hay en la bodega?», «¿Dónde hay ${p}?», «¿Qué hay en CG-R01-N1-P01?»`,
      "• **Vencimientos**: «¿Qué vence en los próximos 15 días?», «¿Qué hay que despachar primero?», «¿Qué caducados hay?»",
      `• **Espacio**: «¿Hay espacios libres en ${e.zona}?», «¿Dónde guardo una estiba de ${p}?»`,
      "• **Stock**: «¿Cuánto hay de …?», «¿Qué hay que reponer?», «¿Cómo está la bodega?»",
      "• **Despacho**: «Despachar 40 de …» te dice qué estibas tomar.",
      "• **Robots e historial**: «¿Qué hizo el AMR-01 hoy?», «Últimos movimientos»",
    ].join("\n"),
    sugerencias: ["¿Qué hay en la bodega?", "¿Qué productos están próximos a vencer?", "¿Hay espacios libres?"],
  };
}

function noEntendido(ctx: Contexto): Respuesta {
  const e = ejemplos(ctx);
  const conProducto = ctx.productos.length > 0 || e.sector.conocido;
  return {
    intencion: "NO_ENTENDIDO",
    texto:
      "No entendí la pregunta. Prueba con el nombre o el código de un producto, una zona o una ubicación, " +
      `por ejemplo ${conProducto ? `«¿dónde hay ${e.producto}?», ` : "«¿qué hay en la bodega?», "}«espacios en ${e.zona}» o «¿qué vence esta semana?».`,
    sugerencias: [
      ctx.productos[0] ? `¿Dónde hay ${e.producto}?` : "¿Qué hay en la bodega?",
      "¿Qué productos están próximos a vencer?",
      "¿Hay espacios libres?",
      "¿Qué puedes hacer?",
    ],
  };
}

function productoDesconocido(ctx: Contexto): Respuesta {
  const ejemplos = ctx.productos.slice(0, 3);
  return {
    intencion: "PRODUCTO_DESCONOCIDO",
    texto:
      `No encontré ese producto en el catálogo de **${ctx.empresa.nombre}**. ` +
      "Escribe parte del nombre o el código" + (ejemplos[0] ? ` (por ejemplo ${ejemplos[0].sku}).` : "."),
    enlace: { texto: "Ver catálogo de productos", href: "/productos" },
    sugerencias: ejemplos.map((p) => `¿Dónde hay ${minuscula(p.nombre)}?`),
  };
}

async function ubicacionProducto(ctx: Contexto, i: Interpretacion): Promise<Respuesta> {
  const filas = await consulta<Existencia>(
    `SELECT * FROM v_existencias
     WHERE empresa_id = $1 AND (sku = ANY($2) OR lote = $3)
     ORDER BY sku, en_caducados, orden_despacho NULLS LAST, fecha_vencimiento, ubicacion`,
    [ctx.empresa.id, i.productos, i.lote ?? null],
  );
  const pedidos = i.productos.length ? i.productos : [...new Set(filas.map((f) => f.sku))];
  const nombre = (sku: string) => `**${ctx.nombres.get(sku) ?? sku}** (${sku})`;

  if (!filas.length) {
    const quien = i.lote ? `el lote **${i.lote}**` : pedidos.map(nombre).join(" ni ");
    return {
      intencion: i.intencion,
      texto: `No hay estibas de ${quien} en la bodega ahora mismo.`,
      enlace: i.productos[0] ? { texto: "Ver en inventario", href: `/inventario?q=${i.productos[0]}` } : undefined,
      sugerencias: i.productos[0]
        ? [`¿Dónde guardo ${minuscula(ctx.nombres.get(i.productos[0])!)}?`, "¿Qué productos hay que reponer?"]
        : ["¿Qué hay en la bodega?"],
    };
  }

  const lineas = pedidos.map((sku) => {
    const delSku = filas.filter((f) => f.sku === sku);
    if (!delSku.length) return `${nombre(sku)}: no hay estibas en bodega.`;
    const disponibles = delSku.filter((f) => f.estado_lote !== "CADUCADO");
    const total = disponibles.reduce((s, f) => s + f.cantidad, 0);
    const zonas = [...new Set(delSku.map((f) => f.zona))].join(", ");
    const primera = disponibles.find((f) => f.orden_despacho === 1);
    const caducadas = delSku.length - disponibles.length;
    let l = `${nombre(sku)}: **${n(total)} ${unidad(delSku[0].unidad)}** disponibles en ${plural(disponibles.length, "estiba", "estibas")} (${zonas}).`;
    if (primera) l += ` La primera para despachar está en **${primera.ubicacion}** (lote ${primera.lote}, ${textoVence(primera.dias_para_vencer)}).`;
    if (caducadas) l += ` Además hay ${plural(caducadas, "estiba caducada", "estibas caducadas")}.`;
    return l;
  });

  const varios = pedidos.length > 1;
  return {
    intencion: i.intencion,
    texto: lineas.join("\n"),
    tabla: tabla(
      ["Ubicación", ...(varios ? ["Producto"] : []), "Lote", "Cantidad", "Vence", "Estado", "Turno"],
      filas.map((f) => [
        { texto: f.ubicacion, href: `/ubicaciones?zona=${f.zona_codigo}` },
        ...(varios ? [f.sku] : []),
        f.lote,
        n(f.cantidad),
        textoVence(f.dias_para_vencer),
        estadoLote(f.estado_lote, f.en_caducados),
        f.orden_despacho ? `${f.orden_despacho}.º` : "—",
      ]),
      varios ? [3] : [2],
    ),
    enlace: { texto: "Ver en inventario", href: `/inventario?vista=detalle&q=${pedidos[0]}` },
    sugerencias: [
      `¿Cuándo vence ${minuscula(ctx.nombres.get(pedidos[0]) ?? pedidos[0])}?`,
      `Despachar 20 de ${pedidos[0]}`,
      `¿Dónde guardo ${minuscula(ctx.nombres.get(pedidos[0]) ?? pedidos[0])}?`,
    ],
  };
}

async function porVencer(ctx: Contexto, i: Interpretacion): Promise<Respuesta> {
  // Con un producto y sin plazo: todos sus lotes. Si no: plazo pedido o el de alerta de cada producto.
  const sinPlazo = i.productos.length > 0 && i.dias == null;
  const filas = await consulta<{
    sku: string; producto: string; lote: string; fecha_vencimiento: string; dias_para_vencer: number;
    estado_lote: string; cantidad: number; ubicaciones: string[]; unidad: string;
  }>(
    `SELECT sku, producto, lote, fecha_vencimiento, dias_para_vencer, estado_lote, unidad,
            sum(cantidad)::int AS cantidad, array_agg(DISTINCT ubicacion ORDER BY ubicacion) AS ubicaciones
     FROM v_existencias
     WHERE empresa_id = $1 AND estado_lote <> 'CADUCADO'
       AND ($2::text[] IS NULL OR sku = ANY($2))
       AND ($3::text[] IS NULL OR zona_codigo = ANY($3))
       AND ($4::boolean OR dias_para_vencer <= coalesce($5::int, dias_alerta))
     GROUP BY sku, producto, lote, fecha_vencimiento, dias_para_vencer, estado_lote, unidad
     ORDER BY dias_para_vencer, sku, lote`,
    [ctx.empresa.id, i.productos.length ? i.productos : null, i.zonas.length ? i.zonas : null, sinPlazo, i.dias ?? null],
  );

  const plazo = i.dias != null ? (i.dias === 0 ? "hoy" : `en los próximos ${plural(i.dias, "día", "días")}`) : "dentro del plazo de alerta de cada producto";
  const donde = i.zonas.length ? ` en ${nombresZonas(ctx, i.zonas)}` : "";
  if (!filas.length) {
    return {
      intencion: "POR_VENCER",
      texto: sinPlazo
        ? `No hay lotes disponibles de ${i.productos.map((s) => `**${ctx.nombres.get(s) ?? s}**`).join(" ni ")} en la bodega.`
        : `Ningún lote vence ${plazo}${donde}. 👍`,
      sugerencias: ["¿Qué vence en los próximos 90 días?", "¿Qué caducados hay?", "¿Cómo está la bodega?"],
    };
  }

  const fefoN = filas.filter((f) => f.estado_lote === "FEFO").length;
  const primero = filas[0];
  const encabezado = sinPlazo
    ? `${i.productos.map((s) => `**${ctx.nombres.get(s) ?? s}**`).join(" y ")} tiene ${plural(filas.length, "lote", "lotes")} en bodega.`
    : `**${plural(filas.length, "lote vence", "lotes vencen")}** ${plazo}${donde}.`;
  const texto = [
    encabezado,
    `El más próximo es **${primero.producto}**, lote ${primero.lote}: ${textoVence(primero.dias_para_vencer)} (${fecha(primero.fecha_vencimiento)}), ${n(primero.cantidad)} ${unidad(primero.unidad)}.`,
    fefoN ? `${plural(fefoN, "lote está", "lotes están")} en **FEFO**: se despachan primero.` : "",
  ].filter(Boolean).join("\n");

  return {
    intencion: "POR_VENCER",
    texto,
    tabla: tabla(
      ["Producto", "Lote", "Vence", "Días", "Estado", "Cantidad", "Ubicación"],
      filas.map((f) => [
        { texto: f.sku, href: `/inventario?vista=detalle&q=${f.sku}` },
        f.lote,
        fecha(f.fecha_vencimiento),
        f.dias_para_vencer,
        estadoLote(f.estado_lote),
        n(f.cantidad),
        resumirLista(f.ubicaciones),
      ]),
      [3, 5],
    ),
    enlace: { texto: "Ver alertas de vencimiento", href: "/alertas" },
    sugerencias: [
      "¿Qué hay que despachar primero?",
      i.dias == null ? "¿Qué vence en los próximos 15 días?" : "¿Qué vence este mes?",
      "¿Qué caducados hay?",
    ],
  };
}

async function fefo(ctx: Contexto, i: Interpretacion): Promise<Respuesta> {
  const filas = await consulta<Existencia>(
    `SELECT * FROM v_existencias
     WHERE empresa_id = $1 AND estado_lote = 'FEFO' AND NOT en_caducados
       AND ($2::text[] IS NULL OR sku = ANY($2))
     ORDER BY fecha_vencimiento, sku, ubicacion`,
    [ctx.empresa.id, i.productos.length ? i.productos : null],
  );
  if (!filas.length) {
    return {
      intencion: "FEFO",
      texto: "No hay estibas en FEFO: ningún lote está cerca de vencer. Se despacha por orden de llegada (FIFO).",
      sugerencias: ["¿Qué productos están próximos a vencer?", "¿Cómo está la bodega?"],
    };
  }
  const total = filas.reduce((s, f) => s + f.cantidad, 0);
  return {
    intencion: "FEFO",
    texto:
      `Hay **${plural(filas.length, "estiba", "estibas")} en FEFO** (${n(total)} unidades). ` +
      `Despáchalas primero, empezando por **${filas[0].ubicacion}** (${filas[0].producto}, ${textoVence(filas[0].dias_para_vencer)}).`,
    tabla: tabla(
      ["Ubicación", "Producto", "Lote", "Vence", "Cantidad"],
      filas.map((f) => [
        { texto: f.ubicacion, href: `/ubicaciones?zona=${f.zona_codigo}` },
        f.sku, f.lote, textoVence(f.dias_para_vencer), n(f.cantidad),
      ]),
      [4],
    ),
    enlace: { texto: "Ver estibas FEFO", href: "/inventario?vista=detalle&estado=FEFO" },
    sugerencias: [`Despachar 20 de ${filas[0].sku}`, "¿Qué productos están próximos a vencer?"],
  };
}

async function caducados(ctx: Contexto, i: Interpretacion): Promise<Respuesta> {
  const filas = await consulta<Existencia>(
    `SELECT * FROM v_existencias
     WHERE empresa_id = $1 AND estado_lote = 'CADUCADO' AND ($2::text[] IS NULL OR sku = ANY($2))
     ORDER BY en_caducados, fecha_vencimiento, ubicacion`,
    [ctx.empresa.id, i.productos.length ? i.productos : null],
  );
  if (!filas.length) {
    return {
      intencion: "CADUCADOS",
      texto: "No hay estibas caducadas en la bodega. 👍",
      sugerencias: ["¿Qué productos están próximos a vencer?", "¿Qué hay que despachar primero?"],
    };
  }
  const pendientes = filas.filter((f) => !f.en_caducados);
  const enPuesto = filas.length - pendientes.length;
  const texto = pendientes.length
    ? `**${plural(pendientes.length, "estiba caducada sigue", "estibas caducadas siguen")} fuera del puesto de caducados** y deben trasladarse.` +
      (enPuesto ? ` Otras ${plural(enPuesto, "estiba ya está", "estibas ya están")} en el puesto, pendientes de disposición final.` : "")
    : `Las ${plural(enPuesto, "estiba caducada está", "estibas caducadas están")} en el puesto de caducados, pendientes de disposición final.`;
  return {
    intencion: "CADUCADOS",
    texto,
    tabla: tabla(
      ["Está en", "Producto", "Lote", "Vencimiento", "Cantidad", "Situación"],
      filas.map((f) => [
        { texto: f.ubicacion, href: `/ubicaciones?zona=${f.zona_codigo}` },
        f.sku, f.lote, textoVence(f.dias_para_vencer), n(f.cantidad),
        f.en_caducados ? { texto: "En el puesto", tono: "info" } : { texto: "Trasladar", tono: "critico" },
      ]),
      [4],
    ),
    enlace: { texto: pendientes.length ? "Ir a Caducados para trasladarlas" : "Ver Caducados", href: "/caducados" },
    sugerencias: ["¿Cuánto espacio hay en el puesto de caducados?", "¿Qué productos están próximos a vencer?"],
  };
}

async function espacios(ctx: Contexto, i: Interpretacion): Promise<Respuesta> {
  // Para un producto: solo zonas de almacenamiento compatibles con su temperatura
  const producto = i.productos.length ? ctx.productos.find((p) => p.sku === i.productos[0]) : undefined;
  let zonas = i.zonas;
  if (producto) {
    const compatibles = await consulta<{ codigo: string }>(
      `SELECT codigo FROM zonas WHERE empresa_id = $1 AND tipo::text = ANY($2)
       AND zona_compatible($3::clase_temperatura, tipo) ORDER BY orden`,
      [ctx.empresa.id, ZONAS_ALMACEN, producto.clase_temperatura],
    );
    zonas = compatibles.map((z) => z.codigo);
  }

  const filas = await consulta<{
    codigo: string; nombre: string; tipo: string; posiciones: number; con_espacio: number;
    vacias: number; capacidad: number; ocupadas: number; libres: string[];
  }>(
    `WITH pos AS (
       SELECT u.codigo AS ubicacion, z.codigo, z.nombre, z.tipo::text AS tipo, z.orden,
              u.capacidad_estibas AS capacidad, count(DISTINCT e.estiba_codigo)::int AS estibas
       FROM ubicaciones u JOIN zonas z ON z.id = u.zona_id
       LEFT JOIN existencias e ON e.ubicacion_id = u.id
       WHERE u.empresa_id = $1 AND u.activo AND ($2::text[] IS NULL OR z.codigo = ANY($2))
       GROUP BY u.id, z.id)
     SELECT codigo, nombre, tipo, count(*)::int AS posiciones,
            count(*) FILTER (WHERE estibas < capacidad)::int AS con_espacio,
            count(*) FILTER (WHERE estibas = 0)::int AS vacias,
            sum(capacidad)::int AS capacidad, sum(least(estibas, capacidad))::int AS ocupadas,
            (array_agg(ubicacion ORDER BY estibas, ubicacion) FILTER (WHERE estibas < capacidad))[1:6] AS libres
     FROM pos GROUP BY codigo, nombre, tipo, orden ORDER BY orden, codigo`,
    [ctx.empresa.id, zonas.length ? zonas : null],
  );

  if (!filas.length) {
    return { intencion: "ESPACIOS", texto: "No encontré posiciones activas en esa zona.", sugerencias: ["¿Hay espacios libres?"] };
  }
  const libresEstibas = filas.reduce((s, f) => s + (f.capacidad - f.ocupadas), 0);
  const conEspacio = filas.reduce((s, f) => s + f.con_espacio, 0);

  let texto: string;
  if (producto) {
    const sugerida = filas.find((f) => f.libres?.length)?.libres?.[0];
    texto = sugerida
      ? `Para **${producto.nombre}** (${minuscula(ETIQUETA.clase[producto.clase_temperatura] ?? producto.clase_temperatura)}) ` +
        `hay ${plural(conEspacio, "posición con espacio", "posiciones con espacio")} en ${filas.map((f) => f.nombre).join(" y ")}. ` +
        `Te sugiero **${sugerida}**.`
      : `No queda espacio para **${producto.nombre}** en ${filas.map((f) => f.nombre).join(" ni ")}. Hay que liberar posiciones o despachar.`;
  } else {
    texto = conEspacio
      ? `Hay **${plural(conEspacio, "posición con espacio", "posiciones con espacio")}** ` +
        `(caben ${plural(libresEstibas, "estiba más", "estibas más")})` +
        (i.zonas.length ? ` en ${nombresZonas(ctx, i.zonas)}.` : " en la bodega.")
      : `No hay espacio libre${i.zonas.length ? ` en ${nombresZonas(ctx, i.zonas)}` : ""}.`;
    const llenas = filas.filter((f) => f.con_espacio === 0 && f.posiciones > 0);
    if (llenas.length && filas.length > 1) texto += `\nSin espacio: ${llenas.map((f) => f.nombre).join(", ")}.`;
  }

  return {
    intencion: "ESPACIOS",
    texto,
    tabla: tabla(
      ["Zona", "Con espacio", "Vacías", "Estibas libres", "Ocupación", "Primeras libres"],
      filas.map((f) => [
        { texto: f.nombre, href: `/ubicaciones?zona=${f.codigo}` },
        `${f.con_espacio} de ${f.posiciones}`,
        f.vacias,
        f.capacidad - f.ocupadas,
        { texto: `${n1(f.capacidad ? (100 * f.ocupadas) / f.capacidad : 0)} %`, tono: tonoOcupacion(f.capacidad ? f.ocupadas / f.capacidad : 0) },
        resumirLista(f.libres ?? [], 3),
      ]),
      [2, 3, 4],
    ),
    enlace: { texto: "Abrir mapa de bodega", href: `/ubicaciones${filas.length === 1 ? `?zona=${filas[0].codigo}` : ""}` },
    sugerencias: producto
      ? [`¿Dónde hay ${minuscula(producto.nombre)}?`, "¿Hay espacios libres?"]
      : ["¿Qué hay en congelados?", "¿Cómo está la bodega?", "¿Qué hay que despachar primero?"],
  };
}

async function stock(ctx: Contexto, i: Interpretacion): Promise<Respuesta> {
  const filas = await consulta<StockProducto>(
    `SELECT * FROM v_stock_producto WHERE empresa_id = $1 AND sku = ANY($2) ORDER BY sku`,
    [ctx.empresa.id, i.productos],
  );
  const lineas = filas.map((s) => {
    let l = `**${s.producto}** (${s.sku}): **${n(s.cantidad)} ${unidad(s.unidad)}** disponibles (${kg(s.peso_kg)}) en ${plural(s.estibas, "estiba", "estibas")}`;
    l += s.estado === "OK" ? "." : ` · ${ETIQUETA.estado[s.estado] ?? s.estado}.`;
    if (s.stock_minimo) l += ` Mínimo ${n(s.stock_minimo)}.`;
    if (s.cantidad_fefo) l += ` ${n(s.cantidad_fefo)} en FEFO.`;
    if (s.cantidad_caducada) l += ` ${n(s.cantidad_caducada)} caducadas.`;
    return l;
  });
  return {
    intencion: "STOCK",
    texto: lineas.join("\n") || "No encontré ese producto en el catálogo.",
    tabla: filas.length > 1
      ? tabla(["Producto", "Disponible", "FEFO", "Caducado", "Mínimo", "Estado"],
          filas.map((s) => [s.sku, n(s.cantidad), n(s.cantidad_fefo), n(s.cantidad_caducada), n(s.stock_minimo), estadoStock(s.estado)]),
          [1, 2, 3, 4])
      : undefined,
    enlace: { texto: "Ver en inventario", href: `/inventario?q=${i.productos[0]}` },
    sugerencias: filas[0] ? [`¿Dónde hay ${minuscula(filas[0].producto)}?`, "¿Qué productos hay que reponer?"] : ["¿Qué productos hay que reponer?"],
  };
}

async function stockBajo(ctx: Contexto): Promise<Respuesta> {
  const filas = await consulta<StockProducto>(
    `SELECT * FROM v_stock_producto WHERE empresa_id = $1 AND estado IN ('AGOTADO', 'BAJO')
     ORDER BY estado, (stock_minimo - cantidad) DESC, sku`,
    [ctx.empresa.id],
  );
  if (!filas.length) {
    return {
      intencion: "STOCK_BAJO",
      texto: "Todos los productos están por encima de su mínimo. No hay que reponer nada. 👍",
      sugerencias: ["¿Cómo está la bodega?", "¿Qué productos están próximos a vencer?"],
    };
  }
  const agotados = filas.filter((f) => f.estado === "AGOTADO").length;
  return {
    intencion: "STOCK_BAJO",
    texto:
      `Hay que reponer **${plural(filas.length, "producto", "productos")}**` +
      (agotados ? `; ${plural(agotados, "está agotado", "están agotados")}.` : ".") +
      ` El más urgente es **${filas[0].producto}**: ${n(filas[0].cantidad)} de un mínimo de ${n(filas[0].stock_minimo)}.`,
    tabla: tabla(
      ["Producto", "Disponible", "Mínimo", "Faltan", "Estado"],
      filas.map((s) => [
        { texto: `${s.sku} · ${s.producto}`, href: `/inventario?q=${s.sku}` },
        n(s.cantidad), n(s.stock_minimo), n(Math.max(s.stock_minimo - s.cantidad, 0)), estadoStock(s.estado),
      ]),
      [1, 2, 3],
    ),
    enlace: { texto: "Ver inventario", href: "/inventario" },
    sugerencias: ["¿Qué productos están próximos a vencer?", "¿Cómo está la bodega?"],
  };
}

async function alertas(ctx: Contexto): Promise<Respuesta> {
  const filas = await listarAlertas(ctx.empresa.id);
  if (!filas.length) {
    return { intencion: "ALERTAS", texto: "No hay alertas activas. Todo en orden. 👍", sugerencias: ["¿Cómo está la bodega?"] };
  }
  const criticas = filas.filter((a) => a.severidad === "CRITICA").length;
  const adv = filas.filter((a) => a.severidad === "ADVERTENCIA").length;
  return {
    intencion: "ALERTAS",
    texto: `Hay **${plural(filas.length, "alerta activa", "alertas activas")}**: ${criticas} críticas, ${adv} advertencias y ${filas.length - criticas - adv} informativas.`,
    tabla: tabla(
      ["Gravedad", "Alerta", "Detalle"],
      filas.map((a) => [
        { texto: ETIQUETA.severidad[a.severidad] ?? a.severidad, tono: a.severidad === "CRITICA" ? "critico" : a.severidad === "ADVERTENCIA" ? "advertencia" : "info" },
        a.titulo, a.detalle,
      ]),
    ),
    enlace: { texto: "Ver todas las alertas", href: "/alertas" },
    sugerencias: ["¿Qué caducados hay?", "¿Qué productos hay que reponer?", "¿Qué hay que despachar primero?"],
  };
}

async function movimientos(ctx: Contexto, i: Interpretacion): Promise<Respuesta> {
  const hoy = i.hoy ? fechaBogota() : undefined;
  const { filas, meta } = await listarMovimientos({
    empresa: ctx.empresa.id, pagina: 1, por_pagina: 10,
    dispositivo: i.dispositivo, sku: i.productos.length === 1 ? i.productos[0] : undefined,
    ubicacion: i.ubicacion, desde: hoy, hasta: hoy,
  });
  const quien = i.dispositivo ? ` de **${i.dispositivo}**` : "";
  const que = i.productos.length === 1 ? ` con **${ctx.nombres.get(i.productos[0])}**` : "";
  const cuando = hoy ? " hoy" : "";
  if (!filas.length) {
    return {
      intencion: "MOVIMIENTOS",
      texto: `No hay movimientos${quien}${que}${cuando}.`,
      sugerencias: ["Últimos movimientos", "¿Cómo está la bodega?"],
    };
  }
  const params = new URLSearchParams();
  if (i.dispositivo) params.set("dispositivo", i.dispositivo);
  if (i.productos.length === 1) params.set("sku", i.productos[0]);
  if (hoy) { params.set("desde", hoy); params.set("hasta", hoy); }
  return {
    intencion: "MOVIMIENTOS",
    texto:
      `${meta.total > filas.length ? `Estos son los ${filas.length} más recientes de ${n(meta.total)} movimientos` : `Hay ${plural(meta.total, "movimiento", "movimientos")}`}` +
      `${quien}${que}${cuando}. El último: **${ETIQUETA.movimiento[filas[0].tipo] ?? filas[0].tipo}** de ${n(filas[0].cantidad)} ${filas[0].sku}, ${fechaHora(filas[0].creado)}.`,
    tabla: tabla(
      ["Cuándo", "Tipo", "Producto", "Recorrido", "Cantidad", "Quién"],
      filas.map((m) => [
        fechaHora(m.creado),
        ETIQUETA.movimiento[m.tipo] ?? m.tipo,
        m.sku,
        `${m.origen ?? "—"} → ${m.destino ?? "—"}`,
        n(m.cantidad),
        m.dispositivo ?? m.actor ?? ETIQUETA.actor[m.actor_tipo] ?? "",
      ]),
      [4],
    ),
    enlace: { texto: "Ver historial completo", href: `/movimientos${params.size ? `?${params}` : ""}` },
    sugerencias: ["¿Qué hizo el AMR-01 hoy?", "Movimientos de hoy", "¿Cómo está la bodega?"],
  };
}

async function despacho(ctx: Contexto, i: Interpretacion): Promise<Respuesta> {
  const sku = i.productos[0];
  const nombre = ctx.nombres.get(sku) ?? sku;
  if (!i.cantidad) {
    // Sin cantidad: el orden de despacho completo del producto
    const filas = await consulta<Existencia>(
      `SELECT * FROM v_existencias WHERE empresa_id = $1 AND sku = $2 AND orden_despacho IS NOT NULL
       AND zona_tipo::text = ANY($3) ORDER BY orden_despacho`,
      [ctx.empresa.id, sku, ZONAS_ALMACEN],
    );
    if (!filas.length) return { intencion: "DESPACHO", texto: `No hay **${nombre}** disponible para despachar.`, sugerencias: ["¿Qué productos hay que reponer?"] };
    return {
      intencion: "DESPACHO",
      texto: `Este es el orden para despachar **${nombre}**: primero lo que está en FEFO y luego por orden de llegada. Dime una cantidad («despachar 40 de ${sku}») y te digo qué estibas tomar.`,
      tabla: tablaPlan(filas.map((f) => ({ ...f, tomar: f.cantidad }))),
      sugerencias: [`Despachar 20 de ${sku}`, `¿Dónde hay ${minuscula(nombre)}?`],
    };
  }

  const plan = await sugerenciaDespacho(ctx.empresa.id, sku, i.cantidad);
  if (!plan.plan.length) {
    return { intencion: "DESPACHO", texto: `No hay **${nombre}** disponible para despachar.`, sugerencias: ["¿Qué productos hay que reponer?"] };
  }
  const primera = plan.plan[0];
  const falta = plan.solicitado - plan.cubierto;
  const salida = new URLSearchParams({
    nuevo: "SALIDA", sku, lote: primera.lote, origen: primera.ubicacion, estiba: primera.estiba_codigo ?? "", cantidad: String(primera.tomar),
  });
  return {
    intencion: "DESPACHO",
    texto:
      `Para despachar **${n(plan.solicitado)} de ${nombre}** toma ${plan.plan.length === 1 ? "esta estiba" : `estas ${plan.plan.length} estibas en orden`} (FEFO y luego FIFO). ` +
      `Empieza por **${primera.ubicacion}**.` +
      (falta > 0 ? `\n⚠ Solo hay ${n(plan.cubierto)} disponibles: faltan **${n(falta)}**.` : ""),
    tabla: tablaPlan(plan.plan),
    enlace: { texto: "Registrar la salida de la primera estiba", href: `/movimientos?${salida}` },
    sugerencias: [`¿Dónde hay ${minuscula(nombre)}?`, "¿Qué hay que despachar primero?"],
  };
}

async function contenidoUbicacion(ctx: Contexto, codigo: string): Promise<Respuesta> {
  const [pos, filas] = await Promise.all([
    unaFila<{ zona: string; zona_codigo: string; rack: number | null; nivel: number | null; posicion: number | null; capacidad: number; activo: boolean }>(
      `SELECT z.nombre AS zona, z.codigo AS zona_codigo, u.rack, u.nivel, u.posicion, u.capacidad_estibas AS capacidad, u.activo
       FROM ubicaciones u JOIN zonas z ON z.id = u.zona_id WHERE u.empresa_id = $1 AND u.codigo = $2`,
      [ctx.empresa.id, codigo]),
    consulta<Existencia>(
      `SELECT * FROM v_existencias WHERE empresa_id = $1 AND ubicacion = $2 ORDER BY estiba_codigo, sku`,
      [ctx.empresa.id, codigo]),
  ]);
  if (!pos) return noEntendido(ctx);
  const lugar = [pos.zona, pos.rack != null ? `rack ${pos.rack}` : "", pos.nivel != null ? `nivel ${pos.nivel}` : "", pos.posicion != null ? `posición ${pos.posicion}` : ""]
    .filter(Boolean).join(", ");
  const estibas = new Set(filas.map((f) => f.estiba_codigo)).size;
  const texto = !pos.activo
    ? `**${codigo}** (${lugar}) está **fuera de servicio**.`
    : filas.length
      ? `**${codigo}** (${lugar}) tiene ${plural(estibas, "estiba", "estibas")} de ${pos.capacidad} posibles.`
      : `**${codigo}** (${lugar}) está **vacía**: caben ${plural(pos.capacidad, "estiba", "estibas")}.`;
  return {
    intencion: "CONTENIDO_UBICACION",
    texto,
    tabla: filas.length
      ? tabla(["Estiba", "Producto", "Lote", "Cantidad", "Vence", "Estado"],
          filas.map((f) => [f.estiba_codigo || "—", `${f.sku} · ${f.producto}`, f.lote, n(f.cantidad), textoVence(f.dias_para_vencer), estadoLote(f.estado_lote, f.en_caducados)]),
          [3])
      : undefined,
    enlace: { texto: "Ver en el mapa", href: `/ubicaciones?zona=${pos.zona_codigo}` },
    sugerencias: [`¿Qué hay en ${minuscula(pos.zona)}?`, `¿Hay espacios libres en ${minuscula(pos.zona)}?`],
  };
}

async function contenidoZona(ctx: Contexto, i: Interpretacion): Promise<Respuesta> {
  const [ocup, filas] = await Promise.all([
    consulta<{ codigo: string; nombre: string; ubicaciones: number; ocupadas: number; porcentaje: number }>(
      `SELECT codigo, nombre, ubicaciones, ocupadas, porcentaje FROM v_ocupacion_zona
       WHERE empresa_id = $1 AND codigo = ANY($2) ORDER BY orden`, [ctx.empresa.id, i.zonas]),
    consulta<{ sku: string; producto: string; unidad: string; cantidad: number; estibas: number; posiciones: number; vence: string | null; dias: number | null; caducadas: number }>(
      `SELECT sku, producto, unidad, sum(cantidad)::int AS cantidad, count(DISTINCT estiba_codigo)::int AS estibas,
              count(DISTINCT ubicacion_id)::int AS posiciones, min(fecha_vencimiento) AS vence, min(dias_para_vencer)::int AS dias,
              count(*) FILTER (WHERE estado_lote = 'CADUCADO')::int AS caducadas
       FROM v_existencias WHERE empresa_id = $1 AND zona_codigo = ANY($2)
       GROUP BY sku, producto, unidad ORDER BY sum(cantidad) DESC`, [ctx.empresa.id, i.zonas]),
  ]);
  const encabezado = ocup.map((z) => `**${z.nombre}**: ${z.ocupadas} de ${z.ubicaciones} posiciones ocupadas (${n1(z.porcentaje)} %).`).join("\n");
  return {
    intencion: "CONTENIDO_ZONA",
    texto: filas.length
      ? `${encabezado}\nGuarda ${plural(filas.length, "producto", "productos")}; el de más cantidad es **${filas[0].producto}** (${n(filas[0].cantidad)} ${unidad(filas[0].unidad)}).`
      : `${encabezado}\nNo tiene mercancía en este momento.`,
    tabla: filas.length
      ? tabla(["Producto", "Cantidad", "Estibas", "Posiciones", "Próximo vencimiento"],
          filas.map((f) => [
            { texto: `${f.sku} · ${f.producto}`, href: `/inventario?q=${f.sku}` },
            n(f.cantidad), f.estibas, f.posiciones,
            f.dias == null ? "—" : f.caducadas ? { texto: `${textoVence(f.dias)}`, tono: "critico" } : textoVence(f.dias),
          ]),
          [1, 2, 3])
      : undefined,
    enlace: { texto: "Abrir mapa de la zona", href: `/ubicaciones?zona=${i.zonas[0]}` },
    sugerencias: [`¿Hay espacios libres en ${minuscula(ocup[0]?.nombre ?? "la bodega")}?`, "¿Qué vence este mes?"],
  };
}

/** «¿Qué hay en la bodega?»: los productos con existencias, o qué hacer si la bodega está vacía. */
async function inventarioGeneral(ctx: Contexto): Promise<Respuesta> {
  const filas = await consulta<{
    sku: string; producto: string; clase_temperatura: string; unidad: string; cantidad: number;
    estibas: number; cantidad_caducada: number; proximo_vencimiento: string | null; estado: string;
  }>(
    `SELECT sku, producto, clase_temperatura::text AS clase_temperatura, unidad, cantidad, estibas,
            cantidad_caducada, proximo_vencimiento::text AS proximo_vencimiento, estado::text AS estado
     FROM v_stock_producto WHERE empresa_id = $1 AND (cantidad > 0 OR cantidad_caducada > 0)
     ORDER BY cantidad DESC, sku`,
    [ctx.empresa.id],
  );
  const s = datosSector(ctx.empresa.sector);
  if (!filas.length) {
    const catalogo = ctx.productos.length;
    return {
      intencion: "INVENTARIO",
      texto:
        `La bodega de **${ctx.empresa.nombre}** está vacía: no hay estibas registradas. ` +
        (catalogo
          ? `Tienes ${plural(catalogo, "producto", "productos")} en el catálogo (${ctx.productos.slice(0, 3).map((p) => p.nombre).join(", ")}${catalogo > 3 ? "…" : ""}); entran a la bodega cuando recibes un camión o registras una entrada.`
          : `Para empezar, crea en **Productos** los productos que guardas (${s.guarda}) y luego registra su entrada o programa un camión de recepción.`),
      enlace: catalogo ? { texto: "Programar un camión", href: "/camiones" } : { texto: "Crear productos", href: "/productos" },
      sugerencias: ["¿Hay camiones programados?", "¿Hay espacios libres?", "¿Qué puedes hacer?"],
    };
  }
  const total = filas.reduce((a, f) => a + f.cantidad, 0);
  const estibas = filas.reduce((a, f) => a + f.estibas, 0);
  const caducadas = filas.filter((f) => f.cantidad_caducada > 0).length;
  const temp: Record<string, string> = { CONGELADO: "Congelado", REFRIGERADO: "Refrigerado", SECO: "Seco" };
  return {
    intencion: "INVENTARIO",
    texto:
      `En la bodega hay **${plural(filas.filter((f) => f.cantidad > 0).length, "producto", "productos")}** con existencias: ` +
      `**${n(total)} unidades** en ${plural(estibas, "estiba", "estibas")}.` +
      (filas[0].cantidad > 0 ? ` El que más hay es **${filas[0].producto}** (${n(filas[0].cantidad)} ${filas[0].unidad}).` : "") +
      (caducadas ? ` ⚠ ${plural(caducadas, "producto tiene", "productos tienen")} unidades caducadas.` : ""),
    tabla: tabla(
      ["Producto", "Temperatura", "Cantidad", "Estibas", "Vence primero", "Estado"],
      filas.map((f) => [
        { texto: f.producto, href: `/inventario?q=${encodeURIComponent(f.sku)}` },
        temp[f.clase_temperatura] ?? f.clase_temperatura,
        `${n(f.cantidad)} ${f.unidad}`,
        n(f.estibas),
        f.proximo_vencimiento ? fecha(f.proximo_vencimiento) : "—",
        { texto: f.estado === "OK" ? "Normal" : f.estado === "BAJO" ? "Bajo mínimo" : f.estado === "AGOTADO" ? "Agotado" : "Sobrestock", tono: f.estado === "OK" ? "correcto" : f.estado === "SOBRESTOCK" ? "info" : "advertencia" },
      ]),
      [3],
    ),
    enlace: { texto: "Ver inventario", href: "/inventario" },
    sugerencias: ["¿Qué productos están próximos a vencer?", "¿Qué productos hay que reponer?", "¿Hay espacios libres?"],
  };
}

async function resumenBodega(ctx: Contexto): Promise<Respuesta> {
  const [r, zonas, u] = await Promise.all([resumen(ctx.empresa.id), ocupacionZonas(ctx.empresa.id), umbralesVencimiento(ctx.empresa.id)]);
  const lineas = [
    `**${n(r.unidades)} unidades** disponibles (${kg(r.peso_kg)}) de ${plural(r.productos, "producto", "productos")} en ${plural(r.estibas, "estiba", "estibas")}.`,
    `Racks al **${n1(r.ocupacion)} %**: ${r.ubicaciones_ocupadas} de ${r.ubicaciones} posiciones ocupadas.`,
    r.estibas_fefo ? `${plural(r.estibas_fefo, "estiba", "estibas")} en FEFO (vencen en ≤ ${u.fefo} días).` : "",
    r.caducados_pendientes ? `⚠ ${plural(r.caducados_pendientes, "estiba caducada", "estibas caducadas")} por trasladar al puesto de caducados.` : "",
    r.alertas_criticas ? `${plural(r.alertas_criticas, "alerta crítica", "alertas críticas")} y ${r.alertas_advertencia} advertencias.` : "Sin alertas críticas.",
    `${plural(r.movimientos_hoy, "movimiento", "movimientos")} hoy.`,
  ];
  return {
    intencion: "RESUMEN",
    texto: lineas.filter(Boolean).join("\n"),
    tabla: tabla(
      ["Zona", "Ocupadas", "Ocupación", "Unidades"],
      zonas.map((z) => [
        { texto: z.nombre, href: `/ubicaciones?zona=${z.codigo}` },
        `${z.ocupadas} de ${z.ubicaciones}`,
        { texto: `${n1(z.porcentaje)} %`, tono: tonoOcupacion(z.porcentaje / 100) },
        n(z.unidades),
      ]),
      [3],
    ),
    sugerencias: [
      r.caducados_pendientes ? "¿Qué caducados faltan por trasladar?" : "¿Qué productos están próximos a vencer?",
      "¿Hay espacios libres?",
      "¿Qué productos hay que reponer?",
    ],
  };
}

// ---------------------------------------------------------------------------
// Ayudas de formato
// ---------------------------------------------------------------------------

function tabla(columnas: string[], filas: Celda[][], numericas?: number[]): Respuesta["tabla"] {
  return { columnas, filas: filas.slice(0, MAX_FILAS), numericas, mas: Math.max(filas.length - MAX_FILAS, 0) || undefined };
}

function tablaPlan(plan: Array<Existencia & { tomar: number }>) {
  return tabla(
    ["Turno", "Ubicación", "Estiba", "Lote", "Vence", "Tomar"],
    plan.map((f) => [
      `${f.orden_despacho ?? "—"}.º`,
      { texto: f.ubicacion, href: `/ubicaciones?zona=${f.zona_codigo}` },
      f.estiba_codigo || "—",
      f.lote,
      f.estado_lote === "FEFO" ? { texto: textoVence(f.dias_para_vencer), tono: "advertencia" as Tono } : textoVence(f.dias_para_vencer),
      n(f.tomar),
    ]),
    [5],
  );
}

export function textoVence(dias: number) {
  if (dias < 0) return dias === -1 ? "venció ayer" : `venció hace ${-dias} días`;
  if (dias === 0) return "vence hoy";
  if (dias === 1) return "vence mañana";
  return `vence en ${dias} días`;
}

function estadoLote(estado: string, enCaducados = false): Celda {
  if (estado === "CADUCADO") return { texto: enCaducados ? "Caducado · en puesto" : "Caducado", tono: "critico" };
  if (estado === "FEFO") return { texto: "FEFO", tono: "advertencia" };
  return { texto: "Vigente", tono: "correcto" };
}

function estadoStock(estado: string): Celda {
  const tono: Tono = estado === "AGOTADO" ? "critico" : estado === "BAJO" ? "advertencia" : estado === "SOBRESTOCK" ? "info" : "correcto";
  return { texto: ETIQUETA.estado[estado] ?? estado, tono };
}

function tonoOcupacion(f: number): Tono {
  return f >= 0.95 ? "critico" : f >= 0.8 ? "advertencia" : "correcto";
}

function plural(v: number, uno: string, varios: string) {
  return `${n(v)} ${v === 1 ? uno : varios}`;
}

function unidad(u: string) {
  return ETIQUETA.unidad[u] ?? minuscula(u);
}

function minuscula(s: string) {
  return s.charAt(0).toLowerCase() + s.slice(1);
}

function resumirLista(lista: string[], max = 2) {
  return lista.length > max ? `${lista.slice(0, max).join(", ")} y ${lista.length - max} más` : lista.join(", ");
}

function nombresZonas(ctx: Contexto, codigos: string[]) {
  return codigos.map((c) => ctx.zonas.find((z) => z.codigo === c)?.nombre ?? c).join(" y ");
}

/** Camiones de recepción programados (Operación › Programar camiones o Simulación 3D). */
async function camionesProgramados(ctx: Contexto, i: Interpretacion): Promise<Respuesta> {
  const hoy = fechaBogota();
  const manana = sumarDiasISO(hoy, 1);
  const unDia = i.fecha ?? (i.manana ? manana : i.hoy ? hoy : undefined);
  const desde = unDia ?? hoy;
  const hasta = unDia ?? sumarDiasISO(hoy, 7);
  const lista = await listarCamiones(ctx.empresa.id, desde, hasta);
  const cuando = unDia === hoy ? "para hoy" : unDia === manana ? "para mañana" : unDia ? `para el ${fecha(unDia)}` : "en los próximos 7 días";
  const enlace = { texto: "Ver camiones programados", href: "/camiones" };
  if (!lista.length) {
    return {
      intencion: "CAMIONES",
      texto: `No hay camiones de recepción programados ${cuando}. Se programan en **Operación › Programar camiones**.`,
      enlace,
      sugerencias: ["¿Hay espacios libres?", "¿Cómo está la bodega?"],
    };
  }
  const ahora = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
  const proximo = lista.find((c) => c.fase === "PROGRAMADO" && (c.fecha > hoy || (c.fecha === hoy && c.hora >= ahora))) ?? lista.find((c) => c.fase === "PROGRAMADO");
  const mezcla = (m: Record<string, number>) => (["CG", "RF", "SC"] as const).filter((z) => m?.[z]).map((z) => `${z} ${m[z]}`).join(", ");
  const nombreFase = (f: string) => NOMBRE_FASE[f as FaseCamion] ?? f;
  const productosDe = (c: { datos: Record<string, unknown> }) =>
    ((c.datos?.productos as { sku: string; producto?: string; estibas: number }[] | undefined) ?? [])
      .map((l) => `${l.producto || l.sku} (${l.estibas})`).join(", ");
  const detalleProximo = proximo
    ? ` El próximo llega ${proximo.fecha === hoy ? "hoy" : proximo.fecha === manana ? "mañana" : `el ${fecha(proximo.fecha)}`} a las **${proximo.hora}**: placa **${proximo.placa || "sin placa"}**${proximo.proveedor ? `, de ${proximo.proveedor}` : ""}, con **${plural(proximo.estibas, "estiba", "estibas")}** (${mezcla(proximo.mezcla)})${productosDe(proximo) ? `: ${productosDe(proximo)}` : ""}.`
    : "";
  return {
    intencion: "CAMIONES",
    texto: `Hay ${plural(lista.length, "camión de recepción programado", "camiones de recepción programados")} ${cuando}.${detalleProximo}`,
    tabla: tabla(
      ["Fecha", "Hora", "Camión", "Placa", "Proveedor", "Productos", "Estibas", "Estado"],
      lista.map((c) => [fecha(c.fecha), c.hora, c.id, c.placa || "—", c.proveedor || "—", productosDe(c) || "—", `${c.estibas} (${mezcla(c.mezcla) || "—"})`, nombreFase(c.fase)]),
      [6],
    ),
    enlace,
    sugerencias: ["¿Hay espacios libres en congelados?", "¿Cómo está la bodega?"],
  };
}

function sumarDiasISO(iso: string, dias: number) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

function fechaBogota() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date());
}
