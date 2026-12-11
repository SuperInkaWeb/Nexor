import Link from "next/link";
import type { Metadata } from "next";
import { listar } from "@/lib/repos/alertas";
import { resumen, umbralesVencimiento } from "@/lib/repos/inventario";
import { plano, usuarioDePagina } from "@/lib/pagina";
import { ETIQUETA } from "@/lib/formato";
import { Encabezado, Insignia, Panel, Severidad, Vacio } from "@/components/ui";
import { BotonTrasladar } from "@/components/inventario/BotonTrasladar";

export const metadata: Metadata = { title: "Alertas" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const ACCION: Record<string, { texto: string; href: (sku: string) => string }> = {
  AGOTADO: { texto: "Programar producción o reposición", href: (s) => `/inventario?q=${s}` },
  STOCK_BAJO: { texto: "Revisar el plan de producción", href: (s) => `/inventario?q=${s}` },
  SOBRESTOCK: { texto: "Priorizar su despacho", href: (s) => `/movimientos?nuevo=SALIDA&sku=${s}` },
  POR_VENCER: { texto: "Planear su despacho", href: (s) => `/inventario?vista=detalle&sku=${s}` },
  FEFO: { texto: "Despachar este lote primero", href: (s) => `/movimientos?nuevo=SALIDA&sku=${s}` },
  CADUCADO: { texto: "Llevar al puesto de caducados", href: () => "/caducados" },
  ZONA_INCOMPATIBLE: { texto: "Trasladar de inmediato a su zona", href: (s) => `/inventario?vista=detalle&sku=${s}` },
};

export default async function Alertas({ searchParams }: Props) {
  const sp = plano(await searchParams);
  const u = await usuarioDePagina();
  const [todas, umbral, r] = await Promise.all([listar(u.empresa.id), umbralesVencimiento(u.empresa.id), resumen(u.empresa.id)]);
  const filtradas = sp.severidad ? todas.filter((a) => a.severidad === sp.severidad) : todas;
  const cuenta = (s: string) => todas.filter((a) => a.severidad === s).length;

  return (
    <>
      <Encabezado
        empresa={u.empresa.nombre}
        titulo="Alertas"
        descripcion={`Se calculan en vivo y desaparecen solas al corregir la causa. Vencimientos: aviso a ${umbral.alerta} días, FEFO a ${umbral.fefo} días y caducado a ${umbral.caducado} días.`}
        acciones={<BotonTrasladar pendientes={r.caducados_pendientes} puede={u.puede("movimientos:registrar")} />}
      />
      <nav className="pestanas" aria-label="Severidad">
        {[
          { v: "", t: `Todas (${todas.length})`, c: "var(--acero)" },
          { v: "CRITICA", t: `Críticas (${cuenta("CRITICA")})`, c: "var(--critico)" },
          { v: "ADVERTENCIA", t: `Advertencias (${cuenta("ADVERTENCIA")})`, c: "var(--advertencia)" },
          { v: "INFO", t: `Informativas (${cuenta("INFO")})`, c: "var(--info)" },
        ].map((p) => (
          <Link key={p.v} className="pestana" href={p.v ? `/alertas?severidad=${p.v}` : "/alertas"}
            aria-current={(sp.severidad ?? "") === p.v ? "page" : undefined} style={{ ["--color-zona" as string]: p.c }}>
            {p.t}
          </Link>
        ))}
      </nav>

      <Panel sinCuerpo>
        {filtradas.length === 0 ? (
          <Vacio titulo="No hay alertas en esta categoría">Todo bajo control.</Vacio>
        ) : (
          <div className="tabla-marco">
            <table className="tabla">
              <thead>
                <tr><th>Severidad</th><th>Tipo</th><th>Qué pasa</th><th>Qué hacer</th></tr>
              </thead>
              <tbody>
                {filtradas.map((a) => (
                  <tr key={a.id}>
                    <td><Severidad severidad={a.severidad} /></td>
                    <td><Insignia tono={a.tipo === "CADUCADO" ? "critico" : a.tipo === "FEFO" ? "advertencia" : undefined}>{ETIQUETA.alerta[a.tipo]}</Insignia></td>
                    <td><strong>{a.titulo}</strong><br /><span className="secundario">{a.detalle}</span></td>
                    <td><Link className="boton" data-variante="secundario" href={ACCION[a.tipo].href(a.sku)}>{ACCION[a.tipo].texto}</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </>
  );
}
