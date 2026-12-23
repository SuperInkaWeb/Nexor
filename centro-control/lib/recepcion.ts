// Recepción de camiones en el muelle 4: programación, aviso de despacho (ASN) y cronograma.
// La simulación de Unity hace la descarga; la página registra la ENTRADA de cada estiba
// cuando queda guardada en su rack (así el inventario y la escena coinciden).
import { hoyISO } from "./simulacion";

export type ZonaRack = "CG" | "RF" | "SC";
export const ZONAS_RACK: ZonaRack[] = ["CG", "RF", "SC"];
export const CLASE_DE_ZONA: Record<ZonaRack, string> = { CG: "CONGELADO", RF: "REFRIGERADO", SC: "SECO" };
/** Furgón refrigerado de 13,6 m: 3 estibas de 1.200 × 800 en fondo × 11 filas. */
export const CAPACIDAD_CAMION = 33;
/** Unidades (canastillas o cajas) por estiba. */
export const UNIDADES_POR_ESTIBA = 8;

/** Tiempos de planeación (s), medidos en la simulación a ×1 con un AGV de muelle. */
export const TIEMPOS = {
  atraque: 10 * 60,          // entrada al patio, calzos, sellos, temperatura y autorización
  porEstiba: 90,             // ciclo del AGV de muelle: furgón → pórtico → puesto de entrada
  guardadoFinal: 15 * 60,    // AMR + AGV del cuarto con las últimas estibas
  cierre: 10 * 60,           // conciliación contra el aviso, novedades y reporte
};

export type ProductoAviso = { sku: string; nombre: string; clase_temperatura: string; vida_util_dias: number | null; peso_unidad_kg: number };

export type EstibaAviso = {
  codigo: string; sku: string; producto: string; lote: string; cantidad: number;
  produccion: string; vence: string; peso: number; zona: ZonaRack;
};

export type FaseCamion =
  | "PROGRAMADO" | "EN_PATIO" | "LLEGANDO" | "ATRACADO" | "DESCARGANDO" | "DESCARGADO" | "LIBERADO" | "COMPLETO"
  | "RECHAZADO" | "INTERRUMPIDO";

export type Lectura = { codigo: string; sku: string; peso: number; temperatura: number; hora: string };

/**
 * Un producto que trae el camión: cuántas estibas y, si el proveedor los informa,
 * unidades por estiba, lote y vencimiento.
 */
export type LineaCamion = {
  sku: string; producto: string; estibas: number;
  unidades?: number; lote?: string; vence?: string;
};

export type CamionProgramado = {
  id: string; fecha: string; hora: string; placa: string; proveedor: string;
  mezcla: Record<ZonaRack, number>;
  /** Productos que trae (programación detallada). Sin ellos, el aviso reparte por zona. */
  productos?: LineaCamion[];
  estibas: EstibaAviso[];
  fase: FaseCamion;
  descargadas: number; leidas: number; guardadas: number;
  /** Códigos de estiba ya registrados como ENTRADA en el inventario. */
  registradas: string[];
  errores: number;
  mensaje: string;
  lecturas: Lectura[];
  inicio?: string; fin?: string;
};

export const NOMBRE_FASE: Record<FaseCamion, string> = {
  PROGRAMADO: "Programado", EN_PATIO: "En el patio (espera muelle)", LLEGANDO: "Llegando", ATRACADO: "Atracado",
  DESCARGANDO: "Descargando", DESCARGADO: "Descargado", LIBERADO: "Salió · guardando", COMPLETO: "Completo",
  RECHAZADO: "Rechazado", INTERRUMPIDO: "Interrumpido",
};
export const TONO_FASE: Record<FaseCamion, string> = {
  PROGRAMADO: "info", EN_PATIO: "advertencia", LLEGANDO: "primario", ATRACADO: "primario", DESCARGANDO: "primario",
  DESCARGADO: "primario", LIBERADO: "primario", COMPLETO: "correcto", RECHAZADO: "critico", INTERRUMPIDO: "advertencia",
};
/** Fases en las que el camión está en manos de la simulación. */
export const EN_PROCESO: FaseCamion[] = ["EN_PATIO", "LLEGANDO", "ATRACADO", "DESCARGANDO", "DESCARGADO", "LIBERADO"];

