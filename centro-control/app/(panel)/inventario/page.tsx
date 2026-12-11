import Link from "next/link";
import type { Metadata } from "next";
import { existencias, stockPorProducto, umbralesVencimiento } from "@/lib/repos/inventario";
import { listarClientes, type Cliente } from "@/lib/repos/clientes";
import { plano, usuarioDePagina } from "@/lib/pagina";
import { filtrosStock } from "@/lib/validacion";
import { ETIQUETA, fecha, fechaHora, kg, n } from "@/lib/formato";
import { Clase, Encabezado, Estado, EstadoLote, Nivel, Panel, Vacio } from "@/components/ui";
import { Icono } from "@/components/ui/Icono";

export const metadata: Metadata = { title: "Inventario" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function Inventario({ searchParams }: Props) {
  const sp = plano(await searchParams);
  const u = await usuarioDePagina();
  const detalle = sp.vista === "detalle";
  const [umbral, clientes] = await Promise.all([umbralesVencimiento(u.empresa.id), listarClientes(u.empresa.id)]);

  return (
    <>
      <Encabezado
        empresa={u.empresa.nombre}
        titulo="Inventario"
        descripcion={detalle
          ? `Cada estiba en el orden en que debe despacharse: primero los lotes que vencen en ${umbral.fefo} días o menos (FEFO), luego por fecha de ingreso (FIFO). Los caducados (≤ ${umbral.caducado} días) no se despachan.`
          : "Stock disponible por producto frente a su mínimo y máximo. Los caducados se muestran aparte porque ya no se pueden despachar."}
      />
      <nav className="pestanas" aria-label="Vista">
        <Link className="pestana" href="/inventario" aria-current={!detalle ? "page" : undefined}>Por producto</Link>
        <Link className="pestana" href="/inventario?vista=detalle" aria-current={detalle && !sp.estado ? "page" : undefined}>Por estiba (orden de despacho)</Link>
        <Link className="pestana" href="/inventario?vista=detalle&estado=FEFO" aria-current={sp.estado === "FEFO" ? "page" : undefined}
          style={{ ["--color-zona" as string]: "var(--advertencia)" }}>Solo FEFO</Link>
        <Link className="pestana" href="/inventario?vista=detalle&estado=CADUCADO" aria-current={sp.estado === "CADUCADO" ? "page" : undefined}
          style={{ ["--color-zona" as string]: "var(--caducados)" }}>Solo caducados</Link>
      </nav>
      {detalle
        ? <VistaDetalle empresa={u.empresa.id} sp={sp} clientes={clientes} />
        : <VistaProducto empresa={u.empresa.id} sp={sp} clientes={clientes} />}
    </>
  );
}

/** Selector de cliente (dueño de la mercancía) para los filtros. */
function FiltroCliente({ clientes, valor }: { clientes: Cliente[]; valor?: string }) {
  if (!clientes.length) return null;
  return (
    <label className="campo">
      <span>Cliente</span>
      <select name="cliente" defaultValue={valor ?? ""}>
        <option value="">Todos</option>
        {clientes.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
      </select>
    </label>
  );
}

async function VistaProducto({ empresa, sp, clientes }: { empresa: number; sp: Record<string, string>; clientes: Cliente[] }) {
  const f = filtrosStock.safeParse(sp);
  const filas = await stockPorProducto(empresa, f.success ? f.data : {});

  return (
    <Panel sinCuerpo>
      <form className="filtros" method="get">
        <label className="campo">
          <span>Buscar</span>
          <input name="q" defaultValue={sp.q} placeholder="SKU o nombre" />
        </label>
        <FiltroCliente clientes={clientes} valor={sp.cliente} />
        <label className="campo">
          <span>Temperatura</span>
          <select name="clase" defaultValue={sp.clase ?? ""}>
            <option value="">Todas</option>
            {Object.entries(ETIQUETA.clase).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </select>
        </label>
        <label className="campo">
          <span>Estado</span>
          <select name="estado" defaultValue={sp.estado ?? ""}>
            <option value="">Todos</option>
            {Object.entries(ETIQUETA.estado).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </select>
        </label>
        <button className="boton" type="submit"><Icono nombre="buscar" /> Filtrar</button>
        {Object.keys(sp).length > 0 && <Link className="chico" href="/inventario">Quitar filtros</Link>}
      </form>

      {filas.length === 0 ? (
        <Vacio titulo="Ningún producto coincide con los filtros" />
      ) : (
        <div className="tabla-marco">
          <table className="tabla">
            <thead>
              <tr>
                <th>Producto</th>
                <th>Temperatura</th>
                <th className="num">Disponible</th>
                <th>Nivel</th>
                <th className="num">Mín. / Máx.</th>
                <th className="num">FEFO</th>
                <th className="num">Caducado</th>
                <th>Próximo vencimiento</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((s) => (
                <tr key={s.producto_id}>
                  <td>
                    <Link href={`/inventario?vista=detalle&sku=${s.sku}`} className="codigo">{s.sku}</Link>
                    <br />
                    {s.producto}
                    {s.cliente && <><br /><Link className="chico secundario" href={`/inventario?cliente=${s.cliente_id}`}>{s.cliente}</Link></>}
                  </td>
                  <td><Clase clase={s.clase_temperatura} /></td>
                  <td className="num"><strong>{n(s.cantidad)}</strong> <span className="secundario">{ETIQUETA.unidad[s.unidad]}</span><br /><span className="secundario">{kg(s.peso_kg)}</span></td>
                  <td><Nivel cantidad={s.cantidad} minimo={s.stock_minimo} maximo={s.stock_maximo} estado={s.estado} /></td>
                  <td className="num secundario">{n(s.stock_minimo)} / {n(s.stock_maximo)}</td>
                  <td className="num">{s.cantidad_fefo ? <Link href={`/inventario?vista=detalle&estado=FEFO&sku=${s.sku}`}>{n(s.cantidad_fefo)}</Link> : <span className="secundario">—</span>}</td>
                  <td className="num">{s.cantidad_caducada ? <Link href={`/inventario?vista=detalle&estado=CADUCADO&sku=${s.sku}`} style={{ color: "var(--critico)" }}>{n(s.cantidad_caducada)}</Link> : <span className="secundario">—</span>}</td>
                  <td>{fecha(s.proximo_vencimiento)}</td>
                  <td><Estado estado={s.estado} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

async function VistaDetalle({ empresa, sp, clientes }: { empresa: number; sp: Record<string, string>; clientes: Cliente[] }) {
  const filas = await existencias(empresa, {
    sku: sp.sku, zona: sp.zona, ubicacion: sp.ubicacion, lote: sp.lote, estado: sp.estado,
    cliente: Number(sp.cliente) || undefined,
  });

  return (
    <Panel sinCuerpo>
      <form className="filtros" method="get">
        <input type="hidden" name="vista" value="detalle" />
        <label className="campo"><span>SKU</span><input name="sku" defaultValue={sp.sku} placeholder="CG-ALA" /></label>
        <FiltroCliente clientes={clientes} valor={sp.cliente} />
        <label className="campo"><span>Zona</span><input name="zona" defaultValue={sp.zona} placeholder="CG, RF, SC, CAD…" /></label>
        <label className="campo"><span>Ubicación</span><input name="ubicacion" defaultValue={sp.ubicacion} placeholder="CG-R01-N1-P01" /></label>
        <label className="campo">
          <span>Estado del lote</span>
          <select name="estado" defaultValue={sp.estado ?? ""}>
            <option value="">Todos</option>
            <option value="VIGENTE">Vigente</option>
            <option value="FEFO">FEFO</option>
            <option value="CADUCADO">Caducado</option>
          </select>
        </label>
        <button className="boton" type="submit"><Icono nombre="buscar" /> Filtrar</button>
        <Link className="chico" href="/inventario?vista=detalle">Quitar filtros</Link>
      </form>

      {filas.length === 0 ? (
        <Vacio titulo="No hay estibas con esos filtros" />
      ) : (
        <div className="tabla-marco">
          <table className="tabla">
            <thead>
              <tr>
                <th className="num">Orden</th>
                <th>Producto</th>
                <th>Lote</th>
                <th>Vence</th>
                <th>Estado</th>
                <th>Ubicación</th>
                <th>Estiba</th>
                <th className="num">Cantidad</th>
                <th>Ingreso</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {filas.map((e) => (
                <tr key={e.id} data-resalte={e.estado_lote === "CADUCADO" ? "caducado" : e.estado_lote === "FEFO" ? "fefo" : undefined}>
                  <td className="num"><strong>{e.orden_despacho ?? "—"}</strong></td>
                  <td><span className="codigo">{e.sku}</span><br />{e.producto}{e.cliente && <><br /><span className="chico secundario">{e.cliente}</span></>}</td>
                  <td className="codigo">{e.lote}</td>
                  <td>{fecha(e.fecha_vencimiento)}<br /><span className="secundario">{e.dias_para_vencer < 0 ? `hace ${-e.dias_para_vencer} días` : `${e.dias_para_vencer} días`}</span></td>
                  <td><EstadoLote estado={e.estado_lote} />{e.en_caducados && <><br /><span className="secundario chico">En puesto de caducados</span></>}</td>
                  <td><Link className="codigo" href={`/ubicaciones?zona=${e.zona_codigo}&celda=${e.ubicacion}`}>{e.ubicacion}</Link><br /><span className="secundario">{e.zona}</span></td>
                  <td className="codigo">{e.estiba_codigo || "—"}</td>
                  <td className="num"><strong>{n(e.cantidad)}</strong><br /><span className="secundario">{kg(e.peso_kg)}</span></td>
                  <td className="secundario">{fechaHora(e.fecha_ingreso)}</td>
                  <td>
                    <Link className="boton" data-variante="secundario"
                      href={`/movimientos?nuevo=TRASLADO&sku=${e.sku}&lote=${encodeURIComponent(e.lote)}&origen=${e.ubicacion}&estiba=${encodeURIComponent(e.estiba_codigo)}&cantidad=${e.cantidad}${e.estado_lote === "CADUCADO" && !e.en_caducados ? "&destino=CAD" : ""}`}>
                      {e.estado_lote === "CADUCADO" && !e.en_caducados ? "A caducados" : "Mover"}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
