// Plan de optimización de la bodega por espacio y por tipo de producto.
//
// Es lógica pura (sin base de datos) para poder probarla: recibe las estibas y
// las posiciones de la empresa y devuelve una lista ORDENADA de traslados que
// se puede ejecutar tal cual, porque simula la ocupación después de cada uno
// (ningún destino está lleno en el momento de su traslado).
//
// Prioridades, en este orden:
//   1. CADUCADO   — todo lote vencido fuera del puesto de caducados va a CAD.
//   2. FEFO       — lo que vence pronto baja al nivel 1, para despacharlo primero.
//   3. PESO       — una estiba de más de PESO_ALTO_KG por encima del nivel 1 baja al nivel 1.
//   4. AGRUPAR    — las estibas de un mismo lote repartidas en varios racks
//                   se juntan en un solo rack, en los niveles más bajos libres.
// Nunca cambia un producto de zona térmica: cada traslado de 2 a 4 queda en la misma zona.

export const PESO_ALTO_KG = 1000; // por encima de esto, la estiba va en el nivel 1
const ZONAS_RACK = new Set(["CONGELADO", "REFRIGERADO", "SECO"]);

export type EstibaPlan = {
  ubicacion: string;
  zona: string;        // código de zona (CG, RF…)
  zona_tipo: string;   // CONGELADO, REFRIGERADO, SECO, CADUCADOS…
  rack: number | null;
  nivel: number | null;
  posicion: number | null;
  sku: string;
  producto: string;
  lote: string;
  estiba: string;
  cantidad: number;
  peso_kg: number;
  estado_lote: string; // VIGENTE, FEFO, CADUCADO
  dias_para_vencer: number;
};

export type PosicionPlan = {
  codigo: string;
  zona: string;
  zona_tipo: string;
  rack: number | null;
  nivel: number | null;
  posicion: number | null;
  capacidad: number;
  estibas: number; // estibas que tiene hoy
  activo: boolean;
};

export type StockPlan = {
  sku: string;
  producto: string;
  cantidad: number; // vigente (sin caducados)
  cantidad_caducada: number;
  stock_minimo: number;
  stock_maximo: number | null;
  estado: string;   // OK, BAJO, AGOTADO, SOBRESTOCK
};

export type Motivo = "CADUCADO" | "FEFO" | "PESO" | "AGRUPAR";

export type Traslado = {
  orden: number;
  motivo: Motivo;
  sku: string;
  producto: string;
  lote: string;
  estiba: string;
  cantidad: number;
  peso_kg: number;
  origen: string;
  destino: string;
  porque: string;
};

export type OcupacionPlan = { zona: string; zona_tipo: string; posiciones: number; capacidad: number; estibas: number; uso: number };

export type Reponer = { sku: string; producto: string; vigente: number; minimo: number; maximo: number | null; estado: string; sugerido: number };

export type PlanBodega = {
  traslados: Traslado[];
  ocupacion: OcupacionPlan[];
  reponer: Reponer[];
  sobrestock: Reponer[];
  /** Lotes repartidos en más de un rack antes del plan. */
  lotes_repartidos: number;
  /** Estibas de un lote que podrían juntarse en una sola si se reestiban físicamente. */
  posiciones_reestibando: number;
  caducados_en_cad: { estibas: number; unidades: number };
  sin_destino: { sku: string; lote: string; origen: string; motivo: Motivo }[];
};

