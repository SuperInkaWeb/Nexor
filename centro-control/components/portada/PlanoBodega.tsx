"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

// Plano interactivo de la portada: una bodega de frío vista desde arriba.
// Es una demostración con datos de ejemplo (no lee la base de datos): la persona
// da una orden y ve al AMR y a los AGV mover estibas entre recepción, las zonas
// de temperatura, caducados y los muelles de despacho, con su registro.

type ZonaId = "CG" | "RF" | "SC";
type Zona = { id: ZonaId; nombre: string; temp: string; color: string; x: number; w: number; cols: number };
type Posicion = { codigo: string; zona: ZonaId; x: number; y: number; lote?: string; producto?: string; dias?: number };
type Robot = { x: number; y: number; dur: number; carga?: string };
type Evento = { id: number; hora: string; texto: string; tono?: "fefo" | "caducado" };

const ZONAS: Zona[] = [
  { id: "CG", nombre: "Congelados", temp: "−25 a −18 °C", color: "#3d6bf5", x: 190, w: 230, cols: 4 },
  { id: "RF", nombre: "Refrigerados", temp: "0 a 4 °C", color: "#0fa9a3", x: 440, w: 230, cols: 4 },
  { id: "SC", nombre: "Secos", temp: "Ambiente", color: "#c98a1c", x: 690, w: 140, cols: 2 },
];
const PRODUCTOS: Record<ZonaId, string[]> = {
  CG: ["Alas de pollo", "Nuggets", "Muslos", "Pollo entero"],
  RF: ["Pechuga fresca", "Salchicha de pollo", "Carne molida"],
  SC: ["Harina para apanar", "Empaque al vacío"],
};
const FILAS = 5;
const PASILLO_Y = 385;
const PUERTA_Y = 342;
const AMR_BASE = { x: 95, y: PASILLO_Y };
const MUELLES = [212, 246, 280, 314];
const VELOCIDAD = 300; // unidades del plano por segundo

const puertaX = (z: Zona) => z.x + z.w / 2;

/** Datos de ejemplo estables (mismo resultado en el servidor y en el navegador). */
function inventarioInicial(): Posicion[] {
  let semilla = 7;
  const azar = () => ((semilla = (semilla * 9301 + 49297) % 233280) / 233280);
  const lista: Posicion[] = [];
  for (const z of ZONAS) {
    const paso = (z.w - 30) / z.cols;
    for (let c = 0; c < z.cols; c++) {
      for (let f = 0; f < FILAS; f++) {
        const p: Posicion = {
          codigo: `${z.id}-R0${c + 1}-N1-P0${f + 1}`,
          zona: z.id,
          x: z.x + 15 + paso * c + paso / 2,
          y: 62 + f * 52,
        };
        if (azar() < 0.62) {
          p.producto = PRODUCTOS[z.id][Math.floor(azar() * PRODUCTOS[z.id].length)];
          p.lote = `L${26}${String(Math.floor(azar() * 900 + 100))}`;
          p.dias = Math.floor(azar() * 160) + 12;
        }
        lista.push(p);
      }
    }
  }
  // Casos para la demostración: dos lotes por vencer y uno caducado
  const marcar = (codigo: string, dias: number) => {
    const p = lista.find((x) => x.codigo === codigo)!;
    p.producto ??= PRODUCTOS[p.zona][0];
    p.lote ??= "L26118";
    p.dias = dias;
  };
  marcar("CG-R02-N1-P04", 21);
  marcar("RF-R03-N1-P02", 16);
  marcar("RF-R01-N1-P05", 5);
  return lista;
}

