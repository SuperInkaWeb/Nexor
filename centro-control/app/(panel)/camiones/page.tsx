import Link from "next/link";
import type { Metadata } from "next";
import { listarCamiones } from "@/lib/repos/camiones";
import { listarProductos } from "@/lib/repos/catalogo";
import { listarClientes } from "@/lib/repos/clientes";
import { usuarioDePagina } from "@/lib/pagina";
import { fecha as fechaLarga, n } from "@/lib/formato";
import { NOMBRE_FASE, TONO_FASE, ZONAS_RACK, cronograma, type FaseCamion, type LineaCamion } from "@/lib/recepcion";
import { NOMBRE_ZONA } from "@/lib/simulacion";
import { Encabezado, Insignia, Panel, Vacio } from "@/components/ui";
import { ProgramarCamion, QuitarCamion } from "@/components/recepcion/ProgramarCamion";

export const metadata: Metadata = { title: "Programar camiones" };

const enBogota = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(d);

export default async function Camiones() {
  const usuario = await usuarioDePagina();
  const programa = usuario.puede("movimientos:registrar");
  const hoy = enBogota(new Date());
  const hace7 = enBogota(new Date(Date.now() - 7 * 864e5));

  const [camiones, productos, clientes] = await Promise.all([
    listarCamiones(usuario.empresa.id, hace7),
    programa ? listarProductos(usuario.empresa.id) : Promise.resolve([]),
    programa ? listarClientes(usuario.empresa.id, false) : Promise.resolve([]),
  ]);
  const proximos = camiones.filter((c) => c.fecha >= hoy);
  const anteriores = camiones.filter((c) => c.fecha < hoy).reverse();

  // Proveedores sugeridos: los clientes de la bodega y los que ya se han usado
  const proveedores = [...new Set([...clientes.map((c) => c.nombre), ...camiones.map((c) => c.proveedor).filter(Boolean)])].sort();

  function Tabla({ lista, conAcciones }: { lista: typeof camiones; conAcciones: boolean }) {
    return (
      <div className="tabla-marco">
        <table className="tabla">
          <thead>
            <tr>
              <th>Llegada</th><th>Placa</th><th>Proveedor</th><th>Productos</th>
              <th className="num">Estibas</th><th>Descarga estimada</th><th>Estado</th>
              {conAcciones && <th />}
            </tr>
          </thead>
          <tbody>
            {lista.map((c) => {
              const lineas = (c.datos?.productos as LineaCamion[] | undefined) ?? [];
              const plan = cronograma(c.hora, c.estibas);
              const fase = c.fase as FaseCamion;
              return (
                <tr key={c.id}>
                  <td>
                    <strong>{c.hora}</strong> · {c.fecha === hoy ? "hoy" : fechaLarga(c.fecha)}
                    <br /><span className="secundario chico codigo">{c.id}</span>
                  </td>
                  <td><strong className="codigo">{c.placa || "—"}</strong></td>
                  <td>{c.proveedor || "—"}</td>
                  <td>
                    {lineas.length ? (
                      <ul className="productos-camion">
                        {lineas.map((l) => (
                          <li key={l.sku}>
                            {l.producto || l.sku}: <strong>{n(l.estibas)}</strong> {l.estibas === 1 ? "estiba" : "estibas"}
                            {l.lote && <span className="secundario chico"> · lote {l.lote}</span>}
                            {l.vence && <span className="secundario chico"> · vence {fechaLarga(l.vence)}</span>}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <span className="secundario">Sin detalle: se reparte por zona al recibirlo</span>
                    )}
                  </td>
                  <td className="num">
                    <strong>{n(c.estibas)}</strong>
                    <br />
                    <span className="secundario chico">
                      {ZONAS_RACK.filter((z) => c.mezcla?.[z]).map((z) => `${NOMBRE_ZONA[z]} ${c.mezcla[z]}`).join(" · ")}
                    </span>
                  </td>
                  <td className="secundario">{plan.inicioDescarga}–{plan.finDescarga}<br /><span className="chico">cierre {plan.cierre}</span></td>
                  <td><Insignia tono={TONO_FASE[fase]}>{NOMBRE_FASE[fase] ?? c.fase}</Insignia></td>
                  {conAcciones && <td>{fase === "PROGRAMADO" && <QuitarCamion id={c.id} placa={c.placa} />}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <>
      <Encabezado
        empresa={usuario.empresa.nombre}
        titulo="Programar camiones"
        descripcion="Los camiones que llegan a la bodega: hora, placa, proveedor y los productos que traen. Al llegar, se reciben por el muelle 4 en la Simulación 3D y cada estiba entra al inventario cuando queda en su rack."
        acciones={<Link className="boton" data-variante="secundario" href="/simulacion">Recibir en Simulación 3D</Link>}
      />
      <div className="pila">
        {programa && (
          <Panel titulo="Programar un camión" icono="camion">
            {productos.length ? (
              <ProgramarCamion
                hoy={hoy}
                proveedores={proveedores}
                productos={productos.map((p) => ({ sku: p.sku, nombre: p.nombre, clase_temperatura: p.clase_temperatura, cliente: p.cliente, unidad: p.unidad }))}
              />
            ) : (
              <Vacio titulo="Aún no hay productos">
                Registra los productos en <Link href="/productos">Productos</Link> para poder programar lo que trae cada camión.
              </Vacio>
            )}
          </Panel>
        )}
        <Panel titulo="Próximos camiones" icono="reloj" extra={<span className="chico secundario">{proximos.length}</span>} sinCuerpo>
          {proximos.length ? (
            <Tabla lista={proximos} conAcciones={programa} />
          ) : (
            <Vacio titulo="No hay camiones programados">
              {programa ? "Programa el próximo con el formulario de arriba." : "Cuando un supervisor u operador programe un camión, aparecerá aquí."}
            </Vacio>
          )}
        </Panel>
        {anteriores.length > 0 && (
          <Panel titulo="Últimos 7 días" icono="camion" extra={<span className="chico secundario">{anteriores.length}</span>} sinCuerpo>
            <Tabla lista={anteriores} conAcciones={false} />
          </Panel>
        )}
      </div>
    </>
  );
}