export function calcularPlan(estibas: EstibaPlan[], posiciones: PosicionPlan[], stock: StockPlan[] = []): PlanBodega {
  const pos = new Map(posiciones.map((p) => [p.codigo, { ...p }]));
  const libre = (c: string) => {
    const p = pos.get(c)!;
    return p.activo ? p.capacidad - p.estibas : 0;
  };
  const traslados: Traslado[] = [];
  const sinDestino: PlanBodega["sin_destino"] = [];
  // Estado vivo de cada estiba (dónde queda después de cada traslado)
  const vivas = estibas.map((e) => ({ ...e }));

  const mover = (e: EstibaPlan, destino: string, motivo: Motivo, porque: string) => {
    const d = pos.get(destino)!;
    pos.get(e.ubicacion)!.estibas -= 1;
    d.estibas += 1;
    traslados.push({
      orden: traslados.length + 1, motivo, sku: e.sku, producto: e.producto, lote: e.lote, estiba: e.estiba,
      cantidad: e.cantidad, peso_kg: e.peso_kg, origen: e.ubicacion, destino, porque,
    });
    Object.assign(e, { ubicacion: destino, rack: d.rack, nivel: d.nivel, posicion: d.posicion, zona: d.zona, zona_tipo: d.zona_tipo });
  };

  const orden = (a: PosicionPlan, b: PosicionPlan) =>
    (a.rack ?? 0) - (b.rack ?? 0) || (a.nivel ?? 0) - (b.nivel ?? 0) || (a.posicion ?? 0) - (b.posicion ?? 0) || a.codigo.localeCompare(b.codigo);
  const libresEn = (filtro: (p: PosicionPlan) => boolean) =>
    [...pos.values()].filter((p) => filtro(p) && libre(p.codigo) > 0).sort(orden);
  const enRack = (e: EstibaPlan) => ZONAS_RACK.has(e.zona_tipo) && e.rack != null && e.nivel != null;

  // 1. Caducados fuera del puesto de caducados
  for (const e of vivas.filter((x) => x.estado_lote === "CADUCADO" && x.zona_tipo !== "CADUCADOS")) {
    const d = libresEn((p) => p.zona_tipo === "CADUCADOS")[0];
    if (!d) { sinDestino.push({ sku: e.sku, lote: e.lote, origen: e.ubicacion, motivo: "CADUCADO" }); continue; }
    mover(e, d.codigo, "CADUCADO", `vencido hace ${Math.abs(e.dias_para_vencer)} días; no puede convivir con producto vigente`);
  }

  // Nivel 1 libre en la misma zona: primero el mismo rack y la posición más cercana
  const nivel1 = (e: EstibaPlan) =>
    libresEn((p) => p.zona === e.zona && p.nivel === 1 && p.rack != null)
      .sort((a, b) => Number(a.rack !== e.rack) - Number(b.rack !== e.rack) ||
        Math.abs((a.posicion ?? 0) - (e.posicion ?? 0)) - Math.abs((b.posicion ?? 0) - (e.posicion ?? 0)))[0];

  // 2. FEFO por encima del nivel 1 (la que vence primero, primero)
  for (const e of vivas.filter((x) => x.estado_lote === "FEFO" && enRack(x) && x.nivel! > 1).sort((a, b) => a.dias_para_vencer - b.dias_para_vencer)) {
    const d = nivel1(e);
    if (!d) { sinDestino.push({ sku: e.sku, lote: e.lote, origen: e.ubicacion, motivo: "FEFO" }); continue; }
    mover(e, d.codigo, "FEFO", `vence en ${e.dias_para_vencer} días; en el nivel 1 se despacha primero`);
  }

  // 3. Estibas pesadas por encima del nivel 1 (la más pesada, primero)
  for (const e of vivas.filter((x) => x.estado_lote !== "CADUCADO" && enRack(x) && x.nivel! > 1 && x.peso_kg > PESO_ALTO_KG).sort((a, b) => b.peso_kg - a.peso_kg)) {
    const d = nivel1(e);
    if (!d) { sinDestino.push({ sku: e.sku, lote: e.lote, origen: e.ubicacion, motivo: "PESO" }); continue; }
    mover(e, d.codigo, "PESO", `pesa ${Math.round(e.peso_kg)} kg; lo pesado va en el nivel 1`);
  }

  // 4. Lotes repartidos en varios racks → un solo rack
  const grupos = new Map<string, typeof vivas>();
  for (const e of vivas.filter((x) => x.estado_lote !== "CADUCADO" && enRack(x))) {
    const k = `${e.zona}|${e.sku}|${e.lote}`;
    grupos.set(k, [...(grupos.get(k) ?? []), e]);
  }
  let lotesRepartidos = 0;
  let reestibando = 0;
  const repartidos = [...grupos.values()].filter((g) => new Set(g.map((e) => e.rack)).size > 1);
  for (const g of grupos.values()) if (g.length > 1) reestibando += g.length - 1;
  // Los lotes con más estibas primero: son los que más recorrido ahorran
  for (const g of repartidos.sort((a, b) => b.length - a.length || a[0].sku.localeCompare(b[0].sku))) {
    lotesRepartidos++;
    const zona = g[0].zona;
    const racks = [...new Set(libresEn((p) => p.zona === zona && p.rack != null).map((p) => p.rack!))];
    // Rack destino: el que necesite menos traslados y tenga lugar para todo el lote
    const candidatos = [...new Set([...g.map((e) => e.rack!), ...racks])]
      .map((r) => {
        const ya = g.filter((e) => e.rack === r).length;
        const lugar = libresEn((p) => p.zona === zona && p.rack === r).reduce((s, p) => s + libre(p.codigo), 0);
        return { r, ya, lugar, falta: g.length - ya };
      })
      .filter((c) => c.lugar >= c.falta)
      .sort((a, b) => a.falta - b.falta || b.lugar - a.lugar || a.r - b.r);
    const destino = candidatos[0];
    if (!destino) {
      for (const e of g) sinDestino.push({ sku: e.sku, lote: e.lote, origen: e.ubicacion, motivo: "AGRUPAR" });
      continue;
    }
    // Las pesadas primero, para que tomen los niveles más bajos
    for (const e of g.filter((x) => x.rack !== destino.r).sort((a, b) => b.peso_kg - a.peso_kg)) {
      const huecos = libresEn((p) => p.zona === zona && p.rack === destino.r)
        .sort((a, b) => (a.nivel ?? 0) - (b.nivel ?? 0) || (a.posicion ?? 0) - (b.posicion ?? 0));
      const d = e.peso_kg > PESO_ALTO_KG ? huecos.find((p) => p.nivel === 1) : huecos[0];
      if (!d) { sinDestino.push({ sku: e.sku, lote: e.lote, origen: e.ubicacion, motivo: "AGRUPAR" }); continue; }
      mover(e, d.codigo, "AGRUPAR", `junta las ${g.length} estibas del lote en el rack ${destino.r}`);
    }
  }

  // Ocupación final por zona (no cambia con traslados dentro de la misma zona, salvo caducados)
  const zonas = new Map<string, OcupacionPlan>();
  for (const p of pos.values()) {
    if (!p.activo) continue;
    const z = zonas.get(p.zona) ?? { zona: p.zona, zona_tipo: p.zona_tipo, posiciones: 0, capacidad: 0, estibas: 0, uso: 0 };
    z.posiciones++; z.capacidad += p.capacidad; z.estibas += p.estibas;
    zonas.set(p.zona, z);
  }
  const ocupacion = [...zonas.values()].map((z) => ({ ...z, uso: z.capacidad ? Math.round((100 * z.estibas) / z.capacidad) : 0 }));

  // Reposición: agotados y bajo mínimo; sugerido = llegar al punto medio entre mínimo y máximo
  const fila = (s: StockPlan): Reponer => {
    const meta = s.stock_maximo ? Math.round((s.stock_minimo + s.stock_maximo) / 2) : s.stock_minimo * 2;
    return { sku: s.sku, producto: s.producto, vigente: s.cantidad, minimo: s.stock_minimo, maximo: s.stock_maximo, estado: s.estado, sugerido: Math.max(meta - s.cantidad, 0) };
  };
  const reponer = stock.filter((s) => s.estado === "AGOTADO" || s.estado === "BAJO")
    .sort((a, b) => (b.stock_minimo - b.cantidad) - (a.stock_minimo - a.cantidad)).map(fila);
  const sobrestock = stock.filter((s) => s.estado === "SOBRESTOCK").map(fila);

  const enCad = vivas.filter((e) => e.zona_tipo === "CADUCADOS");
  return {
    traslados,
    ocupacion,
    reponer,
    sobrestock,
    lotes_repartidos: lotesRepartidos,
    posiciones_reestibando: reestibando,
    caducados_en_cad: { estibas: enCad.length, unidades: enCad.reduce((s, e) => s + e.cantidad, 0) },
    sin_destino: sinDestino,
  };
}
