// Utilidades compartidas por la página de la simulación 3D (Unity).
import type { Existencia } from "./tipos";

export type Linea = { sku: string; lote: string; cantidad: number };

export type EstibaInv = {
  clave: string; codigo: string; codigoReal: string; ubicacion: string; zona: string; zonaDestino: string;
  estado: string; cantidad: number; sku: string; producto: string; lineas: Linea[]; vence: string; dias: number; peso: number;
};

export const ZONA_DE_CLASE: Record<string, string> = { CONGELADO: "CG", REFRIGERADO: "RF", SECO: "SC" };
export const NOMBRE_ZONA: Record<string, string> = { CG: "Congelados", RF: "Refrigerados", SC: "Secos", REC: "Recepción", CAD: "Caducados", DSP: "Despacho" };
export const MUELLES = ["DSP-M1", "DSP-M2", "DSP-M3", "DSP-M4"];
export const RECEPCION = ["REC-B01", "REC-B02", "REC-B03", "REC-B04", "REC-B05", "REC-B06"];
export const CADUCADOS = ["CAD-P01", "CAD-P02", "CAD-P03", "CAD-P04", "CAD-P05", "CAD-P06", "CAD-P07", "CAD-P08"];
/** Puesto del brazo de cada zona: el brazo arma ahí la estiba de esa zona. */
export const PUESTO_BRAZO: Record<string, string> = { CG: "REC-B01", RF: "REC-B02", SC: "REC-B03" };

/** Agrupa las existencias por estiba (una estiba puede tener varios lotes). */
export function agrupar(filas: Existencia[]): EstibaInv[] {
  const mapa = new Map<string, EstibaInv>();
  for (const f of filas) {
    const clave = `${f.ubicacion}|${f.estiba_codigo || ""}`;
    let e = mapa.get(clave);
    if (!e) {
      e = {
        clave, codigo: f.estiba_codigo || `SIN-${f.ubicacion}`, codigoReal: f.estiba_codigo || "", ubicacion: f.ubicacion,
        zona: f.zona_codigo, zonaDestino: ZONA_DE_CLASE[f.clase_temperatura] ?? "SC", estado: f.estado_lote,
        cantidad: 0, sku: f.sku, producto: f.producto, lineas: [], vence: f.fecha_vencimiento, dias: f.dias_para_vencer, peso: 0,
      };
      mapa.set(clave, e);
    }
    e.cantidad += f.cantidad;
    e.peso += Number(f.peso_kg) || 0;
    e.lineas.push({ sku: f.sku, lote: f.lote, cantidad: f.cantidad });
    if (f.estado_lote === "CADUCADO" || (f.estado_lote === "FEFO" && e.estado !== "CADUCADO")) e.estado = f.estado_lote;
    if (e.sku !== f.sku && !e.sku.endsWith("+")) e.sku += "+";
    if (f.dias_para_vencer < e.dias) { e.dias = f.dias_para_vencer; e.vence = f.fecha_vencimiento; }
  }
  return [...mapa.values()];
}

/** Lo que se envía a Unity para dibujar la bodega (y su firma, para no reenviar si nada cambió). */
export function ocupacionDe(filas: Existencia[]) {
  const estibas = agrupar(filas).map((e) => ({
    codigo: e.codigo, ubicacion: e.ubicacion, sku: e.sku, producto: e.producto, lote: e.lineas[0]?.lote ?? "",
    cantidad: e.cantidad, estado: e.estado, vence: e.vence, dias: e.dias, peso: Math.round(e.peso),
  }));
  return { estibas, firma: JSON.stringify(estibas) };
}

/** Código de estiba nuevo, legible y único por segundo: EST-AAMMDD-HHMMSS. */
export function codigoEstiba(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `EST-${String(d.getFullYear()).slice(2)}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

export function hoyISO(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
