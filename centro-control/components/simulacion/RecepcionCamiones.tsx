"use client";

import { useState } from "react";
import type { OcupacionZona } from "@/lib/tipos";
import { NOMBRE_ZONA, hoyISO } from "@/lib/simulacion";
import {
  CAPACIDAD_CAMION, EN_PROCESO, NOMBRE_FASE, TONO_FASE, ZONAS_RACK, cronograma, totalMezcla,
  type CamionProgramado, type ZonaRack,
} from "@/lib/recepcion";
import { Insignia, Panel } from "@/components/ui";
import { Icono } from "@/components/ui/Icono";

// -----------------------------------------------------------------------------
// Programación de camiones de recepción (muelle 4) y su avance en la simulación.
// -----------------------------------------------------------------------------

type Props = {
  lista: boolean;
  registrar: boolean;
  camiones: CamionProgramado[];
  zonas: OcupacionZona[];
  onProgramar: (fecha: string, hora: string, placa: string, proveedor: string, mezcla: Record<ZonaRack, number>) => string | null;
  onIniciar: (id: string) => Promise<string | null>;
  onQuitar: (id: string) => void;
  onDiaEjemplo: (fecha: string) => void;
  onLlegaAhora: (cantidad: number) => Promise<string | null>;
  onVer: () => void;
};

function Barra({ valor, total, color, texto }: { valor: number; total: number; color: string; texto: string }) {
  const pct = total ? Math.min(100, Math.round((100 * valor) / total)) : 0;
  return (
    <div className="sim-avance">
      <span className="chico">{texto}</span>
      <div className="sim-barra"><span style={{ width: `${pct}%`, background: color }} /></div>
      <span className="chico num">{valor}/{total}</span>
    </div>
  );
}

