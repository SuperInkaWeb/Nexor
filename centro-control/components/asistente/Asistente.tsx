"use client";

import Link from "next/link";
import { Fragment, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { api } from "@/lib/cliente";
import type { Celda, Propuesta, Respuesta } from "@/lib/asistente/tipos";
import { Icono } from "@/components/ui/Icono";

type Mensaje =
  | { id: number; de: "persona"; texto: string }
  | { id: number; de: "asistente"; respuesta: Respuesta; orden?: EstadoOrden }
  | { id: number; de: "error"; texto: string };

/** Estado de la orden que propuso la IA: solo se registra al confirmar. */
type EstadoOrden = { estado: "enviando" | "confirmada" | "descartada" | "error"; detalle?: string };

/**
 * Asistente de bodega flotante: un círculo abajo a la derecha que abre una mini
 * ventana de chat. La persona pregunta en español y el asistente responde con los
 * datos de la bodega activa (POST /api/v1/asistente). Está en todas las pantallas
 * del panel y la conversación se conserva mientras la pestaña esté abierta.
 */
export function Asistente({ empresaId }: { empresaId: number }) {
  const clave = `asistente:${empresaId}`;
  const [abierto, setAbierto] = useState(false);
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [bienvenida, setBienvenida] = useState<Respuesta | null>(null);
  const [texto, setTexto] = useState("");
  const [ocupado, setOcupado] = useState(false);
  // Si la IA tarda (servidor sin GPU encendiéndose), se avisa en vez de dejar solo los puntos
  const [demora, setDemora] = useState(false);
  useEffect(() => {
    if (!ocupado) return setDemora(false);
    const t = setTimeout(() => setDemora(true), 8000);
    return () => clearTimeout(t);
  }, [ocupado]);
  const registro = useRef<HTMLDivElement>(null);
  const entrada = useRef<HTMLInputElement>(null);
  const boton = useRef<HTMLButtonElement>(null);

  // Recupera la conversación de esta pestaña (si la hay)
  useEffect(() => {
    try {
      const guardado = sessionStorage.getItem(clave);
      const previos = guardado ? (JSON.parse(guardado) as Mensaje[]) : [];
      setMensajes(Array.isArray(previos) ? previos : []);
    } catch {
      setMensajes([]);
    }
    setBienvenida(null);
  }, [clave]);

  // Al abrir por primera vez, pide el saludo con preguntas armadas con los datos de la bodega
  useEffect(() => {
    if (!abierto || bienvenida) return;
    api<Respuesta>("GET", "/api/v1/asistente")
      .then((r) => {
        setBienvenida(r);
        setMensajes((m) => (m.length ? m : [{ id: 0, de: "asistente", respuesta: r }]));
      })
      .catch(() => setMensajes((m) => (m.length ? m : [{ id: 0, de: "error", texto: "No pude conectarme con la bodega. Intenta de nuevo." }])));
  }, [abierto, bienvenida]);

  useEffect(() => {
    if (mensajes.length) {
      try {
        sessionStorage.setItem(clave, JSON.stringify(mensajes.slice(-40)));
      } catch {
        /* ignorar */
      }
    }
    const el = registro.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [mensajes, clave, abierto]);

  // Foco en la pregunta al abrir; Escape cierra
  useEffect(() => {
    if (!abierto) return;
    entrada.current?.focus();
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setAbierto(false);
        boton.current?.focus();
      }
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [abierto]);

  // En celular, al tocar un enlace de la respuesta se cierra la ventana para ver la pantalla
  function alNavegar() {
    if (window.matchMedia("(max-width: 640px)").matches) setAbierto(false);
  }

  async function preguntar(pregunta: string) {
    const limpia = pregunta.trim();
    if (!limpia || ocupado) return;
    // Conversación reciente para que la IA entienda preguntas de seguimiento
    const historial = mensajes
      .flatMap((m): Array<{ rol: "persona" | "asistente"; texto: string }> =>
        m.de === "persona"
          ? [{ rol: "persona", texto: m.texto }]
          : m.de === "asistente" && m.respuesta.intencion !== "BIENVENIDA"
            ? [{ rol: "asistente", texto: m.respuesta.texto }]
            : [],
      )
      .slice(-8);
    setTexto("");
    setOcupado(true);
    setMensajes((m) => [...m, { id: Date.now(), de: "persona", texto: limpia }]);
    try {
      const respuesta = await api<Respuesta>("POST", "/api/v1/asistente", { pregunta: limpia, historial });
      setMensajes((m) => [...m, { id: Date.now() + 1, de: "asistente", respuesta }]);
    } catch (e) {
      setMensajes((m) => [...m, { id: Date.now() + 1, de: "error", texto: e instanceof Error ? e.message : "No pude responder" }]);
    } finally {
      setOcupado(false);
      entrada.current?.focus();
    }
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    void preguntar(texto);
  }

  function reiniciar() {
    setMensajes(bienvenida ? [{ id: Date.now(), de: "asistente", respuesta: bienvenida }] : []);
    try {
      sessionStorage.removeItem(clave);
    } catch {
      /* ignorar */
    }
    entrada.current?.focus();
  }

  function marcarOrden(id: number, orden: EstadoOrden) {
    setMensajes((ms) => ms.map((m) => (m.id === id && m.de === "asistente" ? { ...m, orden } : m)));
  }

  // La persona confirma la orden: se registra con la misma API y validaciones de la
  // pantalla de Movimientos; los robots y la Simulación 3D la toman desde ahí.
  async function confirmarOrden(id: number, p: Propuesta) {
    marcarOrden(id, { estado: "enviando" });
    try {
      await api("POST", "/api/v1/movimientos", {
        tipo: p.tipo,
        sku: p.sku,
        lote: p.lote,
        cantidad: p.cantidad,
        origen: p.origen,
        destino: p.destino,
        estiba: p.estiba,
        motivo: p.motivo,
        referencia: p.referencia,
      });
      marcarOrden(id, { estado: "confirmada", detalle: p.tipo === "SALIDA" ? "Salida registrada." : `Traslado a ${p.destino} registrado.` });
    } catch (e) {
      marcarOrden(id, { estado: "error", detalle: e instanceof Error ? e.message : "No se pudo registrar la orden" });
    }
  }

  const ultima = [...mensajes].reverse().find((m) => m.de === "asistente") as Extract<Mensaje, { de: "asistente" }> | undefined;
  const sugerencias = ultima?.respuesta.sugerencias ?? [];

  return (
    <>
      {abierto && (
        <section className="asistente" id="ventana-asistente" role="dialog" aria-label="Asistente de bodega">
          <header className="asistente-cabeza">
            <span className="asistente-avatar" aria-hidden><Icono nombre="robot" tamano={18} /></span>
            <div>
              <h2>Asistente de bodega</h2>
              <p>IA propia · datos de la bodega en tiempo real</p>
            </div>
            <div className="asistente-cabeza-acciones">
              {mensajes.length > 1 && (
                <button type="button" className="asistente-icono" onClick={reiniciar} title="Nueva conversación" aria-label="Nueva conversación">
                  <Icono nombre="reiniciar" tamano={16} />
                </button>
              )}
              <button type="button" className="asistente-icono" onClick={() => setAbierto(false)} title="Cerrar" aria-label="Cerrar asistente">
                <Icono nombre="cerrar" tamano={16} />
              </button>
            </div>
          </header>

          <div className="asistente-registro" ref={registro} role="log" aria-live="polite" aria-busy={ocupado} onClick={(e) => {
            if ((e.target as HTMLElement).closest("a")) alNavegar();
          }}>
            {mensajes.length === 0 && (
              <p className="burbuja escribiendo" data-de="asistente" aria-label="Cargando"><i /><i /><i /></p>
            )}
            {mensajes.map((m) =>
              m.de === "persona" ? (
                <p key={m.id} className="burbuja" data-de="persona">{m.texto}</p>
              ) : m.de === "error" ? (
                <p key={m.id} className="burbuja" data-de="error">{m.texto}</p>
              ) : (
                <div key={m.id} className="burbuja" data-de="asistente">
                  <TextoRico texto={m.respuesta.texto} />
                  {m.respuesta.tabla && <TablaRespuesta tabla={m.respuesta.tabla} />}
                  {m.respuesta.propuesta && (
                    <TarjetaOrden
                      propuesta={m.respuesta.propuesta}
                      orden={m.orden}
                      onConfirmar={() => void confirmarOrden(m.id, m.respuesta.propuesta!)}
                      onDescartar={() => marcarOrden(m.id, { estado: "descartada" })}
                    />
                  )}
                  {m.respuesta.enlace && (
                    <Link className="burbuja-enlace" href={m.respuesta.enlace.href}>{m.respuesta.enlace.texto}</Link>
                  )}
                  {m.respuesta.modo === "reglas" && (
                    <p className="burbuja-modo">Respuesta automática sin IA: la IA no está disponible en este momento.</p>
                  )}
                </div>
              ),
            )}
            {ocupado && (
              <p className="burbuja escribiendo" data-de="asistente" aria-label="Buscando la respuesta">
                <i /><i /><i />
              </p>
            )}
            {ocupado && demora && (
              <p className="asistente-demora">La IA está revisando el inventario. Si su servidor estaba apagado, la primera respuesta puede tardar uno o dos minutos.</p>
            )}
          </div>

          {sugerencias.length > 0 && (
            <div className="asistente-sugerencias" aria-label="Preguntas sugeridas">
              {sugerencias.map((s) => (
                <button key={s} type="button" onClick={() => void preguntar(s)} disabled={ocupado}>{s}</button>
              ))}
            </div>
          )}

          <form className="asistente-entrada" onSubmit={enviar}>
            <label htmlFor="pregunta-asistente" className="sr-only">Pregunta</label>
            <input
              id="pregunta-asistente"
              ref={entrada}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              maxLength={500}
              autoComplete="off"
              placeholder="Pregunta lo que quieras de la bodega…"
            />
            <button type="submit" className="asistente-enviar" disabled={ocupado || !texto.trim()} aria-label="Enviar pregunta">
              <Icono nombre="enviar" tamano={18} />
            </button>
          </form>
        </section>
      )}

      <button
        ref={boton}
        type="button"
        className="asistente-burbuja"
        aria-expanded={abierto}
        aria-controls="ventana-asistente"
        aria-label={abierto ? "Cerrar asistente de bodega" : "Abrir asistente de bodega"}
        title={abierto ? "Cerrar asistente" : "Pregúntale al asistente de bodega"}
        onClick={() => setAbierto((a) => !a)}
      >
        <Icono nombre={abierto ? "cerrar" : "chat"} tamano={26} />
      </button>
    </>
  );
}

/** Orden propuesta por la IA con sus botones Confirmar y Descartar. */
function TarjetaOrden({ propuesta, orden, onConfirmar, onDescartar }: {
  propuesta: Propuesta;
  orden?: EstadoOrden;
  onConfirmar: () => void;
  onDescartar: () => void;
}) {
  const pendiente = !orden || orden.estado === "error";
  return (
    <div className="orden-ia" data-estado={orden?.estado ?? "pendiente"}>
      {propuesta.advertencias.map((a) => (
        <p key={a} className="orden-ia-aviso">{a}</p>
      ))}
      {pendiente && (
        <div className="orden-ia-acciones">
          <button type="button" className="boton" onClick={onConfirmar}>
            Confirmar {propuesta.tipo === "SALIDA" ? "salida" : "traslado"}
          </button>
          <button type="button" className="boton" data-variante="secundario" onClick={onDescartar}>Descartar</button>
        </div>
      )}
      {orden?.estado === "enviando" && <p className="orden-ia-estado">Registrando la orden…</p>}
      {orden?.estado === "confirmada" && <p className="orden-ia-estado" data-tono="correcto">✓ {orden.detalle}</p>}
      {orden?.estado === "descartada" && <p className="orden-ia-estado">Orden descartada. No se movió nada.</p>}
      {orden?.estado === "error" && <p className="orden-ia-estado" data-tono="critico">{orden.detalle}</p>}
    </div>
  );
}

/** Texto con **negrita** y saltos de línea. */
function TextoRico({ texto }: { texto: string }) {
  return (
    <>
      {texto.split("\n").map((linea, i) => (
        <p key={i} className={linea.startsWith("•") ? "burbuja-vineta" : undefined}>{negritas(linea)}</p>
      ))}
    </>
  );
}

function negritas(linea: string): ReactNode[] {
  return linea.split(/(\*\*[^*]+\*\*)/g).map((parte, i) =>
    parte.startsWith("**") && parte.endsWith("**") ? <strong key={i}>{parte.slice(2, -2)}</strong> : <Fragment key={i}>{parte}</Fragment>,
  );
}

function TablaRespuesta({ tabla }: { tabla: NonNullable<Respuesta["tabla"]> }) {
  const num = new Set(tabla.numericas ?? []);
  return (
    <div className="burbuja-tabla">
      <table className="tabla">
        <thead>
          <tr>{tabla.columnas.map((c, i) => <th key={c} className={num.has(i) ? "num" : undefined}>{c}</th>)}</tr>
        </thead>
        <tbody>
          {tabla.filas.map((fila, i) => (
            <tr key={i}>
              {fila.map((celda, j) => <td key={j} className={num.has(j) ? "num" : undefined}><CeldaRespuesta celda={celda} /></td>)}
            </tr>
          ))}
        </tbody>
      </table>
      {tabla.mas ? <p className="burbuja-mas">… y {tabla.mas} más</p> : null}
    </div>
  );
}

function CeldaRespuesta({ celda }: { celda: Celda }) {
  if (typeof celda !== "object") return <>{celda}</>;
  if (celda.href) return <Link href={celda.href} className="codigo">{celda.texto}</Link>;
  if (celda.tono) return <span className="insignia" data-tono={celda.tono}>{celda.texto}</span>;
  return <>{celda.texto}</>;
}
