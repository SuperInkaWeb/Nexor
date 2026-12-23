// Pruebas del plan de optimización (lógica pura, sin base de datos).
import { calcularPlan, type EstibaPlan, type PosicionPlan } from "../../lib/asistente/plan-bodega.ts";

let fallas = 0;
const espera = (nombre: string, ok: boolean, detalle: unknown = "") => {
  console.log(`${ok ? "ok  " : "FALLA"} ${nombre}`);
  if (!ok) { fallas++; console.log(detalle); }
};

// Bodega mínima: zona CG con 2 racks × 2 niveles × 2 posiciones, RF con 1 rack y CAD con 1 puesto de 2 estibas
const posiciones: PosicionPlan[] = [];
for (const r of [1, 2]) for (const nv of [1, 2]) for (const p of [1, 2])
  posiciones.push({ codigo: `CG-R0${r}-N${nv}-P0${p}`, zona: "CG", zona_tipo: "CONGELADO", rack: r, nivel: nv, posicion: p, capacidad: 1, estibas: 0, activo: true });
for (const nv of [1, 2]) for (const p of [1, 2])
  posiciones.push({ codigo: `RF-R01-N${nv}-P0${p}`, zona: "RF", zona_tipo: "REFRIGERADO", rack: 1, nivel: nv, posicion: p, capacidad: 1, estibas: 0, activo: true });
posiciones.push({ codigo: "CAD-P01", zona: "CAD", zona_tipo: "CADUCADOS", rack: null, nivel: null, posicion: 1, capacidad: 2, estibas: 0, activo: true });

const est = (ubicacion: string, sku: string, lote: string, o: Partial<EstibaPlan> = {}): EstibaPlan => {
  const p = posiciones.find((x) => x.codigo === ubicacion)!;
  p.estibas++;
  return { ubicacion, zona: p.zona, zona_tipo: p.zona_tipo, rack: p.rack, nivel: p.nivel, posicion: p.posicion, sku, producto: sku, lote, estiba: `E-${ubicacion}`, cantidad: 8, peso_kg: 100, estado_lote: "VIGENTE", dias_para_vencer: 200, ...o };
};
const estibas = [
  est("RF-R01-N1-P01", "RF-POL", "L-VENC", { estado_lote: "CADUCADO", dias_para_vencer: -3 }),
  est("RF-R01-N2-P01", "RF-SAL", "L-PRONTO", { estado_lote: "FEFO", dias_para_vencer: 10 }),
  est("CG-R01-N2-P01", "CG-POL", "L-PESADO", { peso_kg: 1280 }),
  est("CG-R01-N1-P01", "CG-ALA", "L-A"),
  est("CG-R02-N2-P02", "CG-ALA", "L-A"),
];
const plan = calcularPlan(estibas, posiciones, [
  { sku: "RF-POL", producto: "Pollo fresco", cantidad: 0, cantidad_caducada: 8, stock_minimo: 100, stock_maximo: 400, estado: "AGOTADO" },
  { sku: "CG-ALA", producto: "Alas", cantidad: 120, cantidad_caducada: 0, stock_minimo: 20, stock_maximo: 100, estado: "SOBRESTOCK" },
]);
const motivos = plan.traslados.map((t) => t.motivo);

espera("orden de prioridades: caducado, FEFO, peso, agrupar", JSON.stringify(motivos) === JSON.stringify(["CADUCADO", "FEFO", "PESO", "AGRUPAR"]), plan.traslados);
espera("el caducado va a CAD", plan.traslados[0].destino === "CAD-P01");
espera("FEFO baja al nivel 1 de su misma zona", /^RF-R01-N1-/.test(plan.traslados[1].destino), plan.traslados[1]);
espera("la estiba pesada baja al nivel 1", /-N1-/.test(plan.traslados[2].destino), plan.traslados[2]);
const finalAla = estibas.filter((e) => e.sku === "CG-ALA").map((e) => plan.traslados.findLast((t) => t.estiba === e.estiba)?.destino ?? e.ubicacion);
espera("el lote repartido queda en un solo rack", plan.traslados.filter((t) => t.motivo === "AGRUPAR").length === 1 && new Set(finalAla.map((c) => c.slice(0, 6))).size === 1, finalAla);
espera("ningún traslado cambia de zona térmica (salvo caducados)", plan.traslados.filter((t) => t.motivo !== "CADUCADO").every((t) => t.origen.slice(0, 2) === t.destino.slice(0, 2)));

// La lista se puede ejecutar en orden: ningún destino supera su capacidad
const ocup = new Map(posiciones.map((p) => [p.codigo, p.estibas]));
let ejecutable = true;
for (const t of plan.traslados) {
  ocup.set(t.origen, ocup.get(t.origen)! - 1);
  ocup.set(t.destino, ocup.get(t.destino)! + 1);
  if (ocup.get(t.destino)! > posiciones.find((p) => p.codigo === t.destino)!.capacidad) ejecutable = false;
}
espera("la lista es ejecutable en orden sin pasarse de capacidad", ejecutable);
espera("reponer y sobrestock", plan.reponer[0]?.sku === "RF-POL" && plan.reponer[0].sugerido === 250 && plan.sobrestock[0]?.sku === "CG-ALA", plan);

// Sin lugar en CAD el caducado queda reportado, no se inventa un destino
const lleno = posiciones.map((p) => (p.codigo === "CAD-P01" ? { ...p, estibas: 2 } : p));
const sinLugar = calcularPlan(estibas, lleno);
espera("sin espacio en CAD se reporta en sin_destino", sinLugar.sin_destino.some((s) => s.motivo === "CADUCADO") && !sinLugar.traslados.some((t) => t.motivo === "CADUCADO"), sinLugar);

console.log(fallas ? `\n${fallas} fallas` : "\nTodo correcto");
process.exit(fallas ? 1 : 0);