const hora = () => new Intl.DateTimeFormat("es-CO", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(new Date());

export function PlanoBodega() {
  const [posiciones, setPosiciones] = useState<Posicion[]>(inventarioInicial);
  const [amr, setAmr] = useState<Robot>({ ...AMR_BASE, dur: 0 });
  const [agvs, setAgvs] = useState<Record<ZonaId, Robot>>(() =>
    Object.fromEntries(ZONAS.map((z) => [z.id, { x: puertaX(z), y: PUERTA_Y - 22, dur: 0 }])) as Record<ZonaId, Robot>,
  );
  const [estibaSuelta, setEstibaSuelta] = useState<{ x: number; y: number; color: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  // Estibas que ya salieron: se acumulan en caducados y se ven un momento en el muelle
  const [enCaducados, setEnCaducados] = useState<string[]>([]);
  const [enMuelle, setEnMuelle] = useState<{ y: number; color: string } | null>(null);
  const [eventos, setEventos] = useState<Evento[]>([
    { id: 0, hora: "", texto: "Bodega lista. Da una orden para ver a los robots." },
  ]);
  const [zonaVista, setZonaVista] = useState<ZonaId>("CG");
  // Posición real de cada robot (el estado de React se actualiza después)
  const donde = useRef<Record<"AMR" | ZonaId, Robot>>({
    AMR: { ...AMR_BASE, dur: 0 },
    ...(Object.fromEntries(ZONAS.map((z) => [z.id, { x: puertaX(z), y: PUERTA_Y - 22, dur: 0 }])) as Record<ZonaId, Robot>),
  });
  const reducido = useRef(false);
  const contador = useRef(1);
  const vivo = useRef(true);

  useEffect(() => {
    reducido.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    vivo.current = true;
    return () => {
      vivo.current = false;
    };
  }, []);

  const anotar = useCallback((texto: string, tono?: Evento["tono"]) => {
    setEventos((es) => [{ id: contador.current++, hora: hora(), texto, tono }, ...es].slice(0, 4));
  }, []);

  const esperar = (ms: number) => new Promise((r) => setTimeout(r, reducido.current ? Math.min(ms, 80) : ms));

  /** Mueve un robot por una lista de puntos, a velocidad constante. */
  async function mover(robot: "AMR" | ZonaId, puntos: { x: number; y: number }[], carga?: string | null) {
    for (const p of puntos) {
      if (!vivo.current) return;
      const desde = donde.current[robot];
      const dur = reducido.current ? 0 : Math.round((Math.hypot(p.x - desde.x, p.y - desde.y) / VELOCIDAD) * 1000);
      const nuevo: Robot = { x: p.x, y: p.y, dur, carga: carga === undefined ? desde.carga : carga ?? undefined };
      donde.current[robot] = nuevo;
      if (robot === "AMR") setAmr(nuevo);
      else setAgvs((a) => ({ ...a, [robot]: nuevo }));
      await esperar(dur + 40);
    }
  }

  async function llegaCamion() {
    const zona = ZONAS[Math.floor(Math.random() * ZONAS.length)];
    const libre = posiciones.find((p) => p.zona === zona.id && !p.lote);
    if (!libre) {
      anotar(`${zona.nombre} está llena: no hay posición libre para recibir.`, "fefo");
      return;
    }
    const producto = PRODUCTOS[zona.id][Math.floor(Math.random() * PRODUCTOS[zona.id].length)];
    const lote = `L26${Math.floor(Math.random() * 900 + 100)}`;
    anotar(`Camión en el muelle de recepción: 1 estiba de ${producto.toLowerCase()} (lote ${lote}).`);
    setEstibaSuelta({ x: 95, y: 290, color: zona.color });
    await esperar(400);
    await mover("AMR", [{ x: 95, y: 312 }]);
    setEstibaSuelta(null);
    await mover("AMR", [{ x: 95, y: PASILLO_Y }, { x: puertaX(zona), y: PASILLO_Y }, { x: puertaX(zona), y: PUERTA_Y + 8 }], zona.color);
    anotar(`El AMR pasó la estiba por la estación de inventario y la dejó en la puerta de ${zona.nombre.toLowerCase()}.`);
    setEstibaSuelta({ x: puertaX(zona), y: PUERTA_Y + 8, color: zona.color });
    await mover("AMR", [{ x: puertaX(zona), y: PASILLO_Y }], null);
    void mover("AMR", [AMR_BASE]);
    await mover(zona.id, [{ x: puertaX(zona), y: PUERTA_Y }]);
    setEstibaSuelta(null);
    await mover(zona.id, [{ x: libre.x, y: PUERTA_Y - 22 }, { x: libre.x, y: libre.y + 18 }], zona.color);
    setPosiciones((ps) => ps.map((p) => (p.codigo === libre.codigo ? { ...p, producto, lote, dias: 120 + Math.floor(Math.random() * 60) } : p)));
    anotar(`AGV-${zona.id}-01 guardó la estiba en ${libre.codigo}.`);
    await mover(zona.id, [{ x: libre.x, y: PUERTA_Y - 22 }, { x: puertaX(zona), y: PUERTA_Y - 22 }], null);
  }

  async function sacar(origen: Posicion, destino: { x: number; y: number; nombre: string }, motivo: string, tono?: Evento["tono"]) {
    const zona = ZONAS.find((z) => z.id === origen.zona)!;
    anotar(motivo, tono);
    await mover(zona.id, [{ x: origen.x, y: PUERTA_Y - 22 }, { x: origen.x, y: origen.y + 18 }]);
    setPosiciones((ps) => ps.map((p) => (p.codigo === origen.codigo ? { codigo: p.codigo, zona: p.zona, x: p.x, y: p.y } : p)));
    await mover(zona.id, [{ x: origen.x, y: PUERTA_Y - 22 }, { x: puertaX(zona), y: PUERTA_Y - 22 }, { x: puertaX(zona), y: PUERTA_Y }], zona.color);
    setEstibaSuelta({ x: puertaX(zona), y: PUERTA_Y + 8, color: zona.color });
    void mover(zona.id, [{ x: puertaX(zona), y: PUERTA_Y - 22 }], null);
    await mover("AMR", [{ x: AMR_BASE.x, y: PASILLO_Y }, { x: puertaX(zona), y: PASILLO_Y }, { x: puertaX(zona), y: PUERTA_Y + 8 }]);
    setEstibaSuelta(null);
    await mover("AMR", [{ x: puertaX(zona), y: PASILLO_Y }, { x: 915, y: PASILLO_Y }, { x: 915, y: destino.y }], zona.color);
    anotar(`El AMR dejó la estiba de ${origen.producto?.toLowerCase()} en ${destino.nombre}.`, tono);
    if (tono === "caducado") setEnCaducados((c) => [...c, zona.color].slice(-8));
    else {
      setEnMuelle({ y: destino.y, color: zona.color });
      setTimeout(() => vivo.current && setEnMuelle(null), reducido.current ? 600 : 2600);
    }
    await mover("AMR", [{ x: 915, y: PASILLO_Y }], null);
    await mover("AMR", [AMR_BASE]);
  }

  async function despacharFefo() {
    const candidatas = posiciones.filter((p) => p.lote && (p.dias ?? 0) > 7).sort((a, b) => (a.dias ?? 0) - (b.dias ?? 0));
    const p = candidatas[0];
    if (!p) return anotar("No hay estibas disponibles para despachar.");
    const muelle = Math.floor(Math.random() * MUELLES.length);
    await sacar(
      p,
      { x: 950, y: MUELLES[muelle], nombre: `el muelle ${muelle + 1}` },
      `Despacho por FEFO: sale primero el lote ${p.lote} de ${p.producto?.toLowerCase()} (vence en ${p.dias} días), desde ${p.codigo}.`,
      "fefo",
    );
  }

  async function retirarCaducado() {
    const p = posiciones.find((x) => x.lote && (x.dias ?? 99) <= 7);
    if (!p) return anotar("No hay lotes caducados. Todo el inventario está vigente.");
    await sacar(
      p,
      { x: 915, y: 100, nombre: "el puesto de caducados" },
      `El lote ${p.lote} de ${p.producto?.toLowerCase()} vence en ${p.dias} días: no se despacha y va al puesto de caducados.`,
      "caducado",
    );
  }

  async function ejecutar(orden: () => Promise<void>) {
    if (ocupado) return;
    setOcupado(true);
    try {
      await orden();
    } finally {
      if (vivo.current) setOcupado(false);
    }
  }

  const resumen = useMemo(
    () =>
      ZONAS.map((z) => {
        const de = posiciones.filter((p) => p.zona === z.id);
        return {
          ...z,
          total: de.length,
          llenas: de.filter((p) => p.lote).length,
          porVencer: de.filter((p) => p.lote && (p.dias ?? 99) <= 30 && (p.dias ?? 0) > 7).length,
          caducadas: de.filter((p) => p.lote && (p.dias ?? 99) <= 7).length,
        };
      }),
    [posiciones],
  );
  const vista = resumen.find((z) => z.id === zonaVista)!;

  return (
    <div className="plano">
      <div className="plano-lienzo">
        <svg viewBox="0 0 1000 440" role="img" aria-labelledby="plano-titulo plano-desc">
          <title id="plano-titulo">Plano de la bodega de frío</title>
          <desc id="plano-desc">
            Vista desde arriba: recepción, congelados, refrigerados, secos, caducados y cuatro muelles de despacho, unidos por un pasillo por donde circulan los robots.
          </desc>

          {/* Edificio y pasillo con cinta de seguridad */}
          <rect x="8" y="8" width="984" height="424" rx="6" className="plano-muro" />
          <rect x="20" y="360" width="960" height="50" className="plano-pasillo" />
          <line x1="20" y1="360" x2="980" y2="360" className="plano-cinta" />
          <line x1="20" y1="410" x2="980" y2="410" className="plano-cinta" />

          {/* Recepción */}
          <g className="plano-sala">
            <rect x="20" y="20" width="150" height="330" />
            <text x="34" y="44">Recepción</text>
            <text x="34" y="62" className="plano-dato">Estación de inventario</text>
            <rect x="20" y="230" width="8" height="90" className="plano-muelle" />
            <text x="34" y="338" className="plano-dato">Muelle de entrada</text>
          </g>

          {/* Zonas de temperatura con sus racks */}
          {ZONAS.map((z) => (
            <g
              key={z.id}
              className="plano-zona"
              data-vista={zonaVista === z.id}
              tabIndex={0}
              role="button"
              aria-label={`${z.nombre}, ${z.temp}. Ver detalle`}
              onMouseEnter={() => setZonaVista(z.id)}
              onFocus={() => setZonaVista(z.id)}
              onClick={() => setZonaVista(z.id)}
              style={{ ["--zona" as string]: z.color }}
            >
              <rect x={z.x} y="20" width={z.w} height="330" className="plano-zona-fondo" />
              <rect x={z.x} y="20" width={z.w} height="6" className="plano-zona-franja" />
              <text x={z.x + 12} y="44">{z.nombre}</text>
              <text x={z.x + z.w - 12} y="44" textAnchor="end" className="plano-dato">{z.temp}</text>
              <rect x={puertaX(z) - 20} y="346" width="40" height="8" className="plano-puerta" />
            </g>
          ))}
          {posiciones.map((p) => (
            <g key={p.codigo} className="plano-pos" data-estado={!p.lote ? "libre" : (p.dias ?? 99) <= 7 ? "caducado" : (p.dias ?? 99) <= 30 ? "fefo" : "lleno"}>
              <title>{p.lote ? `${p.codigo}: ${p.producto}, lote ${p.lote}, vence en ${p.dias} días` : `${p.codigo}: libre`}</title>
              <rect
                x={p.x - 15}
                y={p.y}
                width="30"
                height="36"
                rx="3"
                style={{ ["--zona" as string]: ZONAS.find((z) => z.id === p.zona)!.color }}
              />
            </g>
          ))}

          {/* Caducados y despacho */}
          <g className="plano-sala" data-tono="caducado">
            <rect x="850" y="20" width="130" height="150" />
            <text x="864" y="44">Caducados</text>
            <text x="864" y="62" className="plano-dato">≤ 7 días</text>
          </g>
          <g className="plano-sala">
            <rect x="850" y="190" width="130" height="160" />
            <text x="864" y="212" className="plano-dato">Despacho</text>
            {MUELLES.map((y, i) => (
              <g key={y}>
                <rect x="972" y={y - 10} width="8" height="22" className="plano-muelle" />
                <text x="962" y={y + 5} textAnchor="end" className="plano-dato">M{i + 1}</text>
              </g>
            ))}
          </g>

          {/* Estibas en el puesto de caducados y en el muelle */}
          {enCaducados.map((color, i) => (
            <rect key={i} x={864 + (i % 4) * 28} y={78 + Math.floor(i / 4) * 30} width="22" height="18" rx="2" className="plano-estiba" style={{ fill: color }} />
          ))}
          {enMuelle && <rect x="934" y={enMuelle.y - 8} width="24" height="16" rx="2" className="plano-estiba plano-saliendo" style={{ fill: enMuelle.color }} />}

          {/* Estiba suelta (en recepción o en una puerta) */}
          {estibaSuelta && (
            <rect x={estibaSuelta.x - 10} y={estibaSuelta.y - 8} width="20" height="16" rx="2" className="plano-estiba" style={{ fill: estibaSuelta.color }} />
          )}

          {/* AGV de cada zona */}
          {ZONAS.map((z) => {
            const r = agvs[z.id];
            return (
              <g key={z.id} className="plano-robot" style={{ transform: `translate(${r.x}px, ${r.y}px)`, transitionDuration: `${r.dur}ms` }}>
                <rect x="-13" y="-11" width="26" height="22" rx="4" className="plano-agv" style={{ fill: z.color }} />
                <rect x="-13" y="-11" width="26" height="4" fill="#F2B705" />
                {r.carga && <rect x="-8" y="-4" width="16" height="12" rx="2" className="plano-estiba" style={{ fill: r.carga }} />}
              </g>
            );
          })}

          {/* AMR */}
          <g className="plano-robot" style={{ transform: `translate(${amr.x}px, ${amr.y}px)`, transitionDuration: `${amr.dur}ms` }}>
            <rect x="-17" y="-12" width="34" height="24" rx="5" className="plano-amr" />
            <rect x="-17" y="-12" width="34" height="5" className="plano-amr-franja" />
            {amr.carga && <rect x="-10" y="-5" width="20" height="14" rx="2" className="plano-estiba" style={{ fill: amr.carga }} />}
          </g>
        </svg>
      </div>

      <div className="plano-control">
        <div className="plano-ordenes" role="group" aria-label="Órdenes de ejemplo">
          <button type="button" onClick={() => ejecutar(llegaCamion)} disabled={ocupado}>
            Recibir un camión
          </button>
          <button type="button" onClick={() => ejecutar(despacharFefo)} disabled={ocupado}>
            Despachar por FEFO
          </button>
          <button type="button" onClick={() => ejecutar(retirarCaducado)} disabled={ocupado}>
            Retirar caducados
          </button>
        </div>

        <div className="plano-zona-detalle" style={{ ["--zona" as string]: vista.color }} aria-live="polite">
          <p className="plano-zona-nombre">{vista.nombre}</p>
          <p className="plano-zona-temp">{vista.temp}</p>
          <div className="plano-ocupacion" aria-hidden>
            <span style={{ width: `${(vista.llenas / vista.total) * 100}%` }} />
          </div>
          <p>
            {vista.llenas} de {vista.total} posiciones ocupadas
            {vista.porVencer > 0 && `, ${vista.porVencer} por vencer`}
            {vista.caducadas > 0 && `, ${vista.caducadas} caducada${vista.caducadas > 1 ? "s" : ""}`}
          </p>
        </div>

        <ol className="plano-registro" aria-live="polite" aria-label="Registro de movimientos">
          {eventos.map((e) => (
            <li key={e.id} data-tono={e.tono}>
              {e.hora && <time>{e.hora}</time>}
              <span>{e.texto}</span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