export function RecepcionCamiones(p: Props) {
  const [fecha, setFecha] = useState(hoyISO());
  const [formulario, setFormulario] = useState(false);
  const [hora, setHora] = useState("15:00");
  const [placa, setPlaca] = useState("");
  const [proveedor, setProveedor] = useState("");
  const [mezcla, setMezcla] = useState<Record<ZonaRack, number>>({ CG: 11, RF: 11, SC: 11 });
  const [aviso, setAviso] = useState<{ tono: string; texto: string } | null>(null);
  const [enviando, setEnviando] = useState("");
  const [cantidadAhora, setCantidadAhora] = useState(33);

  async function llegaAhora() {
    setEnviando("ahora");
    setAviso(null);
    const error = await p.onLlegaAhora(cantidadAhora);
    setEnviando("");
    setAviso(error
      ? { tono: "critico", texto: error }
      : { tono: "correcto", texto: `Llegó un camión con ${cantidadAhora} estibas: míralo en el muelle 4.` });
    if (!error) setFecha(hoyISO());
  }

  const delDia = p.camiones.filter((c) => c.fecha === fecha).sort((a, b) => a.hora.localeCompare(b.hora));
  const total = totalMezcla(mezcla);

  // Cupo: posiciones libres en el Centro de Control menos lo que traen los camiones que aún no se registran
  const libres: Record<string, number> = {};
  for (const z of ZONAS_RACK) {
    const oz = p.zonas.find((x) => x.codigo === z);
    libres[z] = oz ? oz.ubicaciones - oz.ocupadas : 0;
  }
  const pendientes: Record<string, number> = { CG: 0, RF: 0, SC: 0 };
  for (const c of p.camiones)
    if (c.fase !== "COMPLETO" && c.fase !== "RECHAZADO")
      for (const z of ZONAS_RACK) pendientes[z] += Math.max(0, (c.mezcla[z] ?? 0) - c.estibas.filter((e) => e.zona === z && c.registradas.includes(e.codigo)).length);

  function programar() {
    const error = p.onProgramar(fecha, hora, placa.trim() || "SIN-PLACA", proveedor.trim() || "Proveedor", mezcla);
    setAviso(error ? { tono: "critico", texto: error } : { tono: "correcto", texto: `Camión programado a las ${hora}.` });
    if (!error) setFormulario(false);
  }

  async function iniciar(c: CamionProgramado) {
    setEnviando(c.id);
    setAviso(null);
    const error = await p.onIniciar(c.id);
    setEnviando("");
    if (error) setAviso({ tono: "critico", texto: error });
    else p.onVer();
  }

  return (
    <Panel titulo="Recepción de camiones · muelle 4" icono="camion"
      extra={<input type="date" className="sim-fecha" value={fecha} onChange={(e) => setFecha(e.target.value)} aria-label="Fecha" />}>
      <p className="secundario chico">
        El AGV de muelle descarga el furgón, el pórtico RFID y la cámara de la puerta leen cada estiba, la báscula del puesto de
        entrada la pesa y AMR-03/04 con el AGV del cuarto la guardan. {p.registrar
          ? "Cada estiba guardada queda como ENTRADA en el inventario."
          : "Modo práctica: no se registra en el inventario."}
      </p>

      <div className="sim-llega">
        <button className="boton sim-boton-camion" disabled={!p.lista || enviando === "ahora"} onClick={llegaAhora}>
          <Icono nombre="camion" tamano={18} />{enviando === "ahora" ? "Enviando camión…" : "Llega un camión ahora"}
        </button>
        <label className="chico">
          con{" "}
          <select value={cantidadAhora} onChange={(e) => setCantidadAhora(Number(e.target.value))} aria-label="Estibas del camión">
            {[6, 12, 24, 33].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>{" "}
          estibas
        </label>
        {!p.lista && <span className="chico secundario">Espera a que cargue la simulación.</span>}
      </div>

      <div className="sim-cupo">
        {ZONAS_RACK.map((z) => (
          <span key={z} className="chico" data-justo={pendientes[z] > libres[z]}>
            <strong>{NOMBRE_ZONA[z]}</strong> {libres[z]} libres · {pendientes[z]} por llegar
          </span>
        ))}
      </div>

      {aviso && <div className="aviso" data-tono={aviso.tono} role="status" style={{ marginTop: 10 }}>{aviso.texto}</div>}

      {delDia.length === 0 ? (
        <div className="sim-vacio-camiones">
          <p className="secundario chico">No hay camiones programados para este día.</p>
          <button className="boton" data-variante="secundario" onClick={() => p.onDiaEjemplo(fecha)}>
            Programar los 2 camiones (09:00 y 13:00)
          </button>
        </div>
      ) : (
        <ul className="sim-camiones">
          {delDia.map((c) => {
            const n = c.estibas.length || totalMezcla(c.mezcla);
            const plan = cronograma(c.hora, n);
            const enProceso = EN_PROCESO.includes(c.fase);
            const faltan = c.estibas.filter((e) => !c.registradas.includes(e.codigo)).length;
            return (
              <li key={c.id} data-fase={c.fase}>
                <div className="fila" style={{ justifyContent: "space-between" }}>
                  <strong><Icono nombre="camion" tamano={15} /> {c.hora} · {c.placa}</strong>
                  <Insignia tono={TONO_FASE[c.fase]}>{NOMBRE_FASE[c.fase]}</Insignia>
                </div>
                <div className="chico secundario">{c.proveedor} · <span className="codigo">{c.id}</span></div>
                <div className="chico">
                  {n} estibas: {ZONAS_RACK.filter((z) => c.mezcla[z]).map((z) => `${c.mezcla[z]} ${NOMBRE_ZONA[z].toLowerCase()}`).join(" · ")}
                </div>
                {c.productos?.length ? (
                  <div className="chico secundario">{c.productos.map((l) => `${l.producto || l.sku} ×${l.estibas}`).join(" · ")}</div>
                ) : null}
                <div className="sim-plan chico">
                  <span>Llega <strong>{plan.llegada}</strong></span>
                  <span>Descarga <strong>{plan.inicioDescarga}–{plan.finDescarga}</strong></span>
                  <span>Guardado ≈ <strong>{plan.finGuardado}</strong></span>
                  <span>Cierre <strong>{plan.cierre}</strong></span>
                </div>

                {c.fase !== "PROGRAMADO" && (
                  <div className="sim-avances">
                    <Barra texto="Leídas (RFID)" valor={c.leidas} total={n} color="#00B0F0" />
                    <Barra texto="Descargadas" valor={c.descargadas} total={n} color="#7030A0" />
                    <Barra texto="Guardadas" valor={c.guardadas} total={n} color="#2DB37A" />
                    {p.registrar && <Barra texto="En inventario" valor={c.registradas.length} total={n} color="#0b2533" />}
                  </div>
                )}
                {c.mensaje && <div className="chico secundario">{c.mensaje}</div>}
                {c.lecturas.length > 0 && (
                  <div className="chico sim-lecturas">
                    {c.lecturas.slice(0, 3).map((l) => (
                      <span key={l.codigo}><span className="codigo">{l.codigo}</span> {l.sku} · {Math.round(l.peso)} kg · {l.temperatura.toFixed(1)} °C</span>
                    ))}
                  </div>
                )}
                {c.errores > 0 && <div className="chico" data-tono="critico">{c.errores} estibas no se pudieron registrar (revisa la bitácora).</div>}

                <div className="fila" style={{ gap: 6, marginTop: 4 }}>
                  {(c.fase === "PROGRAMADO" || c.fase === "RECHAZADO" || c.fase === "INTERRUMPIDO") && (
                    <button className="boton" disabled={!p.lista || enviando === c.id} onClick={() => iniciar(c)}>
                      {c.fase === "INTERRUMPIDO" ? `Reanudar (${faltan} estibas)` : "Llegó: iniciar descarga"}
                    </button>
                  )}
                  {enProceso && <button className="boton" data-variante="secundario" disabled={!p.lista} onClick={p.onVer}>Ver el muelle 4</button>}
                  {!enProceso && c.fase !== "COMPLETO" && (
                    <button className="boton" data-variante="secundario" onClick={() => p.onQuitar(c.id)}>Quitar</button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {formulario ? (
        <div className="sim-form" style={{ marginTop: 10 }}>
          <div className="sim-dos">
            <label className="campo"><span>Hora de llegada</span><input type="time" value={hora} onChange={(e) => setHora(e.target.value)} /></label>
            <label className="campo"><span>Placa</span><input value={placa} onChange={(e) => setPlaca(e.target.value.toUpperCase())} maxLength={12} placeholder="TRK-103" /></label>
          </div>
          <label className="campo"><span>Proveedor</span><input value={proveedor} onChange={(e) => setProveedor(e.target.value)} maxLength={60} /></label>
          <div className="sim-tres">
            {ZONAS_RACK.map((z) => (
              <label key={z} className="campo">
                <span>{NOMBRE_ZONA[z]}</span>
                <input type="number" min={0} max={CAPACIDAD_CAMION} value={mezcla[z]}
                  onChange={(e) => setMezcla({ ...mezcla, [z]: Math.max(0, Number(e.target.value) || 0) })} />
              </label>
            ))}
          </div>
          <span className="campo-ayuda" style={total > CAPACIDAD_CAMION ? { color: "var(--critico)" } : undefined}>
            {total} de {CAPACIDAD_CAMION} estibas (furgón de 13,6 m: 3 en fondo × 11 filas)
          </span>
          <div className="fila" style={{ gap: 6 }}>
            <button className="boton" disabled={total === 0 || total > CAPACIDAD_CAMION} onClick={programar}>Programar</button>
            <button className="boton" data-variante="secundario" onClick={() => setFormulario(false)}>Cancelar</button>
          </div>
        </div>
      ) : (
        <button className="boton" data-variante="secundario" style={{ marginTop: 10 }} onClick={() => setFormulario(true)}>
          <Icono nombre="mas" tamano={16} />Programar otro camión
        </button>
      )}
      {!formulario && (
        <p className="chico secundario" style={{ marginTop: 6 }}>
          Para indicar los productos que trae cada camión, prográmalo en <a href="/camiones">Operación › Programar camiones</a>.
        </p>
      )}
    </Panel>
  );
}
