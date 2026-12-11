import Link from "next/link";
import type { ReactNode } from "react";
import { ETIQUETA, TONO_ESTADO, TONO_LOTE, TONO_SEVERIDAD } from "@/lib/formato";
import { Icono } from "./Icono";

export function Encabezado({
  titulo, descripcion, acciones, empresa,
}: { titulo: string; descripcion?: string; acciones?: ReactNode; empresa?: string }) {
  return (
    <header className="encabezado">
      <div>
        {empresa && <div className="encabezado-empresa">{empresa}</div>}
        <h1>{titulo}</h1>
        {descripcion && <p>{descripcion}</p>}
      </div>
      {acciones && <div className="fila">{acciones}</div>}
    </header>
  );
}

export function Panel({
  titulo, icono, extra, children, sinCuerpo,
}: { titulo?: string; icono?: string; extra?: ReactNode; children: ReactNode; sinCuerpo?: boolean }) {
  return (
    <section className="panel">
      {titulo && (
        <div className="panel-cabeza">
          <h2>{icono && <Icono nombre={icono} />}{titulo}</h2>
          {extra}
        </div>
      )}
      {sinCuerpo ? children : <div className="panel-cuerpo">{children}</div>}
    </section>
  );
}

export function Indicador({
  href, icono, valor, unidad, etiqueta, tono,
}: { href?: string; icono: string; valor: ReactNode; unidad?: string; etiqueta: ReactNode; tono?: string }) {
  const contenido = (
    <>
      <div className="indicador-icono"><Icono nombre={icono} /></div>
      <div className="indicador-valor">{valor}{unidad && <small>{unidad}</small>}</div>
      <div className="indicador-etiqueta">{etiqueta}</div>
    </>
  );
  return href
    ? <Link className="indicador" href={href} data-tono={tono}>{contenido}</Link>
    : <div className="indicador" data-tono={tono}>{contenido}</div>;
}

export function AccionRapida({ href, icono, titulo, detalle, color }: { href: string; icono: string; titulo: string; detalle: string; color: string }) {
  return (
    <Link className="accion" href={href} style={{ ["--color-accion" as string]: color }}>
      <span className="accion-icono"><Icono nombre={icono} /></span>
      <span>{titulo}<small>{detalle}</small></span>
    </Link>
  );
}

export function Insignia({ tono, children }: { tono?: string; children: ReactNode }) {
  return <span className="insignia" data-tono={tono}>{children}</span>;
}

export const Clase = ({ clase }: { clase: string }) => <Insignia tono={clase}>{ETIQUETA.clase[clase] ?? clase}</Insignia>;
export const Estado = ({ estado }: { estado: string }) => <Insignia tono={TONO_ESTADO[estado]}>{ETIQUETA.estado[estado]}</Insignia>;
export const EstadoLote = ({ estado }: { estado: string }) => <Insignia tono={TONO_LOTE[estado]}>{ETIQUETA.lote[estado] ?? estado}</Insignia>;
export const Severidad = ({ severidad }: { severidad: string }) => (
  <Insignia tono={TONO_SEVERIDAD[severidad]}>{ETIQUETA.severidad[severidad]}</Insignia>
);

const ICONO_MOV: Record<string, string> = { ENTRADA: "entrada", SALIDA: "salida", TRASLADO: "traslado", AJUSTE: "ajuste" };
export function TipoMovimiento({ tipo }: { tipo: string }) {
  return <span className="mov-tipo" data-tipo={tipo}><Icono nombre={ICONO_MOV[tipo]} tamano={14} />{ETIQUETA.movimiento[tipo] ?? tipo}</span>;
}

export function Vacio({ titulo, children }: { titulo: string; children?: ReactNode }) {
  return (
    <div className="vacio">
      <strong>{titulo}</strong>
      {children}
    </div>
  );
}

/** Barra de nivel: relleno = cantidad disponible; marca vertical = mínimo. */
export function Nivel({ cantidad, minimo, maximo, estado }: { cantidad: number; minimo: number; maximo: number | null; estado: string }) {
  const tope = Math.max(maximo ?? minimo * 1.5, cantidad, 1);
  return (
    <div className="nivel" data-estado={estado}>
      <div className="nivel-barra" aria-hidden>
        <span style={{ width: `${Math.min(100, (cantidad / tope) * 100)}%` }} />
        {minimo > 0 && <i style={{ left: `${(minimo / tope) * 100}%` }} />}
      </div>
    </div>
  );
}

export function SinAcceso() {
  return (
    <Panel>
      <Vacio titulo="Tu rol no tiene acceso a esta sección">
        Pide a un administrador de tu bodega que revise tu rol en Equipo e invitaciones.
      </Vacio>
    </Panel>
  );
}
