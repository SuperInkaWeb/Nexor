"use client";

import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/cliente";
import type { CeldaMapa, Existencia } from "@/lib/tipos";
import {
  CADUCADOS, MUELLES, NOMBRE_ZONA, PUESTO_BRAZO, RECEPCION, ZONA_DE_CLASE, codigoEstiba, hoyISO, type EstibaInv,
} from "@/lib/simulacion";
import { Panel } from "@/components/ui";
import { Icono } from "@/components/ui/Icono";

// -----------------------------------------------------------------------------
// Formulario para escribir órdenes desde la página: nueva estiba (entrada),
// traslado y salida. Cada orden la ejecutan los robots en Unity y, si el registro
// está activo, queda en el inventario del Centro de Control.
// -----------------------------------------------------------------------------

export type ProductoCat = {
  id: number; sku: string; nombre: string; clase_temperatura: string; vida_util_dias: number | null; peso_unidad_kg: number; activo: boolean;
};

export type DatosNueva = {
  producto: ProductoCat; lote: string; produccion: string; vence: string; cantidad: number;
  recepcion: string; destino: string; estiba: string;
};

type Pestana = "nueva" | "traslado" | "salida";

type Props = {
  lista: boolean;
  registrar: boolean;
  estibas: EstibaInv[];
  existencias: Existencia[];
  /** Códigos de estiba que ya están en una orden en curso. */
  enOrden: Set<string>;
  /** Ubicaciones apartadas por órdenes en curso. */
  apartadas: Set<string>;
  onNueva: (d: DatosNueva) => Promise<string | null>;
  onTraslado: (e: EstibaInv, destino: string) => void;
  onSalidaPlan: (sku: string, cantidad: number, muelle: string, conSalida: boolean) => Promise<string | null>;
  onSalidaEstiba: (e: EstibaInv, muelle: string, conSalida: boolean) => void;
  onPrueba: (tipo: "NUEVA" | "TRASLADO" | "ORGANIZAR" | "DESPACHAR") => void;
};

/** Posiciones de rack libres de una zona según el mapa del Centro de Control. */
function useLibresZona(zona: string, ocupadas: Set<string>, version: number) {
  const [celdas, setCeldas] = useState<CeldaMapa[]>([]);
  useEffect(() => {
    if (!zona) { setCeldas([]); return; }
    let vigente = true;
    api<CeldaMapa[]>("GET", `/api/v1/zonas/${zona}/mapa`)
      .then((c) => vigente && setCeldas(c))
      .catch(() => vigente && setCeldas([]));
    return () => { vigente = false; };
  }, [zona, version]);
  return useMemo(
    () => celdas
      .filter((c) => c.activo && c.rack != null && c.estibas === 0 && !ocupadas.has(c.codigo))
      // Primero la posición más cercana a la puerta y el nivel más bajo (igual que la simulación)
      .sort((a, b) => (a.posicion! - b.posicion!) || (a.nivel! - b.nivel!) || (a.rack! - b.rack!)),
    [celdas, ocupadas],
  );
}