const p2 = (n: number) => String(n).padStart(2, "0");
const compacta = (fecha: string) => fecha.slice(2).replace(/-/g, "");

function sumarDias(iso: string, dias: number) {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + dias);
  return hoyISO(d);
}

/** "09:00" + segundos → "09:15". */
export function sumarHora(hora: string, segundos: number) {
  const [h, m] = hora.split(":").map(Number);
  const total = Math.round((h * 3600 + m * 60 + segundos) / 60);
  return `${p2(Math.floor(total / 60) % 24)}:${p2(total % 60)}`;
}

/**
 * Cronograma estimado de un camión: llegada, descarga, guardado y cierre.
 * Con 2 AGV de muelle en relevo el ritmo es el mismo (trabaja uno a la vez en el frente del muelle).
 */
export function cronograma(hora: string, estibas: number) {
  const inicioDescarga = sumarHora(hora, TIEMPOS.atraque);
  const finDescarga = sumarHora(inicioDescarga, estibas * TIEMPOS.porEstiba);
  const finGuardado = sumarHora(finDescarga, TIEMPOS.guardadoFinal);
  const cierre = sumarHora(finGuardado, TIEMPOS.cierre);
  return { llegada: hora, inicioDescarga, finDescarga, finGuardado, cierre };
}

/** Zona de rack de un producto según su temperatura. */
export function zonaDeClase(clase: string): ZonaRack | null {
  return (ZONAS_RACK.find((z) => CLASE_DE_ZONA[z] === clase) ?? null);
}

/** Estibas por zona de una lista de productos (la mezcla que muestra el panel y usa el cupo). */
export function mezclaDeProductos(lineas: LineaCamion[], catalogo: Pick<ProductoAviso, "sku" | "clase_temperatura">[]): Record<ZonaRack, number> {
  const mezcla: Record<ZonaRack, number> = { CG: 0, RF: 0, SC: 0 };
  for (const l of lineas) {
    const p = catalogo.find((x) => x.sku === l.sku);
    const zona = p ? zonaDeClase(p.clase_temperatura) : null;
    if (zona) mezcla[zona] += Number(l.estibas) || 0;
  }
  return mezcla;
}

function estibaDe(c: Pick<CamionProgramado, "id" | "fecha">, n: number, p: ProductoAviso, zona: ZonaRack, extra: Partial<LineaCamion> = {}): EstibaAviso {
  // Lo fresco sale de la planta el mismo día; congelado y seco, del día anterior
  const produccion = zona === "RF" ? c.fecha : sumarDias(c.fecha, -1);
  const vence = extra.vence || (p.vida_util_dias ? sumarDias(produccion, p.vida_util_dias) : sumarDias(produccion, zona === "RF" ? 8 : 180));
  const cantidad = extra.unidades && extra.unidades > 0 ? extra.unidades : UNIDADES_POR_ESTIBA;
  return {
    codigo: `${c.id}-${p2(n)}`, sku: p.sku, producto: p.nombre, zona,
    lote: extra.lote || `L${compacta(produccion)}-${p.sku.split("-").slice(1).join("").slice(0, 6)}`,
    cantidad, produccion, vence,
    peso: Math.round(cantidad * (Number(p.peso_unidad_kg) || 0)),
  };
}

/**
 * Arma el aviso de despacho (ASN) de un camión. Si el camión tiene su lista de productos,
 * una estiba por cada una de las que trae cada producto, con el lote y el vencimiento
 * informados (o calculados). Si no, por zona reparte las estibas entre los productos
 * activos de esa temperatura; un lote por producto y día. El código de cada estiba es
 * único (CAM-AAMMDD-n-NN) y es el mismo con que queda en el inventario.
 */
