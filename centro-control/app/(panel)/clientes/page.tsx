import Link from "next/link";
import type { Metadata } from "next";
import { listarClientes } from "@/lib/repos/clientes";
import { usuarioDePagina } from "@/lib/pagina";
import { n } from "@/lib/formato";
import { Encabezado, Insignia, Panel, Vacio } from "@/components/ui";
import { EstadoCliente, FormCliente } from "@/components/catalogo/Clientes";

export const metadata: Metadata = { title: "Clientes" };

export default async function Clientes() {
  const usuario = await usuarioDePagina();
  const gestiona = usuario.puede("catalogo:gestionar");
  const clientes = await listarClientes(usuario.empresa.id, gestiona);

  return (
    <>
      <Encabezado
        empresa={usuario.empresa.nombre}
        titulo="Clientes"
        descripcion="Las empresas dueñas de la mercancía que guarda esta bodega. Cada producto pertenece a un cliente, y así ves el inventario, los vencimientos y los caducados de cada uno. Solo los ve esta bodega."
      />
      <div className="pila">
        {gestiona && (
          <Panel titulo="Nuevo cliente" icono="mas">
            <FormCliente />
          </Panel>
        )}
        <Panel titulo="Clientes de la bodega" icono="empresas" extra={<span className="chico secundario">{clientes.length}</span>} sinCuerpo>
          {clientes.length === 0 ? (
            <Vacio titulo="Aún no hay clientes">
              Registra las empresas que te entregan mercancía y luego asigna cada producto a su cliente en <Link href="/productos">Productos</Link>.
            </Vacio>
          ) : (
            <div className="tabla-marco">
              <table className="tabla">
                <thead>
                  <tr>
                    <th>Cliente</th><th>Contacto</th>
                    <th className="num">Productos</th><th className="num">Unidades</th><th className="num">Estibas</th>
                    <th className="num">FEFO</th><th className="num">Caducadas</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {clientes.map((c) => (
                    <tr key={c.id} style={c.activo ? undefined : { opacity: 0.6 }}>
                      <td>
                        <strong>{c.nombre}</strong>
                        {!c.activo && <> <Insignia>Inactivo</Insignia></>}
                        {c.nit && <><br /><span className="secundario chico">NIT {c.nit}</span></>}
                      </td>
                      <td className="secundario">
                        {c.contacto ?? "—"}
                        {c.telefono && <><br />{c.telefono}</>}
                        {c.email && <><br />{c.email}</>}
                      </td>
                      <td className="num">{n(c.productos)}</td>
                      <td className="num"><strong>{n(c.unidades)}</strong></td>
                      <td className="num">{n(c.estibas)}</td>
                      <td className="num">{c.estibas_fefo ? <Link href={`/inventario?vista=detalle&estado=FEFO&cliente=${c.id}`}>{n(c.estibas_fefo)}</Link> : <span className="secundario">—</span>}</td>
                      <td className="num">{c.estibas_caducadas ? <Link href={`/inventario?vista=detalle&estado=CADUCADO&cliente=${c.id}`} style={{ color: "var(--critico)" }}>{n(c.estibas_caducadas)}</Link> : <span className="secundario">—</span>}</td>
                      <td>
                        <div className="fila" style={{ gap: 6, flexWrap: "nowrap" }}>
                          <Link className="boton" data-variante="secundario" href={`/inventario?cliente=${c.id}`}>Ver inventario</Link>
                          {gestiona && <EstadoCliente cliente={c} />}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
    </>
  );
}
