"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ErrorCliente } from "@/lib/cliente";
import { Icono } from "@/components/ui/Icono";

type Producto = { sku: string; nombre: string };
type Lote = { codigo: string; fecha_vencimiento: string; estado_lote: string; cantidad: number };
type Existencia = {
  ubicacion: string; zona: string; estiba_codigo: string; cantidad: number; lote: string;
  estado_lote: string; orden_despacho: number | null; en_caducados: boolean;
};
type Ubicacion = { codigo: string; zona: string; zona_tipo: string; estibas: number; capacidad_estibas: number };

type Tipo = "ENTRADA" | "SALIDA" | "TRASLADO" | "AJUSTE";

const TIPOS: Array<{ id: Tipo; titulo: string; detalle: string; icono: string; color: string }> = [
  { id: "ENTRADA", titulo: "Entrada", detalle: "Llega una estiba", icono: "entrada", color: "var(--correcto)" },
  { id: "TRASLADO", titulo: "Traslado", detalle: "Cambiar de ubicación", icono: "traslado", color: "var(--primario)" },
  { id: "SALIDA", titulo: "Salida", detalle: "Despacho o retiro", icono: "salida", color: "var(--despacho)" },
  { id: "AJUSTE", titulo: "Ajuste", detalle: "Corrección por conteo", icono: "ajuste", color: "var(--advertencia)" },
];

const ESTADO_LOTE: Record<string, string> = { VIGENTE: "vigente", FEFO: "FEFO", CADUCADO: "CADUCADO" };

export type Prefill = Partial<Record<"tipo" | "sku" | "lote" | "origen" | "destino" | "estiba" | "cantidad", string>>;

