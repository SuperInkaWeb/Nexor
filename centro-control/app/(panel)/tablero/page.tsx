import Link from "next/link";
import type { Metadata } from "next";
import { ocupacionZonas, resumen, umbralesVencimiento } from "@/lib/repos/inventario";
import { listar as listarAlertas } from "@/lib/repos/alertas";
import { listar as listarMovimientos } from "@/lib/repos/movimientos";
import { usuarioDePagina } from "@/lib/pagina";
import { ETIQUETA, fechaHora, kg, n, n1, temperatura } from "@/lib/formato";
import { AccionRapida, Encabezado, Indicador, Panel, Severidad, TipoMovimiento, Vacio } from "@/components/ui";
import { BotonTrasladar } from "@/components/inventario/BotonTrasladar";

export const metadata: Metadata = { title: "Tablero" };

export default async function Tablero() {
  const u = await usuarioDePagina();
  const emp = u.empresa.id;
  const primerNombre = u.nombre.split(" ")[0];
  const [r, zonas, alertas, movs, umbral] = await Promise.all([
    resumen(emp), ocupacionZonas(emp), listarAlertas(emp), listarMovimientos({ empresa: emp, pagina: 1, por_pagina: 8 }),
    umbralesVencimiento(emp),
  ]);
  const registra = u.puede("movimientos:registrar");

  return (
    <>
      <Encabezado
        empresa={u.empresa.nombre}
        titulo={`Hola, ${primerNombre}`}
        descripcion="Así está la bodega ahora mismo. Toca cualquier tarjeta para ver el detalle, o pregúntale al asistente con el botón de abajo a la derecha."
      />

      <div className="pila">
        {r.caducados_pendientes > 0 ? (
          <div className="banda" role="alert">
            <span>
              <strong>{r.caducados_pendientes} {r.caducados_pendientes === 1 ? "estiba caducada" : "estibas caducadas"}</strong> siguen en racks.
              Los lotes a {umbral.caducado} días o menos de vencer deben ir al puesto de caducados.{" "}
              <Link href="/caducados">Ver cuáles</Link>
            </span>
            <BotonTrasladar pendientes={r.caducados_pendientes} puede={registra} />
          </div>
        ) : null}

        <div className="indicadores">
          <Indicador href="/ubicaciones" icono="ubicaciones" valor={n1(r.ocupacion)} unidad="%"
            etiqueta={`Ocupación de racks · ${n(r.ubicaciones_ocupadas)} de ${n(r.ubicaciones)}`} />
          <Indicador href="/inventario" icono="inventario" valor={kg(r.peso_kg)}
            etiqueta={`Disponible · ${n(r.unidades)} unidades en ${n(r.estibas)} estibas`} />
          <Indicador href="/inventario?vista=detalle&estado=FEFO" icono="reloj" valor={n(r.estibas_fefo)}
            tono={r.estibas_fefo ? "advertencia" : "correcto"} etiqueta={`Estibas FEFO · vencen en ≤ ${umbral.fefo} días`} />
          <Indicador href="/alertas?severidad=CRITICA" icono="alertas" valor={n(r.alertas_criticas)}
            tono={r.alertas_criticas ? "critico" : "correcto"} etiqueta={`Alertas críticas · ${n(r.alertas_advertencia)} advertencias`} />
          <Indicador href="/movimientos" icono="movimientos" valor={n(r.movimientos_hoy)} etiqueta="Movimientos hoy" />
        </div>

        {registra && (
          <div className="acciones">
            <AccionRapida href="/movimientos?nuevo=ENTRADA" icono="entrada" titulo="Registrar entrada" detalle="Estiba que llega a bodega" color="var(--correcto)" />
            <AccionRapida href="/movimientos?nuevo=TRASLADO" icono="traslado" titulo="Mover estiba" detalle="Entre racks, zonas o muelles" color="var(--primario)" />
            <AccionRapida href="/movimientos?nuevo=SALIDA" icono="camion" titulo="Despachar" detalle="Sale con orden FEFO / FIFO" color="var(--despacho)" />
            <AccionRapida href="/caducados" icono="caducados" titulo="Caducados" detalle="Puesto de caducados" color="var(--caducados)" />
          </div>
        )}

        <Panel titulo="Zonas de la bodega" icono="ubicaciones" extra={<Link href="/ubicaciones" className="chico">Abrir mapa</Link>} sinCuerpo>
          <div className="zonas">
            {zonas.map((z) => (
              <Link key={z.codigo} href={`/ubicaciones?zona=${z.codigo}`} className="zona" style={{ ["--color-zona" as string]: z.color }}>
                <span className="zona-banda" aria-hidden />
                <span>
                  <span className="zona-nombre">{z.nombre}</span>
                  <br />
                  <span className="zona-temp">{ETIQUETA.zonaTipo[z.tipo]}{temperatura(z.temp_min, z.temp_max) && ` · ${temperatura(z.temp_min, z.temp_max)}`}</span>
                </span>
                <span className="barra" role="img" aria-label={`${z.porcentaje}% ocupado`}>
                  <span style={{ width: `${Math.max(z.porcentaje, 0.5)}%` }} />
                </span>
                <span className="num">
                  <strong>{n1(z.porcentaje)} %</strong>
                  <br />
                  <span className="chico secundario">{z.ocupadas}/{z.ubicaciones}</span>
                </span>
              </Link>
            ))}
          </div>
        </Panel>

        <div className="rejilla-2">
          <Panel titulo="Alertas" icono="alertas" extra={<Link href="/alertas" className="chico">Ver todas ({alertas.length})</Link>} sinCuerpo>
            {alertas.length === 0 ? (
              <Vacio titulo="Todo en orden">El stock está dentro de los mínimos y no hay lotes por vencer.</Vacio>
            ) : (
              <ul className="alertas">
                {alertas.slice(0, 6).map((a) => (
                  <li key={a.id} className="alerta" data-severidad={a.severidad}>
                    <span className="alerta-marca" aria-hidden />
                    <span>
                      <span className="alerta-titulo">{a.titulo}</span>
                      <br />
                      <span className="alerta-detalle">{a.detalle}</span>
                    </span>
                    <Severidad severidad={a.severidad} />
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel titulo="Actividad reciente" icono="movimientos" extra={<Link href="/movimientos" className="chico">Historial completo</Link>} sinCuerpo>
            {movs.filas.length === 0 ? (
              <Vacio titulo="Aún no hay movimientos">Las entradas, traslados y salidas aparecerán aquí.</Vacio>
            ) : (
              <div className="tabla-marco">
                <table className="tabla">
                  <tbody>
                    {movs.filas.map((m) => (
                      <tr key={m.id}>
                        <td className="secundario" style={{ whiteSpace: "nowrap" }}>{fechaHora(m.creado)}</td>
                        <td><TipoMovimiento tipo={m.tipo} /></td>
                        <td>
                          <span className="codigo">{m.sku}</span>
                          <br />
                          <span className="secundario">{m.origen ?? "—"} → {m.destino ?? "—"}</span>
                        </td>
                        <td className="num">{n(m.cantidad)}</td>
                        <td className="secundario">{m.dispositivo ?? m.actor ?? ETIQUETA.actor[m.actor_tipo]}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}