export function generarAviso(c: Pick<CamionProgramado, "id" | "fecha" | "mezcla" | "productos">, productos: ProductoAviso[]): EstibaAviso[] {
  const lista: EstibaAviso[] = [];
  let n = 0;
  if (c.productos?.length) {
    for (const l of c.productos) {
      const p = productos.find((x) => x.sku === l.sku);
      if (!p) throw new Error(`El producto ${l.sku} no está activo en el catálogo`);
      const zona = zonaDeClase(p.clase_temperatura);
      if (!zona) throw new Error(`${p.nombre} no tiene una temperatura de rack (congelado, refrigerado o seco)`);
      for (let i = 0; i < l.estibas; i++) lista.push(estibaDe(c, ++n, p, zona, l));
    }
    return lista;
  }
  for (const zona of ZONAS_RACK) {
    const cantidad = c.mezcla[zona] ?? 0;
    const deZona = productos.filter((p) => p.clase_temperatura === CLASE_DE_ZONA[zona]);
    if (cantidad > 0 && deZona.length === 0) throw new Error(`No hay productos activos de ${CLASE_DE_ZONA[zona].toLowerCase()} en el catálogo`);
    for (let i = 0; i < cantidad; i++) lista.push(estibaDe(c, ++n, deZona[i % deZona.length], zona));
  }
  return lista;
}

/** Siguiente número de camión para una fecha (CAM-AAMMDD-n). */
export function siguienteNumero(lista: Pick<CamionProgramado, "id" | "fecha">[], fecha: string) {
  return lista.filter((c) => c.fecha === fecha).reduce((m, c) => Math.max(m, Number(c.id.split("-").pop()) || 0), 0) + 1;
}

export function nuevoCamion(fecha: string, numero: number, hora: string, placa: string, proveedor: string, mezcla: Record<ZonaRack, number>, productos?: LineaCamion[]): CamionProgramado {
  return {
    id: `CAM-${compacta(fecha)}-${numero}`, fecha, hora, placa, proveedor, mezcla, estibas: [],
    ...(productos?.length ? { productos } : {}),
    fase: "PROGRAMADO", descargadas: 0, leidas: 0, guardadas: 0, registradas: [], errores: 0, mensaje: "", lecturas: [],
  };
}

/** Los dos camiones del día de ejemplo: 09:00 y 13:00, 33 estibas cada uno. */
export function camionesDelDia(fecha: string): CamionProgramado[] {
  return [
    nuevoCamion(fecha, 1, "09:00", "TRK-101", "Planta de beneficio · turno noche", { CG: 15, RF: 12, SC: 6 }),
    nuevoCamion(fecha, 2, "13:00", "TRK-102", "Planta de beneficio · turno mañana", { CG: 12, RF: 15, SC: 6 }),
  ];
}

export const totalMezcla = (m: Record<ZonaRack, number>) => ZONAS_RACK.reduce((s, z) => s + (Number(m[z]) || 0), 0);

const CLAVE = "centro-control:recepciones";

/** Al recargar la página la simulación arranca de cero: lo que iba a medias queda interrumpido. */
export function alRecargar(lista: CamionProgramado[]): CamionProgramado[] {
  return lista.map((c) => (EN_PROCESO.includes(c.fase)
    ? { ...c, fase: "INTERRUMPIDO" as const, mensaje: "La página se recargó durante la recepción: reanuda con las estibas que faltan" }
    : c));
}

/** Copia local de la programación (respaldo si no hay conexión con el servidor). */
export function leerProgramacion(): CamionProgramado[] {
  if (typeof window === "undefined") return [];
  try {
    return alRecargar(JSON.parse(window.localStorage.getItem(CLAVE) ?? "[]") as CamionProgramado[]);
  } catch {
    return [];
  }
}

/**
 * Une la programación del servidor con la de este navegador: manda la del
 * servidor y se agregan los camiones que solo estaban en el navegador (los que
 * se programaron antes de guardarse en la base de datos). Devuelve también esos
 * camiones solo locales, para subirlos.
 */
export function unirProgramacion(servidor: CamionProgramado[], local: CamionProgramado[]) {
  const ids = new Set(servidor.map((c) => c.id));
  const soloLocales = local.filter((c) => !ids.has(c.id));
  const lista = [...alRecargar(servidor), ...soloLocales].sort((a, b) => `${a.fecha} ${a.hora}`.localeCompare(`${b.fecha} ${b.hora}`));
  return { lista, soloLocales };
}

/** Guarda la copia local en este navegador. La copia oficial va al servidor (PUT /api/v1/camiones). */
export function guardarProgramacion(lista: CamionProgramado[]) {
  try {
    window.localStorage.setItem(CLAVE, JSON.stringify(lista));
  } catch {
    /* sin almacenamiento: la programación vive mientras la página esté abierta */
  }
}
