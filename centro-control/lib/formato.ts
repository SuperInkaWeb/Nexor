// Formatos en español de Colombia y hora de Bogotá.
const ZONA_HORARIA = "America/Bogota";

const entero = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 1 });

export const n = (v: number | null | undefined) => (v == null ? "—" : entero.format(v));
export const n1 = (v: number | null | undefined) => (v == null ? "—" : decimal.format(v));

export function kg(v: number) {
  return v >= 1000 ? `${decimal.format(v / 1000)} t` : `${entero.format(v)} kg`;
}

export function fechaHora(v: string | Date | null | undefined) {
  if (!v) return "—";
  return new Intl.DateTimeFormat("es-CO", {
    timeZone: ZONA_HORARIA, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(new Date(v));
}

/** Fechas tipo "2026-12-03" (sin hora) */
export function fecha(v: string | null | undefined) {
  if (!v) return "—";
  const [a, m, d] = v.split("-").map(Number);
  return new Intl.DateTimeFormat("es-CO", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" })
    .format(new Date(Date.UTC(a, m - 1, d)));
}

export function hace(v: string | Date | null | undefined) {
  if (!v) return "nunca";
  const min = Math.round((Date.now() - new Date(v).getTime()) / 60000);
  if (min < 1) return "hace un momento";
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  return fechaHora(v);
}

export function temperatura(min: number | null, max: number | null) {
  const g = (v: number) => String(v).replace("-", "−"); // signo menos tipográfico
  if (min == null && max == null) return "";
  if (min == null) return `hasta ${g(max!)} °C`;
  if (max == null) return `desde ${g(min)} °C`;
  return `${g(min)} a ${g(max)} °C`;
}

// Etiquetas legibles para valores del sistema
export const ETIQUETA = {
  clase: { CONGELADO: "Congelado", REFRIGERADO: "Refrigerado", SECO: "Seco" } as Record<string, string>,
  zonaTipo: {
    CONGELADO: "Congelado", REFRIGERADO: "Refrigerado", SECO: "Seco", PROCESO: "Proceso", DESPACHO: "Despacho",
    CADUCADOS: "Caducados",
  } as Record<string, string>,
  lote: { VIGENTE: "Vigente", FEFO: "FEFO · despachar primero", CADUCADO: "Caducado" } as Record<string, string>,
  estado: { OK: "En rango", BAJO: "Bajo mínimo", AGOTADO: "Agotado", SOBRESTOCK: "Sobre máximo" } as Record<string, string>,
  severidad: { CRITICA: "Crítica", ADVERTENCIA: "Advertencia", INFO: "Informativa" } as Record<string, string>,
  alerta: {
    AGOTADO: "Agotado", STOCK_BAJO: "Bajo mínimo", SOBRESTOCK: "Sobre máximo", POR_VENCER: "Por vencer",
    FEFO: "FEFO", CADUCADO: "Caducado", ZONA_INCOMPATIBLE: "Cadena de frío",
  } as Record<string, string>,
  movimiento: { ENTRADA: "Entrada", SALIDA: "Salida", TRASLADO: "Traslado", AJUSTE: "Ajuste" } as Record<string, string>,
  unidad: { CANASTILLA: "canastillas", CAJA: "cajas", UNIDAD: "unidades", KG: "kg" } as Record<string, string>,
  actor: { USUARIO: "Persona", ROBOT: "Equipo", SISTEMA: "Sistema" } as Record<string, string>,
};

export const TONO_ESTADO: Record<string, string> = {
  OK: "correcto", BAJO: "advertencia", AGOTADO: "critico", SOBRESTOCK: "info",
};
export const TONO_SEVERIDAD: Record<string, string> = {
  CRITICA: "critico", ADVERTENCIA: "advertencia", INFO: "info",
};

export const TONO_LOTE: Record<string, string | undefined> = {
  VIGENTE: "correcto", FEFO: "advertencia", CADUCADO: "critico",
};
