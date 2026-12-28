// Intérprete de preguntas del asistente de bodega (sin IA).
//
// Convierte una pregunta en español en una intención y sus datos:
//   «¿dónde está la pechuga congelada?»  → { intencion: "UBICACION", productos: [CG-PEC] }
//   «qué vence en los próximos 15 días»   → { intencion: "POR_VENCER", dias: 15 }
//   «espacios libres en refrigerados»     → { intencion: "ESPACIOS", zonas: ["RF"] }
//
// Es código puro: recibe el catálogo de la empresa y no toca la base de datos,
// así se puede probar solo.

export type ProductoCatalogo = { sku: string; nombre: string; clase_temperatura: string; cliente?: string | null };
export type ZonaCatalogo = { codigo: string; nombre: string; tipo: string };

export type Catalogo = {
  productos: ProductoCatalogo[];
  zonas: ZonaCatalogo[];
  ubicaciones: string[];
};

export type Intencion =
  | "AYUDA"
  | "UBICACION"
  | "POR_VENCER"
  | "FEFO"
  | "CADUCADOS"
  | "ESPACIOS"
  | "STOCK"
  | "STOCK_BAJO"
  | "ALERTAS"
  | "MOVIMIENTOS"
  | "CAMIONES"
  | "DESPACHO"
  | "CONTENIDO_UBICACION"
  | "CONTENIDO_ZONA"
  | "RESUMEN"
  | "OPTIMIZAR"
  | "INVENTARIO"
  | "FICHA_PRODUCTO"
  | "PRODUCTO_DESCONOCIDO"
  | "NO_ENTENDIDO";

export type Interpretacion = {
  intencion: Intencion;
  /** SKU de los productos mencionados */
  productos: string[];
  /** Códigos de zona mencionados (CG, RF…) */
  zonas: string[];
  /** Código de ubicación mencionado (CG-R01-N2-P03) */
  ubicacion?: string;
  /** Equipo mencionado (AMR-01, AGV-CG-01) */
  dispositivo?: string;
  /** Plazo en días («en 15 días», «este mes») */
  dias?: number;
  /** Cantidad pedida («despachar 40») */
  cantidad?: number;
  /** Código de lote («lote L261128-1») */
  lote?: string;
  /** Solo lo de hoy («movimientos de hoy») */
  hoy?: boolean;
  /** Solo lo de mañana («camiones de mañana») */
  manana?: boolean;
  /** Una fecha puntual AAAA-MM-DD (la usa la IA) */
  fecha?: string;
};

const PALABRAS_VACIAS = new Set([
  "de", "del", "la", "las", "el", "los", "lo", "un", "una", "unos", "unas", "y", "o", "en", "a", "al",
  "por", "para", "con", "que", "cual", "cuales", "me", "mi", "hay", "es", "son", "esta", "estan",
  "tengo", "tenemos", "se", "su", "sus", "g", "l", "kg", "x",
]);

// Palabras de las preguntas que nunca identifican un producto (aunque aparezcan en un nombre)
const PALABRAS_PREGUNTA = new Set(
  [
    "donde", "cuanto", "cuanta", "cuantos", "cuantas", "vacio", "vacia", "vacios", "vacias", "libre", "libres",
    "espacio", "espacios", "posicion", "posiciones", "ubicacion", "ubicaciones", "zona", "zonas", "rack", "racks",
    "bodega", "producto", "productos", "lote", "lotes", "estiba", "estibas", "stock", "inventario", "alerta",
    "alertas", "vence", "vencen", "vencer", "vencimiento", "caducado", "caducados", "proximo", "proximos",
    "dias", "semana", "mes", "meses", "hoy", "guardar", "guardo", "poner", "pongo", "unidades", "cajas",
    "despachar", "despacho", "sacar", "primero", "disponible", "disponibles", "total", "nivel", "puesto",
  ].map((p) => raiz(p)),
);

// Palabras que describen la temperatura: solo cuentan si además coincide otra palabra del nombre
const MODIFICADORES = new Set(["congelad", "refrigerad", "fresc", "sec", "seco"]);