export function FormMovimiento({ productos, puedeAjustar, inicial }: { productos: Producto[]; puedeAjustar: boolean; inicial: Prefill }) {
  const router = useRouter();
  const tipoInicial = (TIPOS.some((t) => t.id === inicial.tipo) ? inicial.tipo : "ENTRADA") as Tipo;
  const [tipo, setTipo] = useState<Tipo>(tipoInicial === "AJUSTE" && !puedeAjustar ? "ENTRADA" : tipoInicial);
  const [sku, setSku] = useState(inicial.sku ?? "");
  const [lote, setLote] = useState(inicial.lote ?? "");
  const [origen, setOrigen] = useState(inicial.origen ?? "");
  const [destino, setDestino] = useState(inicial.destino ?? "");
  const [estiba, setEstiba] = useState(inicial.estiba ?? "");
  const [cantidad, setCantidad] = useState(inicial.cantidad ?? "");
  const [referencia, setReferencia] = useState("");
  const [motivo, setMotivo] = useState("");
  const [produccion, setProduccion] = useState("");

  const [lotes, setLotes] = useState<Lote[]>([]);
  const [existencias, setExistencias] = useState<Existencia[]>([]);
  const [libres, setLibres] = useState<Ubicacion[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState<{ tono: string; texto: string; campos?: Record<string, string> }>();

  // Ubicaciones con espacio (para el destino)
  useEffect(() => {
    api<Ubicacion[]>("GET", "/api/v1/ubicaciones?libres=true").then(setLibres).catch(() => setLibres([]));
  }, []);

  // Lotes y existencias del producto elegido
  useEffect(() => {
    if (!sku) { setLotes([]); setExistencias([]); return; }
    api<Lote[]>("GET", `/api/v1/lotes?sku=${encodeURIComponent(sku)}`).then(setLotes).catch(() => setLotes([]));
    api<Existencia[]>("GET", `/api/v1/existencias?sku=${encodeURIComponent(sku)}`).then(setExistencias).catch(() => setExistencias([]));
  }, [sku]);

  // "CAD" como destino = primera posición libre del puesto de caducados
  useEffect(() => {
    if (destino === "CAD" && libres.length) {
      const cad = libres.find((u) => u.zona_tipo === "CADUCADOS");
      if (cad) setDestino(cad.codigo);
    }
  }, [destino, libres]);

  const origenes = useMemo(() => existencias.filter((e) => !lote || e.lote === lote), [existencias, lote]);
  const sugerencia = useMemo(
    () => existencias.filter((e) => e.orden_despacho != null).sort((a, b) => (a.orden_despacho ?? 0) - (b.orden_despacho ?? 0))[0],
    [existencias],
  );
  const loteElegido = lotes.find((l) => l.codigo === lote);
  const loteNuevo = tipo === "ENTRADA" && lote !== "" && !loteElegido;

  function elegirOrigen(codigo: string) {
    setOrigen(codigo);
    const e = origenes.find((x) => `${x.ubicacion}|${x.estiba_codigo}` === codigo || x.ubicacion === codigo);
    if (e) {
      setOrigen(e.ubicacion);
      setEstiba(e.estiba_codigo);
      setLote(e.lote);
      if (!cantidad) setCantidad(String(e.cantidad));
    }
  }

  function usarSugerencia() {
    if (!sugerencia) return;
    setLote(sugerencia.lote);
    setOrigen(sugerencia.ubicacion);
    setEstiba(sugerencia.estiba_codigo);
    setCantidad(String(sugerencia.cantidad));
  }

  async function enviar(ev: React.FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    setOcupado(true);
    setMensaje(undefined);
    const datos: Record<string, string> = { tipo, sku, lote, cantidad };
    if (tipo === "SALIDA" || tipo === "TRASLADO") datos.origen = origen;
    if (tipo !== "SALIDA") datos.destino = destino;
    if (estiba) datos.estiba = estiba;
    if (referencia) datos.referencia = referencia;
    if (motivo) datos.motivo = motivo;
    if (loteNuevo && produccion) datos.fecha_produccion = produccion;
    try {
      const m = await api<{ id: string; sku: string; cantidad: number }>("POST", "/api/v1/movimientos", datos);
      setMensaje({ tono: "correcto", texto: `Listo: ${TIPOS.find((t) => t.id === tipo)?.titulo.toLowerCase()} #${m.id} de ${m.cantidad} ${m.sku} registrada.` });
      setLote(""); setOrigen(""); setDestino(""); setEstiba(""); setCantidad(""); setReferencia(""); setMotivo(""); setProduccion("");
      router.refresh();
      if (sku) api<Existencia[]>("GET", `/api/v1/existencias?sku=${encodeURIComponent(sku)}`).then(setExistencias).catch(() => {});
      api<Ubicacion[]>("GET", "/api/v1/ubicaciones?libres=true").then(setLibres).catch(() => {});
    } catch (e) {
      if (e instanceof ErrorCliente) {
        const campos = Object.fromEntries((e.detalles ?? []).map((d) => [d.campo, d.mensaje]));
        setMensaje({ tono: "critico", texto: e.message, campos });
      } else {
        setMensaje({ tono: "critico", texto: "No se pudo conectar con el servidor" });
      }
    } finally {
      setOcupado(false);
    }
  }

  const err = (c: string) => mensaje?.campos?.[c] && <span className="campo-error">{mensaje.campos[c]}</span>;
  const usaOrigen = tipo === "SALIDA" || tipo === "TRASLADO";
  const usaDestino = tipo !== "SALIDA";

  return (
    <form className="formulario" onSubmit={enviar} noValidate>
      <div className="segmentado" role="group" aria-label="Tipo de movimiento">
        {TIPOS.filter((t) => t.id !== "AJUSTE" || puedeAjustar).map((t) => (
          <button
            key={t.id}
            type="button"
            className="segmento"
            aria-pressed={tipo === t.id}
            style={{ ["--color-seg" as string]: t.color }}
            onClick={() => { setTipo(t.id); setMensaje(undefined); }}
          >
            <span className="accion-icono"><Icono nombre={t.icono} /></span>
            <span><strong>{t.titulo}</strong><small>{t.detalle}</small></span>
          </button>
        ))}
      </div>

      <label className="campo">
        <span>1. Producto</span>
        <select value={sku} onChange={(e) => { setSku(e.target.value); setLote(""); setOrigen(""); setEstiba(""); }} required>
          <option value="">Elige el producto…</option>
          {productos.map((p) => <option key={p.sku} value={p.sku}>{p.sku} · {p.nombre}</option>)}
        </select>
        {err("sku")}
      </label>

      <label className="campo">
        <span>2. Lote</span>
        <input value={lote} onChange={(e) => setLote(e.target.value)} list="lista-lotes" placeholder={tipo === "ENTRADA" ? "Existente o nuevo" : "Elige el lote"} required />
        <datalist id="lista-lotes">
          {lotes.map((l) => <option key={l.codigo} value={l.codigo}>{`vence ${l.fecha_vencimiento} · ${ESTADO_LOTE[l.estado_lote]} · ${l.cantidad} en bodega`}</option>)}
        </datalist>
        {loteElegido && <span className="campo-ayuda">Vence {loteElegido.fecha_vencimiento} · {ESTADO_LOTE[loteElegido.estado_lote]}</span>}
        {loteNuevo && <span className="campo-ayuda">Lote nuevo: indica la fecha de producción</span>}
        {err("lote")}
      </label>

      {loteNuevo && (
        <label className="campo">
          <span>Fecha de producción</span>
          <input type="date" value={produccion} onChange={(e) => setProduccion(e.target.value)} />
        </label>
      )}

      {usaOrigen && (
        <label className="campo">
          <span>3. Desde (ubicación actual)</span>
          {origenes.length > 0 ? (
            <select value={origen} onChange={(e) => elegirOrigen(e.target.value)} required>
              <option value="">Elige dónde está…</option>
              {origenes.map((e) => (
                <option key={`${e.ubicacion}|${e.estiba_codigo}|${e.lote}`} value={e.ubicacion}>
                  {e.ubicacion} · {e.estiba_codigo || "sin estiba"} · {e.cantidad} und{e.estado_lote !== "VIGENTE" ? ` · ${ESTADO_LOTE[e.estado_lote]}` : ""}
                </option>
              ))}
            </select>
          ) : (
            <input value={origen} onChange={(e) => setOrigen(e.target.value.toUpperCase())} placeholder="CG-R01-N1-P01" required />
          )}
          {err("origen")}
        </label>
      )}

      {usaDestino && (
        <label className="campo">
          <span>{usaOrigen ? "4. Hacia" : tipo === "AJUSTE" ? "3. Ubicación a ajustar" : "3. Destino"}</span>
          <input value={destino} onChange={(e) => setDestino(e.target.value.toUpperCase())} list="lista-destinos" placeholder="Escribe o elige" required />
          <datalist id="lista-destinos">
            {libres.map((u) => <option key={u.codigo} value={u.codigo}>{`${u.zona} · ${u.estibas}/${u.capacidad_estibas} estibas`}</option>)}
          </datalist>
          {loteElegido?.estado_lote === "CADUCADO" && (
            <span className="campo-ayuda" style={{ color: "var(--critico)" }}>
              Lote caducado: solo puede ir al puesto de caducados.{" "}
              <button type="button" className="boton" data-variante="secundario" style={{ padding: "2px 8px" }} onClick={() => setDestino("CAD")}>Usar puesto de caducados</button>
            </span>
          )}
          {err("destino")}
        </label>
      )}

      <label className="campo">
        <span>Cantidad</span>
        <input value={cantidad} onChange={(e) => setCantidad(e.target.value)} type="number" step={1} required />
        {tipo === "AJUSTE" && <span className="campo-ayuda">Negativo para descontar</span>}
        {err("cantidad")}
      </label>

      <label className="campo">
        <span>Estiba</span>
        <input value={estiba} onChange={(e) => setEstiba(e.target.value)} placeholder="EST-00031" />
      </label>

      <label className="campo">
        <span>Referencia</span>
        <input value={referencia} onChange={(e) => setReferencia(e.target.value)} placeholder="Orden o despacho" />
      </label>

      {tipo === "AJUSTE" || motivo ? (
        <label className="campo ancho">
          <span>Motivo {tipo === "AJUSTE" ? "(obligatorio)" : ""}</span>
          <input value={motivo} onChange={(e) => setMotivo(e.target.value)} />
          {err("motivo")}
        </label>
      ) : null}

      {tipo === "SALIDA" && sugerencia && (
        <div className="aviso ancho" data-tono={sugerencia.estado_lote === "FEFO" ? "advertencia" : undefined}>
          Despacha primero <strong>{sugerencia.lote}</strong> en <strong>{sugerencia.ubicacion}</strong>
          {sugerencia.estado_lote === "FEFO" ? " (FEFO: vence pronto)" : " (FIFO: el que entró antes)"}.{" "}
          <button type="button" className="boton" data-variante="secundario" style={{ padding: "2px 10px" }} onClick={usarSugerencia}>Usar esta estiba</button>
        </div>
      )}

      <div className="formulario-acciones">
        <button className="boton" data-tamano="grande" type="submit" disabled={ocupado}>
          <Icono nombre="check" /> {ocupado ? "Registrando…" : `Registrar ${TIPOS.find((t) => t.id === tipo)?.titulo.toLowerCase()}`}
        </button>
      </div>
      {mensaje && <div className="aviso ancho" data-tono={mensaje.tono} role="status">{mensaje.texto}</div>}
    </form>
  );
}
