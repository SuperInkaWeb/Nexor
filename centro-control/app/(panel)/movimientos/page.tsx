import Link from "next/link";
import type { Metadata } from "next";
import { listar } from "@/lib/repos/movimientos";
import { listarProductos } from "@/lib/repos/catalogo";
import { plano, usuarioDePagina } from "@/lib/pagina";
import { filtrosMovimientos } from "@/lib/validacion";
import { ETIQUETA, fechaHora, n } from "@/lib/formato";
import { Encabezado, Panel, TipoMovimiento, Vacio } from "@/components/ui";
import { FormMovimiento } from "@/components/inventario/FormMovimiento";

export const metadata: Metadata = { title: "Movimientos" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function Movimientos({ searchParams }: Props) {
  const sp = plano(await searchParams);
  const usuario = await usuarioDePagina();
  const f = filtrosMovimientos.safeParse(sp);
  const filtros = f.success ? f.data : filtrosMovimientos.parse({});
  const [{ filas, meta }, productos] = await Promise.all([
    listar({ ...filtros, empresa: usuario.empresa.id }),
    listarProductos(usuario.empresa.id),
  ]);
  const inicial = { tipo: sp.nuevo, sku: sp.sku, lote: sp.lote, origen: sp.origen, destino: sp.destino, estiba: sp.estiba, cantidad: sp.cantidad };
  const hayPrefill = Boolean(sp.nuevo || sp.origen);

  const enlacePagina = (p: number) => {
    const q = new URLSearchParams({ ...sp, pagina: String(p) });
    return `/movimientos?${q}`;
  };

  return (
    <>
      <Encabezado
        empresa={usuario.empresa.nombre}
        titulo="Movimientos"
        descripcion="Registra en tres pasos: tipo, producto y ubicación. El historial es inmutable y guarda quién lo hizo, con qué equipo y cuándo."
      />
      <div className="pila">
        {usuario.puede("movimientos:registrar") && (
          <Panel titulo="Registrar movimiento" icono="movimientos">
            <FormMovimiento
              key={hayPrefill ? JSON.stringify(inicial) : "nuevo"}
              productos={productos.map((p) => ({ sku: p.sku, nombre: p.nombre }))}
              puedeAjustar={usuario.puede("movimientos:ajustar")}
              inicial={inicial}
            />
          </Panel>
        )}

        <Panel titulo="Historial" icono="reloj" extra={<span className="chico secundario">{n(meta.total)} registros</span>} sinCuerpo>
          <form className="filtros" method="get">
            <label className="campo">
              <span>Tipo</span>
              <select name="tipo" defaultValue={sp.tipo ?? ""}>
                <option value="">Todos</option>
                {Object.entries(ETIQUETA.movimiento).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
              </select>
            </label>
            <label className="campo"><span>SKU</span><input name="sku" defaultValue={sp.sku} /></label>
            <label className="campo"><span>Ubicación</span><input name="ubicacion" defaultValue={sp.ubicacion} /></label>
            <label className="campo"><span>Equipo</span><input name="dispositivo" defaultValue={sp.dispositivo} placeholder="AMR-01" /></label>
            <label className="campo"><span>Desde</span><input type="date" name="desde" defaultValue={sp.desde} /></label>
            <label className="campo"><span>Hasta</span><input type="date" name="hasta" defaultValue={sp.hasta} /></label>
            <button className="boton" type="submit" data-variante="secundario">Filtrar</button>
            <Link className="chico" href="/movimientos">Quitar filtros</Link>
          </form>

          {filas.length === 0 ? (
            <Vacio titulo="No hay movimientos con esos filtros" />
          ) : (
            <div className="tabla-marco">
              <table className="tabla">
                <thead>
                  <tr>
                    <th>#</th><th>Fecha</th><th>Tipo</th><th>Producto · lote</th><th>Origen → destino</th>
                    <th>Estiba</th><th className="num">Cantidad</th><th>Quién</th><th>Referencia · motivo</th>
                  </tr>
                </thead>
                <tbody>
                  {filas.map((m) => (
                    <tr key={m.id}>
                      <td className="secundario">{m.id}</td>
                      <td>{fechaHora(m.creado)}</td>
                      <td><TipoMovimiento tipo={m.tipo} /></td>
                      <td><span className="codigo">{m.sku}</span><br /><span className="secundario">{m.lote}</span></td>
                      <td className="codigo">{m.origen ?? "—"} → {m.destino ?? "—"}</td>
                      <td className="codigo">{m.estiba_codigo || "—"}</td>
                      <td className="num"><strong>{m.cantidad > 0 && m.tipo === "AJUSTE" ? "+" : ""}{n(m.cantidad)}</strong></td>
                      <td>{m.actor ?? ETIQUETA.actor[m.actor_tipo]}{m.dispositivo && <><br /><span className="secundario">{m.dispositivo}</span></>}</td>
                      <td className="secundario">{[m.referencia, m.motivo].filter(Boolean).join(" · ") || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="paginacion">
            <span>Página {meta.pagina} de {meta.paginas}</span>
            <nav aria-label="Paginación">
              {meta.pagina > 1 && <Link className="boton" data-variante="secundario" href={enlacePagina(meta.pagina - 1)}>Anterior</Link>}
              {meta.pagina < meta.paginas && <Link className="boton" data-variante="secundario" href={enlacePagina(meta.pagina + 1)}>Siguiente</Link>}
            </nav>
          </div>
        </Panel>
      </div>
    </>
  );
}
