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

export type CamionProgramado = {
  id: string; fecha: string; hora: string; placa: string; proveedor: string;
  mezcla: Record<ZonaRack, number>;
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

/**
 * Arma el aviso de despacho (ASN) de un camión: por zona reparte las estibas entre los productos
 * activos de esa temperatura; un lote por producto y día. El código de cada estiba es único
 * (CAM-AAMMDD-n-NN) y es el mismo con que queda en el inventario.
 */
export function generarAviso(c: Pick<CamionProgramado, "id" | "fecha" | "mezcla">, productos: ProductoAviso[]): EstibaAviso[] {
  const lista: EstibaAviso[] = [];
  let n = 0;
  for (const zona of ZONAS_RACK) {
    const cantidad = c.mezcla[zona] ?? 0;
    const deZona = productos.filter((p) => p.clase_temperatura === CLASE_DE_ZONA[zona]);
    if (cantidad > 0 && deZona.length === 0) throw new Error(`No hay productos activos de ${CLASE_DE_ZONA[zona].toLowerCase()} en el catálogo`);
    for (let i = 0; i < cantidad; i++) {
      const p = deZona[i % deZona.length];
      // Lo fresco sale de la planta el mismo día; congelado y seco, del día anterior
      const produccion = zona === "RF" ? c.fecha : sumarDias(c.fecha, -1);
      const vence = p.vida_util_dias ? sumarDias(produccion, p.vida_util_dias) : sumarDias(produccion, zona === "RF" ? 8 : 180);
      lista.push({
        codigo: `${c.id}-${p2(++n)}`, sku: p.sku, producto: p.nombre, zona,
        lote: `L${compacta(produccion)}-${p.sku.split("-").slice(1).join("").slice(0, 6)}`,
        cantidad: UNIDADES_POR_ESTIBA, produccion, vence,
        peso: Math.round(UNIDADES_POR_ESTIBA * (Number(p.peso_unidad_kg) || 0)),
      });
    }
  }
  return lista;
}

export function nuevoCamion(fecha: string, numero: number, hora: string, placa: string, proveedor: string, mezcla: Record<ZonaRack, number>): CamionProgramado {
  return {
    id: `CAM-${compacta(fecha)}-${numero}`, fecha, hora, placa, proveedor, mezcla, estibas: [],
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

export function leerProgramacion(): CamionProgramado[] {
  if (typeof window === "undefined") return [];
  try {
    const lista = JSON.parse(window.localStorage.getItem(CLAVE) ?? "[]") as CamionProgramado[];
    // Al recargar la página la simulación arranca de cero: lo que iba a medias queda interrumpido
    return lista.map((c) => (EN_PROCESO.includes(c.fase)
      ? { ...c, fase: "INTERRUMPIDO" as const, mensaje: "La página se recargó durante la recepción: reanuda con las estibas que faltan" }
      : c));
  } catch {
    return [];
  }
}

export function guardarProgramacion(lista: CamionProgramado[]) {
  try {
    window.localStorage.setItem(CLAVE, JSON.stringify(lista));
  } catch {
    /* sin almacenamiento: la programación vive mientras la página esté abierta */
  }
}
