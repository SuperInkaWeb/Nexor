import Link from "next/link";
import type { Metadata } from "next";
import { caducadosEnPuesto, caducadosPendientes, umbralesVencimiento } from "@/lib/repos/inventario";
import { usuarioDePagina } from "@/lib/pagina";
import { fecha, kg, n } from "@/lib/formato";
import type { Existencia } from "@/lib/tipos";
import { Encabezado, Panel, Vacio } from "@/components/ui";
import { BotonTrasladar } from "@/components/inventario/BotonTrasladar";

export const metadata: Metadata = { title: "Caducados" };

function Tabla({ filas, accion }: { filas: Existencia[]; accion?: (e: Existencia) => React.ReactNode }) {
  return (
    <div className="tabla-marco">
      <table className="tabla">
        <thead>
          <tr><th>Producto</th><th>Lote</th><th>Venció / vence</th><th>Ubicación</th><th>Estiba</th><th className="num">Cantidad</th>{accion && <th />}</tr>
        </thead>
        <tbody>
          {filas.map((e) => (
            <tr key={e.id} data-resalte={accion ? "caducado" : undefined}>
              <td><span className="codigo">{e.sku}</span><br />{e.producto}</td>
              <td className="codigo">{e.lote}</td>
              <td>{fecha(e.fecha_vencimiento)}<br /><span className="secundario">{e.dias_para_vencer < 0 ? `hace ${-e.dias_para_vencer} días` : e.dias_para_vencer === 0 ? "hoy" : `en ${e.dias_para_vencer} días`}</span></td>
              <td><span className="codigo">{e.ubicacion}</span><br /><span className="secundario">{e.zona}</span></td>
              <td className="codigo">{e.estiba_codigo || "—"}</td>
              <td className="num"><strong>{n(e.cantidad)}</strong><br /><span className="secundario">{kg(e.peso_kg)}</span></td>
              {accion && <td>{accion(e)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function Caducados() {
  const u = await usuarioDePagina();
  const [pendientes, enPuesto, umbral] = await Promise.all([
    caducadosPendientes(u.empresa.id), caducadosEnPuesto(u.empresa.id), umbralesVencimiento(u.empresa.id),
  ]);
  const mueve = u.puede("movimientos:registrar");

  return (
    <>
      <Encabezado
        empresa={u.empresa.nombre}
        titulo="Caducados"
        descripcion={`Un lote se marca caducado cuando le faltan ${umbral.caducado} días o menos para vencer: deja de contar como disponible, no se despacha y debe ir al puesto de caducados.`}
      />
      <div className="pila">
        {pendientes.length > 0 ? (
          <div className="banda" role="alert">
            <span><strong>{pendientes.length} {pendientes.length === 1 ? "estiba por trasladar" : "estibas por trasladar"}.</strong> El AGV puede consultarlas en <span className="codigo">GET /api/v1/caducados</span>.</span>
            <BotonTrasladar pendientes={pendientes.length} puede={mueve} />
          </div>
        ) : (
          <div className="banda" data-tono="correcto"><span><strong>Nada pendiente.</strong> Todos los lotes caducados están en el puesto de caducados.</span></div>
        )}

        <Panel titulo="Pendientes de trasladar" icono="traslado" extra={<span className="chico secundario">{pendientes.length} estibas</span>} sinCuerpo>
          {pendientes.length === 0 ? (
            <Vacio titulo="Sin pendientes" />
          ) : (
            <Tabla
              filas={pendientes}
              accion={mueve ? (e) => (
                <Link className="boton" data-variante="critico"
                  href={`/movimientos?nuevo=TRASLADO&sku=${e.sku}&lote=${encodeURIComponent(e.lote)}&origen=${e.ubicacion}&estiba=${encodeURIComponent(e.estiba_codigo)}&cantidad=${e.cantidad}&destino=CAD`}>
                  Trasladar esta
                </Link>
              ) : undefined}
            />
          )}
        </Panel>

        <Panel titulo="En el puesto de caducados" icono="caducados" extra={<span className="chico secundario">{enPuesto.length} estibas</span>} sinCuerpo>
          {enPuesto.length === 0 ? (
            <Vacio titulo="El puesto de caducados está vacío" />
          ) : (
            <Tabla
              filas={enPuesto}
              accion={mueve ? (e) => (
                <Link className="boton" data-variante="secundario"
                  href={`/movimientos?nuevo=SALIDA&sku=${e.sku}&lote=${encodeURIComponent(e.lote)}&origen=${e.ubicacion}&estiba=${encodeURIComponent(e.estiba_codigo)}&cantidad=${e.cantidad}`}>
                  Dar de baja
                </Link>
              ) : undefined}
            />
          )}
        </Panel>
      </div>
    </>
  );
}