/** Minúsculas, sin tildes ni signos (conserva guiones de los códigos). */
export function normalizar(texto: string) {
  return texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[¿?¡!.,;:()"'«»]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Raíz sencilla para comparar singular/plural y masculino/femenino. */
export function raiz(palabra: string) {
  let p = palabra;
  if (p.length > 4 && p.endsWith("es")) p = p.slice(0, -2);
  else if (p.length > 3 && p.endsWith("s")) p = p.slice(0, -1);
  if (p.length > 4 && /[ao]$/.test(p)) p = p.slice(0, -1);
  return p;
}

function raices(texto: string) {
  return texto
    .split(" ")
    .filter((p) => p && !PALABRAS_VACIAS.has(p) && !/\d/.test(p))
    .map(raiz)
    .filter((r) => !PALABRAS_PREGUNTA.has(r));
}

const NUMEROS: Record<string, number> = {
  un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9,
  diez: 10, quince: 15, veinte: 20, treinta: 30, sesenta: 60, noventa: 90,
};

function aNumero(p: string) {
  return /^\d+$/.test(p) ? Number(p) : NUMEROS[p];
}

/** Plazo en días: «15 días», «2 semanas», «este mes», «3 meses», «hoy», «mañana». */
export function extraerDias(t: string): number | undefined {
  const m = t.match(/\b(\d+|un|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|quince|veinte|treinta|sesenta|noventa)\s+(dias?|semanas?|mes|meses)\b/);
  if (m) {
    const v = aNumero(m[1]);
    if (v != null) return m[2].startsWith("semana") ? v * 7 : m[2].startsWith("mes") ? v * 30 : v;
  }
  if (/\b(esta|la proxima|proxima|en una) semana\b/.test(t)) return /proxima/.test(t) ? 14 : 7;
  if (/\b(este|el proximo|proximo|en un) mes\b/.test(t)) return /proximo/.test(t) ? 60 : 30;
  if (/\bmanana\b/.test(t)) return 1;
  if (/\bhoy\b/.test(t) && /venc/.test(t)) return 0;
  return undefined;
}

/** Cantidad para despachar: «despachar 40», «40 cajas», «sacar 25 unidades». */
function extraerCantidad(t: string) {
  const m =
    t.match(/\b(?:despachar|despacho de|sacar|saco|alistar|enviar|necesito|pedido de)\s+(\d+)\b/) ??
    t.match(/\b(\d+)\s+(?:unidades|cajas|canastillas|bultos|und|uds|paquetes)\b/) ??
    t.match(/(?:^|\s)(\d{1,5})(?=\s|$)(?!\s+(?:dias?|semanas?|mes|meses)\b)/);
  return m ? Number(m[1]) : undefined;
}

/** Productos mencionados, por SKU exacto o por palabras de su nombre. */
export function extraerProductos(t: string, productos: ProductoCatalogo[]): string[] {
  const porSku = productos.filter((p) => new RegExp(`(^|\\s)${escapar(p.sku.toLowerCase())}(\\s|$)`).test(t));
  if (porSku.length) return porSku.map((p) => p.sku);

  const pregunta = new Set(raices(t));
  if (!pregunta.size) return [];

  // Frecuencia de cada raíz en el catálogo: palabras comunes («pollo») pesan menos
  const nombres = productos.map((p) => ({ p, r: [...new Set(raices(normalizar(p.nombre)))] }));
  const frecuencia = new Map<string, number>();
  for (const { r } of nombres) for (const x of r) frecuencia.set(x, (frecuencia.get(x) ?? 0) + 1);

  const puntajes = nombres
    .map(({ p, r }) => {
      const coinciden = r.filter((x) => pregunta.has(x));
      const fuertes = coinciden.filter((x) => !MODIFICADORES.has(x));
      if (!fuertes.length) return { p, puntaje: 0 };
      const puntaje = coinciden.reduce((s, x) => s + 1 / (frecuencia.get(x) ?? 1), 0);
      return { p, puntaje };
    })
    .filter((x) => x.puntaje > 0);
  if (!puntajes.length) return [];
  const mejor = Math.max(...puntajes.map((x) => x.puntaje));
  return puntajes.filter((x) => x.puntaje >= mejor * 0.75).map((x) => x.p.sku);
}

const PALABRAS_ZONA: Array<[RegExp, string]> = [
  [/\bcongelad[oa]s?\b|\bcongelacion\b|\bfreezer\b/, "CONGELADO"],
  [/\brefrigerad[oa]s?\b|\brefrigeracion\b|\bfrio\b|\bneveras?\b/, "REFRIGERADO"],
  [/\bsec[oa]s\b|\bzona sec[oa]\b|\bambiente\b/, "SECO"],
  [/\bpuesto de caducados\b|\bzona de caducados\b|\ben caducados\b/, "CADUCADOS"],
  [/\bmuelles?\b|\bzona de despacho\b|\ben despacho\b/, "DESPACHO"],
  [/\brecepcion\b|\bestacion de inventario\b/, "PROCESO"],
];

/** Zonas mencionadas por código («CG») o por palabra («congelados»). */
export function extraerZonas(t: string, zonas: ZonaCatalogo[]): string[] {
  const encontradas = new Set<string>();
  for (const z of zonas) {
    if (new RegExp(`(^|\\s)(zona )?${escapar(z.codigo.toLowerCase())}(\\s|$)`).test(t)) encontradas.add(z.codigo);
    if (t.includes(normalizar(z.nombre))) encontradas.add(z.codigo);
  }
  for (const [re, tipo] of PALABRAS_ZONA) {
    if (re.test(t)) zonas.filter((z) => z.tipo === tipo).forEach((z) => encontradas.add(z.codigo));
  }
  return [...encontradas];
}

function escapar(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function interpretar(pregunta: string, catalogo: Catalogo): Interpretacion {
  const t = normalizar(pregunta);

  // Código de ubicación exacto (CG-R01-N2-P03, CAD-P01, DSP-M1)
  const ubicacion = catalogo.ubicaciones.find((u) =>
    new RegExp(`(^|\\s)${escapar(u.toLowerCase())}(\\s|$)`).test(t),
  );
  const dispositivo = t.match(/\b((?:amr|agv)(?:[- ]?[a-z]{2})?[- ]?\d{1,2})\b/)?.[1]
    ?.toUpperCase().replace(/\s+/g, "-").replace(/^(AMR|AGV)(?=[A-Z0-9])/, "$1-").replace(/([A-Z]{2})(\d)/, "$1-$2");
  const dias = extraerDias(t);
  let productos = extraerProductos(t, catalogo.productos);
  const zonas = extraerZonas(t, catalogo.zonas);
  const hoy = /\bhoy\b/.test(t);
  const manana = /\bmanana\b/.test(t) && !/\bde la manana\b|\bpor la manana\b|\ben la manana\b/.test(t);
  const lote = t.match(/\blote\s+([a-z0-9][a-z0-9-]*)/)?.[1]?.toUpperCase();

  const base = { productos, zonas, ubicacion, dispositivo, dias, hoy, manana, lote };
  const tiene = (re: RegExp) => re.test(t);

  // Banderas por tema
  const ayuda = tiene(/^(hola|buen[oa]s?|hey|ayuda|menu)\b|\bque (puedes|sabes) hacer\b|\bcomo (te uso|funciona)\b|\bayuda\b|\bque te puedo preguntar\b/);
  const caducado = tiene(/caducad|vencid|ya vencio|ya vencieron/);
  const vencer = tiene(/\bvence[nr]?\b|\bvencimientos?\b|por vencer|a vencer|\bvenza(n)?\b|caducan? pronto|\bexpira|por caducar|proximos? a caducar/);
  const fefo = tiene(/\bfefo\b|despachar primero|sacar primero|prioridad de despacho|salir primero/);
  const espacios = tiene(
    /espacio|\blibres?\b|vaci[oa]s?\b|capacidad|ocupacion|lleno|llena|\bcabe\b|\bcaben\b|huecos?|donde (lo |la |los |las )?(guardo|guardamos|pongo|ponemos|almaceno|almacenamos|meto|ubico|acomodo)|donde (puedo|podemos) (guardar|poner|almacenar|ubicar|acomodar)/,
  ) || (tiene(/disponibles?/) && tiene(/posicion|ubicacion|lugar|rack|puesto|sitio/));
  const despacho = tiene(/\b(despachar|despachamos|despacho de|alistar|alisto|picking|sacar|saco|enviar|preparar pedido|que estibas (saco|despacho|tomo))\b/);
  const bajo = tiene(/\bbaj[oa]s?\b|minimo|agotad|reponer|reposicion|\bfaltan?\b|escas|se acab|pedir mas|comprar/);
  const alertas = tiene(/alerta|problema|pendientes? (de|en) bodega|que (hay que|debo) (hacer|revisar)/);
  const movimientos = tiene(/movimiento|historial|\bultim[oa]s?\b|que (hizo|movio|ha movido)|\bmovio\b|entradas|salidas|traslados|actividad/) || !!dispositivo;
  const donde = tiene(/\bdonde\b|ubicacion|ubicad|\bubica|en que (rack|posicion|zona|lugar|parte)|localiz|encuentr|\bbusc/);
  const contenido = tiene(/que hay en|que tiene|contenido|que esta en|que se guarda en|que guardamos en/);
  const camiones = tiene(/\bcamion(es)?\b|tractomula|\brecepcion(es)? (programad|de mercancia|de hoy|de manana)|\bprogramad[oa]s? para recibir|\bque (llega|llegan) (hoy|manana)\b|\bdescargue/);
  const resumenGeneral = tiene(/como (esta|va|anda) (la )?bodega|resumen|estado general|panorama|como vamos/);
  const optimizar = tiene(
    /optimiz|reorganiz|reacomod|reubica(r|cion) (la|las|los|el|mi|de la)|slotting|(ordenar|organizar|acomodar|distribuir)( mejor)? (la|mi) bodega|plan de (ubicacion|acomodo|reubicacion|bodega|organizacion|almacenamiento|optimizacion)|aprovechar (mejor )?(el )?espacio|mejor (distribucion|acomodo)|que (debo|tengo que|hay que) (mover|reacomodar|reorganizar)/,
  );
  const inventarioGeneral = tiene(
    /que (hay|tengo|tenemos|guardo|guardamos|hay guardado|almaceno|almacenamos)( guardado| almacenado)? en (la |mi |nuestra )?bodega|que (productos|mercancia|referencias) (hay|tengo|tenemos|manejo|manejamos|guardamos)|lista(do)? de productos|que hay en (el )?inventario|^(que hay|inventario|mi inventario)$/,
  );
  const stock = tiene(/cuant[oa]s?|\bstock\b|existencia|inventario|unidades|kilos|\bkg\b|\btenemos\b|\bhay de\b|disponible|total/);

  if (ayuda && !productos.length && !zonas.length) return { ...base, intencion: "AYUDA" };
  if (camiones) return { ...base, intencion: "CAMIONES" };
  if (ubicacion && !productos.length && !espacios) return { ...base, intencion: "CONTENIDO_UBICACION" };

  // Las palabras de zona («congelados») no deben convertirse en productos cuando se pregunta por espacio
  if (espacios && zonas.length && productos.length && !tiene(/guard|pong|almacen|met|ubic|acomod|cabe|caben/)) productos = [];
  const conProductos = { ...base, productos };

  if (optimizar) return { ...conProductos, intencion: "OPTIMIZAR" };
  if (inventarioGeneral && !productos.length && !zonas.length) return { ...base, intencion: "INVENTARIO" };
  if (caducado && !espacios && !vencer) return { ...conProductos, intencion: "CADUCADOS" };
  if (fefo) return { ...conProductos, intencion: "FEFO" };
  if (vencer) return { ...conProductos, intencion: "POR_VENCER" };
  if (despacho && productos.length) return { ...conProductos, intencion: "DESPACHO", cantidad: extraerCantidad(t) };
  if (espacios) return { ...conProductos, intencion: "ESPACIOS" };
  if (bajo && !donde) return { ...conProductos, intencion: "STOCK_BAJO" };
  if (alertas) return { ...conProductos, intencion: "ALERTAS" };
  if (movimientos) return { ...conProductos, intencion: "MOVIMIENTOS" };
  if (donde && (productos.length || lote)) return { ...conProductos, intencion: "UBICACION" };
  if (contenido && zonas.length) return { ...conProductos, intencion: "CONTENIDO_ZONA" };
  if (stock && productos.length) return { ...conProductos, intencion: "STOCK" };
  if (stock && zonas.length) return { ...conProductos, intencion: "CONTENIDO_ZONA" };
  if (stock || resumenGeneral) return { ...conProductos, intencion: "RESUMEN" };
  if (productos.length) return { ...conProductos, intencion: "FICHA_PRODUCTO" };
  if ((donde || despacho) && !zonas.length) return { ...conProductos, intencion: "PRODUCTO_DESCONOCIDO" };
  if (zonas.length) return { ...conProductos, intencion: "CONTENIDO_ZONA" };
  return { ...conProductos, intencion: "NO_ENTENDIDO" };
}