export function FormOrdenes(p: Props) {
  const [pestana, setPestana] = useState<Pestana>("nueva");
  const [aviso, setAviso] = useState<{ tono: string; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);

  // Ubicaciones ocupadas: lo que dice el inventario + lo que ya apartaron las órdenes en curso
  const ocupadas = useMemo(() => {
    const s = new Set(p.existencias.map((f) => f.ubicacion));
    for (const a of p.apartadas) s.add(a);
    return s;
  }, [p.existencias, p.apartadas]);
  const version = p.existencias.length;

  // ------------------------------ Nueva estiba ------------------------------
  const [productos, setProductos] = useState<ProductoCat[]>([]);
  const [skuNuevo, setSkuNuevo] = useState("");
  const [lote, setLote] = useState("");
  const [produccion, setProduccion] = useState(hoyISO());
  const [vence, setVence] = useState("");
  const [cantNueva, setCantNueva] = useState(8);
  const [recepcion, setRecepcion] = useState("");
  const [guardar, setGuardar] = useState(true);
  const [destNuevo, setDestNuevo] = useState("");

  useEffect(() => {
    api<ProductoCat[]>("GET", "/api/v1/productos").then((l) => setProductos(l.filter((x) => x.activo !== false))).catch(() => setProductos([]));
  }, []);

  const producto = productos.find((x) => x.sku === skuNuevo) ?? null;
  const zonaNueva = producto ? ZONA_DE_CLASE[producto.clase_temperatura] ?? "SC" : "";
  const libresNueva = useLibresZona(guardar ? zonaNueva : "", ocupadas, version);
  const recepcionesLibres = RECEPCION.filter((c) => !ocupadas.has(c));

  useEffect(() => {
    if (!producto) return;
    const d = new Date();
    setLote(`L${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}-${producto.sku.slice(-3)}`);
    // Puesto del brazo de su zona, o el primero libre
    const preferido = PUESTO_BRAZO[ZONA_DE_CLASE[producto.clase_temperatura] ?? ""];
    setRecepcion(preferido && !ocupadas.has(preferido) ? preferido : recepcionesLibres[0] ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skuNuevo]);
  useEffect(() => {
    setDestNuevo((actual) => (libresNueva.some((c) => c.codigo === actual) ? actual : libresNueva[0]?.codigo ?? ""));
  }, [libresNueva]);

  const necesitaVence = producto != null && !producto.vida_util_dias;

  async function enviarNueva() {
    if (!producto) return;
    if (!recepcion) { setAviso({ tono: "advertencia", texto: "No hay puestos de recepción libres." }); return; }
    if (necesitaVence && !vence) { setAviso({ tono: "advertencia", texto: "Este producto no tiene vida útil configurada: indica la fecha de vencimiento." }); return; }
    if (guardar && !destNuevo) { setAviso({ tono: "advertencia", texto: `No hay posiciones libres en ${NOMBRE_ZONA[zonaNueva]}.` }); return; }
    setOcupado(true);
    setAviso(null);
    const error = await p.onNueva({
      producto, lote: lote.trim(), produccion, vence, cantidad: cantNueva, recepcion, destino: guardar ? destNuevo : "", estiba: codigoEstiba(),
    });
    setOcupado(false);
    setAviso(error ? { tono: "critico", texto: error } : {
      tono: "correcto",
      texto: `Estiba enviada a ${recepcion}` + (guardar ? `; el AMR y el AGV la llevarán a ${destNuevo}.` : "."),
    });
  }

  // -------------------------------- Traslado --------------------------------
  const movibles = p.estibas.filter((e) => !["DSP"].includes(e.zona) && !p.enOrden.has(e.codigoReal || e.codigo));
  const [claveTraslado, setClaveTraslado] = useState("");
  const [tipoDestino, setTipoDestino] = useState<"RACK" | "REC" | "CAD">("RACK");
  const [zonaTraslado, setZonaTraslado] = useState("CG");
  const [destTraslado, setDestTraslado] = useState("");
  const estibaTraslado = movibles.find((e) => e.clave === claveTraslado) ?? null;
  const libresTraslado = useLibresZona(tipoDestino === "RACK" ? zonaTraslado : "", ocupadas, version);
  const opcionesTraslado = tipoDestino === "RACK"
    ? libresTraslado.map((c) => c.codigo)
    : (tipoDestino === "REC" ? RECEPCION : CADUCADOS).filter((c) => !ocupadas.has(c));

  useEffect(() => {
    if (!estibaTraslado) return;
    // Sugerencia: caducadas al puesto de caducados; en recepción, a su zona
    if (estibaTraslado.estado === "CADUCADO") setTipoDestino("CAD");
    else { setTipoDestino("RACK"); setZonaTraslado(estibaTraslado.zonaDestino); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [claveTraslado]);
  useEffect(() => {
    setDestTraslado((actual) => (opcionesTraslado.includes(actual) ? actual : opcionesTraslado[0] ?? ""));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opcionesTraslado.join("|")]);

  function enviarTraslado() {
    if (!estibaTraslado || !destTraslado) return;
    if (estibaTraslado.estado === "CADUCADO" && tipoDestino === "RACK") {
      setAviso({ tono: "advertencia", texto: "La estiba está caducada: solo puede ir al puesto de caducados." });
      return;
    }
    p.onTraslado(estibaTraslado, destTraslado);
    setAviso({ tono: "correcto", texto: `Traslado de ${estibaTraslado.codigo}: ${estibaTraslado.ubicacion} → ${destTraslado}.` });
    setClaveTraslado("");
  }

  // --------------------------------- Salida ---------------------------------
  const [modoSalida, setModoSalida] = useState<"producto" | "estiba">("producto");
  const [skuSalida, setSkuSalida] = useState("");
  const [cantSalida, setCantSalida] = useState(0);
  const [claveSalida, setClaveSalida] = useState("");
  const [muelle, setMuelle] = useState(MUELLES[0]);
  const [conSalida, setConSalida] = useState(true);
  const enRacks = p.estibas.filter((e) => ["CG", "RF", "SC"].includes(e.zona) && e.estado !== "CADUCADO" && !p.enOrden.has(e.codigoReal || e.codigo));
  const despachables = useMemo(() => {
    const porSku = new Map<string, { sku: string; producto: string; cantidad: number }>();
    for (const f of p.existencias) {
      if (!["CG", "RF", "SC"].includes(f.zona_codigo) || f.estado_lote === "CADUCADO") continue;
      const x = porSku.get(f.sku) ?? { sku: f.sku, producto: f.producto, cantidad: 0 };
      x.cantidad += f.cantidad;
      porSku.set(f.sku, x);
    }
    return [...porSku.values()].sort((a, b) => a.sku.localeCompare(b.sku));
  }, [p.existencias]);
  useEffect(() => {
    const x = despachables.find((d) => d.sku === skuSalida);
    if (x) setCantSalida(x.cantidad);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skuSalida]);

  async function enviarSalida() {
    setAviso(null);
    if (modoSalida === "estiba") {
      const e = enRacks.find((x) => x.clave === claveSalida);
      if (!e) return;
      p.onSalidaEstiba(e, muelle, conSalida);
      setAviso({ tono: "correcto", texto: `Salida de ${e.codigo} por el ${muelle}.` });
      setClaveSalida("");
      return;
    }
    if (!skuSalida || cantSalida <= 0) return;
    setOcupado(true);
    const r = await p.onSalidaPlan(skuSalida, cantSalida, muelle, conSalida);
    setOcupado(false);
    if (r) setAviso({ tono: r.startsWith("Plan") ? "correcto" : "critico", texto: r });
  }

  // ---------------------------------- Vista ---------------------------------
  const deshabilitado = !p.lista || ocupado;
  return (
    <Panel titulo="Nueva orden" icono="movimientos">
      <div className="sim-pestanas" role="tablist">
        {([["nueva", "Nueva estiba"], ["traslado", "Traslado"], ["salida", "Salida"]] as const).map(([k, t]) => (
          <button key={k} role="tab" aria-selected={pestana === k} data-activo={pestana === k} onClick={() => { setPestana(k); setAviso(null); }}>{t}</button>
        ))}
      </div>

      {aviso && <div className="aviso" data-tono={aviso.tono} role="status" style={{ marginTop: 10 }}>{aviso.texto}</div>}

      {pestana === "nueva" && (
        <div className="sim-form">
          <p className="secundario chico">
            Entrada de una estiba desde empaque. El brazo la arma en su puesto de recepción y, si eliges guardarla,
            el AMR la pasa por la estación de inventario y el AGV la sube al rack.
          </p>
          <label className="campo">
            <span>Producto</span>
            <select value={skuNuevo} onChange={(e) => setSkuNuevo(e.target.value)} disabled={deshabilitado}>
              <option value="">{productos.length ? "Elige un producto" : "Cargando catálogo…"}</option>
              {productos.map((x) => <option key={x.sku} value={x.sku}>{x.sku} · {x.nombre}</option>)}
            </select>
          </label>
          {producto && (
            <>
              <div className="sim-dos">
                <label className="campo"><span>Lote</span><input value={lote} onChange={(e) => setLote(e.target.value)} maxLength={60} /></label>
                <label className="campo"><span>Cantidad</span><input type="number" min={1} value={cantNueva} onChange={(e) => setCantNueva(Number(e.target.value))} /></label>
              </div>
              <div className="sim-dos">
                <label className="campo"><span>Producción</span><input type="date" value={produccion} onChange={(e) => setProduccion(e.target.value)} /></label>
                <label className="campo">
                  <span>Vencimiento{necesitaVence ? "" : " (opcional)"}</span>
                  <input type="date" value={vence} onChange={(e) => setVence(e.target.value)} />
                </label>
              </div>
              {!necesitaVence && !vence && <span className="campo-ayuda">Si lo dejas vacío: producción + {producto.vida_util_dias} días de vida útil.</span>}
              <label className="campo">
                <span>Puesto de recepción</span>
                <select value={recepcion} onChange={(e) => setRecepcion(e.target.value)}>
                  {recepcionesLibres.length === 0 && <option value="">Sin puestos libres</option>}
                  {recepcionesLibres.map((c) => <option key={c} value={c}>{c}{Object.values(PUESTO_BRAZO).includes(c) ? " · puesto del brazo" : " · espera"}</option>)}
                </select>
              </label>
              <label className="sim-control">
                <input type="checkbox" checked={guardar} onChange={(e) => setGuardar(e.target.checked)} />
                Guardarla en {NOMBRE_ZONA[zonaNueva]} al llegar
              </label>
              {guardar && (
                <label className="campo">
                  <span>Posición en {NOMBRE_ZONA[zonaNueva]}</span>
                  <select value={destNuevo} onChange={(e) => setDestNuevo(e.target.value)}>
                    {libresNueva.length === 0 && <option value="">Sin posiciones libres</option>}
                    {libresNueva.slice(0, 60).map((c) => <option key={c.codigo} value={c.codigo}>{c.codigo}</option>)}
                  </select>
                </label>
              )}
            </>
          )}
          <button className="boton" disabled={deshabilitado || !producto || !lote.trim() || cantNueva <= 0} onClick={enviarNueva}>
            <Icono nombre="entrada" tamano={16} />{ocupado ? "Registrando…" : "Crear estiba"}
          </button>
        </div>
      )}

      {pestana === "traslado" && (
        <div className="sim-form">
          <p className="secundario chico">
            Mueve una estiba entre racks, a otro cuarto, a recepción o al puesto de caducados. Dentro del mismo cuarto lo hace
            solo el AGV; entre cuartos, AGV → AMR → AGV.
          </p>
          <label className="campo">
            <span>Estiba</span>
            <select value={claveTraslado} onChange={(e) => setClaveTraslado(e.target.value)} disabled={deshabilitado}>
              <option value="">{movibles.length ? "Elige una estiba" : "No hay estibas"}</option>
              {movibles.map((e) => (
                <option key={e.clave} value={e.clave}>
                  {e.ubicacion} · {e.codigo} · {e.sku} ({e.cantidad}){e.estado === "CADUCADO" ? " · caducada" : e.estado === "FEFO" ? " · FEFO" : ""}
                </option>
              ))}
            </select>
          </label>
          {estibaTraslado && (
            <>
              <div className="sim-dos">
                <label className="campo">
                  <span>Destino</span>
                  <select value={tipoDestino} onChange={(e) => setTipoDestino(e.target.value as "RACK" | "REC" | "CAD")}>
                    <option value="RACK">Rack</option>
                    <option value="REC">Recepción</option>
                    <option value="CAD">Puesto de caducados</option>
                  </select>
                </label>
                {tipoDestino === "RACK" && (
                  <label className="campo">
                    <span>Cuarto</span>
                    <select value={zonaTraslado} onChange={(e) => setZonaTraslado(e.target.value)}>
                      {["CG", "RF", "SC"].map((z) => <option key={z} value={z}>{NOMBRE_ZONA[z]}</option>)}
                    </select>
                  </label>
                )}
              </div>
              <label className="campo">
                <span>Ubicación destino</span>
                <select value={destTraslado} onChange={(e) => setDestTraslado(e.target.value)}>
                  {opcionesTraslado.length === 0 && <option value="">Sin ubicaciones libres</option>}
                  {opcionesTraslado.slice(0, 60).map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              {tipoDestino === "RACK" && zonaTraslado !== estibaTraslado.zonaDestino && (
                <span className="campo-ayuda" style={{ color: "var(--advertencia)" }}>
                  Ojo: el producto es de {NOMBRE_ZONA[estibaTraslado.zonaDestino]} y lo vas a dejar en {NOMBRE_ZONA[zonaTraslado]}.
                </span>
              )}
            </>
          )}
          <button className="boton" disabled={deshabilitado || !estibaTraslado || !destTraslado} onClick={enviarTraslado}>
            <Icono nombre="traslado" tamano={16} />Trasladar
          </button>
        </div>
      )}

      {pestana === "salida" && (
        <div className="sim-form">
          <p className="secundario chico">
            El AGV saca la estiba del rack y la deja en el soporte de despacho; el AMR la lleva al muelle y sube al camión.
          </p>
          <div className="sim-dos">
            <label className="campo">
              <span>Elegir por</span>
              <select value={modoSalida} onChange={(e) => setModoSalida(e.target.value as "producto" | "estiba")}>
                <option value="producto">Producto (plan FEFO/FIFO)</option>
                <option value="estiba">Estiba</option>
              </select>
            </label>
            <label className="campo">
              <span>Muelle</span>
              <select value={muelle} onChange={(e) => setMuelle(e.target.value)}>
                {MUELLES.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </label>
          </div>
          {modoSalida === "producto" ? (
            <div className="sim-dos">
              <label className="campo">
                <span>Producto</span>
                <select value={skuSalida} onChange={(e) => setSkuSalida(e.target.value)} disabled={deshabilitado}>
                  <option value="">{despachables.length ? "Elige un producto" : "No hay stock en racks"}</option>
                  {despachables.map((x) => <option key={x.sku} value={x.sku}>{x.sku} · {x.producto} ({x.cantidad})</option>)}
                </select>
              </label>
              <label className="campo">
                <span>Cantidad</span>
                <input type="number" min={1} value={cantSalida || ""} onChange={(e) => setCantSalida(Number(e.target.value))} disabled={!skuSalida} />
              </label>
            </div>
          ) : (
            <label className="campo">
              <span>Estiba</span>
              <select value={claveSalida} onChange={(e) => setClaveSalida(e.target.value)} disabled={deshabilitado}>
                <option value="">{enRacks.length ? "Elige una estiba" : "No hay estibas en racks"}</option>
                {enRacks.map((e) => <option key={e.clave} value={e.clave}>{e.ubicacion} · {e.codigo} · {e.sku} ({e.cantidad})</option>)}
              </select>
            </label>
          )}
          <label className="sim-control">
            <input type="checkbox" checked={conSalida} onChange={(e) => setConSalida(e.target.checked)} />
            Registrar también la SALIDA (sale del inventario al subir al camión)
          </label>
          <button className="boton" disabled={deshabilitado || (modoSalida === "producto" ? !skuSalida || cantSalida <= 0 : !claveSalida)} onClick={enviarSalida}>
            <Icono nombre="camion" tamano={16} />{ocupado ? "Calculando…" : "Despachar"}
          </button>
        </div>
      )}

      {!p.registrar && (
        <p className="chico" style={{ marginTop: 10, color: "var(--advertencia)" }}>
          Modo práctica: los robots se mueven, pero el inventario no cambia y la página deja de coincidir con Unity.
        </p>
      )}

      <div className="sim-demo">
        <span className="chico secundario">Pruebas sin datos reales:</span>
        <button className="boton" data-variante="secundario" disabled={!p.lista} onClick={() => p.onPrueba("NUEVA")}>Nueva</button>
        <button className="boton" data-variante="secundario" disabled={!p.lista} onClick={() => p.onPrueba("TRASLADO")}>Traslado</button>
        <button className="boton" data-variante="secundario" disabled={!p.lista} onClick={() => p.onPrueba("DESPACHAR")}>Despacho</button>
      </div>
    </Panel>
  );
}
