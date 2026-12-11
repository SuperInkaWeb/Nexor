"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { CeldaMapa, Existencia } from "@/lib/tipos";
import { api, ErrorCliente } from "@/lib/cliente";
import { ETIQUETA, fecha, n } from "@/lib/formato";

type Props = {
  celdas: CeldaMapa[];
  existencias: Existencia[];
  color: string;
  inicial?: string;
  puedeGestionar: boolean;
  diasAdvertencia: number;
  diasCaducado: number;
  puedeMover: boolean;
};

export function MapaRacks({ celdas, existencias, color, inicial, puedeGestionar, diasAdvertencia, diasCaducado, puedeMover }: Props) {
  const [seleccion, setSeleccion] = useState<string | undefined>(inicial);
  const enRacks = celdas.filter((c) => c.rack != null && c.nivel != null);
  const sueltas = celdas.filter((c) => c.rack == null || c.nivel == null);

  // rack → nivel (3..1) → celdas
  const racks = useMemo(() => {
    const m = new Map<number, Map<number, CeldaMapa[]>>();
    for (const c of enRacks) {
      if (!m.has(c.rack!)) m.set(c.rack!, new Map());
      const niveles = m.get(c.rack!)!;
      if (!niveles.has(c.nivel!)) niveles.set(c.nivel!, []);
      niveles.get(c.nivel!)!.push(c);
    }
    return [...m.entries()].sort(([a], [b]) => a - b);
  }, [enRacks]);

  const celdaSel = celdas.find((c) => c.codigo === seleccion);
  const contenido = existencias.filter((e) => e.ubicacion === seleccion);

  const boton = (c: CeldaMapa, etiqueta?: string) => (
    <button
      key={c.codigo}
      type="button"
      className="celda"
      data-ocupada={c.estibas > 0}
      data-vence={c.vence_pronto}
      data-caducado={c.caducado}
      data-activa={c.activo}
      aria-pressed={seleccion === c.codigo}
      aria-label={`${c.codigo}: ${c.estibas > 0 ? `${c.cantidad} unidades, ${c.contenido}` : "libre"}${c.activo ? "" : ", fuera de servicio"}`}
      title={`${c.codigo}${c.contenido ? ` · ${c.contenido}` : " · libre"}`}
      onClick={() => setSeleccion(c.codigo)}
    >
      {etiqueta}
    </button>
  );

  return (
    <div className="rejilla-2" style={{ gridTemplateColumns: "minmax(0, 2fr) minmax(280px, 1fr)", alignItems: "start", ["--color-zona" as string]: color }}>
      <div className="panel panel-cuerpo pila">
        <div className="leyenda">
          <span><i style={{ background: color }} /> Ocupada</span>
          <span><i style={{ background: "#f4f7f9", border: "1px dashed #aebbc7" }} /> Libre</span>
          <span><i style={{ background: "#fff", boxShadow: "0 0 0 2px var(--advertencia)" }} /> FEFO: vence en {diasAdvertencia} días o menos</span>
          <span><i style={{ background: "var(--caducados)" }} /> Caducado ({diasCaducado} días o menos)</span>
          <span><i style={{ background: "repeating-linear-gradient(45deg,#e6eaee 0 3px,#f4f7f9 3px 6px)" }} /> Fuera de servicio</span>
        </div>

        {racks.length > 0 && (
          <div className="mapa">
            {racks.map(([rack, niveles]) => {
              const posiciones = Math.max(...[...niveles.values()].map((x) => x.length));
              return (
                <div className="rack" key={rack}>
                  <div className="rack-nombre">Rack {String(rack).padStart(2, "0")}</div>
                  <div className="rack-cuerpo">
                    {[...niveles.entries()].sort(([a], [b]) => b - a).map(([nivel, fila]) => (
                      <div className="rack-nivel" key={nivel} style={{ ["--posiciones" as string]: posiciones }}>
                        <span className="rack-nivel-num" aria-hidden>N{nivel}</span>
                        {fila.sort((a, b) => (a.posicion ?? 0) - (b.posicion ?? 0)).map((c) => boton(c))}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {sueltas.length > 0 && (
          <div className="lineal">
            {sueltas.map((c) => boton(c, `${c.codigo.split("-").pop()} · ${c.estibas}/${c.capacidad_estibas}`))}
          </div>
        )}
      </div>

      <aside className="panel panel-cuerpo detalle-celda" aria-live="polite">
        {!celdaSel ? (
          <p className="secundario">Selecciona una posición para ver qué estiba contiene.</p>
        ) : (
          <DetalleCelda celda={celdaSel} contenido={contenido} puedeGestionar={puedeGestionar} puedeMover={puedeMover} />
        )}
      </aside>
    </div>
  );
}

function DetalleCelda({ celda, contenido, puedeGestionar, puedeMover }: { celda: CeldaMapa; contenido: Existencia[]; puedeGestionar: boolean; puedeMover: boolean }) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string>();

  async function cambiarServicio() {
    setOcupado(true);
    setError(undefined);
    try {
      await api("PATCH", `/api/v1/ubicaciones/${celda.ubicacion_id}`, { activo: !celda.activo });
      router.refresh();
    } catch (e) {
      setError(e instanceof ErrorCliente ? e.message : "No se pudo actualizar");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <>
      <h2 className="codigo">{celda.codigo}</h2>
      <dl>
        <dt>Estado</dt>
        <dd>{!celda.activo ? "Fuera de servicio" : celda.estibas ? "Ocupada" : "Libre"}</dd>
        <dt>Capacidad</dt>
        <dd>{celda.estibas} de {celda.capacidad_estibas} estibas</dd>
        {celda.nivel != null && (<><dt>Nivel</dt><dd>{celda.nivel} de 3</dd></>)}
      </dl>
      {contenido.map((e) => {
        const base = `sku=${e.sku}&lote=${encodeURIComponent(e.lote)}&origen=${e.ubicacion}&estiba=${encodeURIComponent(e.estiba_codigo)}&cantidad=${e.cantidad}`;
        const caducadoFuera = e.estado_lote === "CADUCADO" && !e.en_caducados;
        return (
          <div key={e.id} className="tarjeta-estiba">
            <div><strong className="codigo">{e.sku}</strong> {e.producto}</div>
            <dl>
              <dt>Lote</dt><dd className="codigo">{e.lote}</dd>
              <dt>Estiba</dt><dd className="codigo">{e.estiba_codigo || "—"}</dd>
              <dt>Cantidad</dt><dd>{n(e.cantidad)}</dd>
              <dt>Vence</dt><dd>{fecha(e.fecha_vencimiento)} · {ETIQUETA.lote[e.estado_lote]}</dd>
              <dt>Despacho</dt><dd>{e.orden_despacho ? `${e.orden_despacho}.º en la fila` : "No se despacha"}</dd>
            </dl>
            {puedeMover && (
              <div className="fila">
                {caducadoFuera ? (
                  <Link className="boton" data-variante="critico" href={`/movimientos?nuevo=TRASLADO&${base}&destino=CAD`}>Llevar a caducados</Link>
                ) : (
                  <>
                    <Link className="boton" data-variante="secundario" href={`/movimientos?nuevo=TRASLADO&${base}`}>Mover</Link>
                    {e.estado_lote !== "CADUCADO" && <Link className="boton" data-variante="secundario" href={`/movimientos?nuevo=SALIDA&${base}`}>Despachar</Link>}
                  </>
                )}
              </div>
            )}
          </div>
        );
      })}
      {puedeGestionar && (
        <div style={{ marginTop: 8 }}>
          <button className="boton" data-variante={celda.activo ? "peligro" : "secundario"} onClick={cambiarServicio} disabled={ocupado}>
            {celda.activo ? "Poner fuera de servicio" : "Volver a habilitar"}
          </button>
          {error && <p className="campo-error">{error}</p>}
        </div>
      )}
    </>
  );
}
