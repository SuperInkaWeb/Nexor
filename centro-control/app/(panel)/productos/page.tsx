import type { Metadata } from "next";
import { listarCategorias, listarProductos } from "@/lib/repos/catalogo";
import { umbralesVencimiento } from "@/lib/repos/inventario";
import { usuarioDePagina } from "@/lib/pagina";
import { ETIQUETA, n } from "@/lib/formato";
import { Clase, Encabezado, Insignia, Panel } from "@/components/ui";
import { EditorCliente, EditorLimites, EditorVencimiento, FormProducto } from "@/components/catalogo/Productos";
import { listarClientes } from "@/lib/repos/clientes";

export const metadata: Metadata = { title: "Productos" };

export default async function Productos() {
  const usuario = await usuarioDePagina();
  const gestiona = usuario.puede("catalogo:gestionar");
  const [productos, categorias, empresa, clientes] = await Promise.all([
    listarProductos(usuario.empresa.id, gestiona),
    listarCategorias(usuario.empresa.id),
    umbralesVencimiento(usuario.empresa.id),
    listarClientes(usuario.empresa.id),
  ]);
  const opcionesCliente = clientes.map((c) => ({ id: c.id, nombre: c.nombre }));

  return (
    <>
      <Encabezado
        empresa={usuario.empresa.nombre}
        titulo="Productos"
        descripcion="Catálogo de referencias de la bodega, cada una con su cliente dueño. La clase de temperatura define en qué zonas se puede guardar cada producto; los mínimos y máximos alimentan las alertas, y el vencimiento de cada producto decide cuándo avisa, cuándo pasa a FEFO y cuándo queda caducado."
      />
      <div className="pila">
        {gestiona && (
          <Panel titulo="Nuevo producto" icono="mas">
            <FormProducto categorias={categorias} empresa={empresa} clientes={opcionesCliente} />
          </Panel>
        )}
        <div className="aviso" data-tono="info">
          La bodega usa <b>{empresa.alerta}</b> días de alerta, <b>{empresa.fefo}</b> de FEFO y <b>{empresa.caducado}</b> de caducado.
          {gestiona ? " Pulsa «Configurar» en un producto para darle sus propios días; " : " Algunos productos pueden tener sus propios días; "}
          los productos marcados «Propio» no siguen los de la bodega.
        </div>
        <Panel titulo="Catálogo" icono="productos" extra={<span className="chico secundario">{productos.length} referencias</span>} sinCuerpo>
          <div className="tabla-marco">
            <table className="tabla">
              <thead>
                <tr>
                  <th>SKU</th><th>Nombre</th><th>Cliente</th><th>Categoría</th><th>Temperatura</th><th>Unidad</th>
                  <th className="num">Peso</th>
                  <th>Vencimiento <span className="secundario chico">alerta · FEFO · caducado</span></th>
                  <th>{gestiona ? "Mínimo · máximo" : "Mín. / Máx."}</th>
                </tr>
              </thead>
              <tbody>
                {productos.map((p) => (
                  <tr key={p.id} style={p.activo ? undefined : { opacity: 0.6 }}>
                    <td className="codigo">{p.sku}{!p.activo && <><br /><Insignia>Inactivo</Insignia></>}</td>
                    <td>{p.nombre}</td>
                    <td>{gestiona ? <EditorCliente producto={p} clientes={opcionesCliente} /> : (p.cliente ?? <span className="secundario">De la bodega</span>)}</td>
                    <td>{p.categoria ?? "—"}</td>
                    <td><Clase clase={p.clase_temperatura} /></td>
                    <td>{ETIQUETA.unidad[p.unidad]}</td>
                    <td className="num">{p.peso_unidad_kg} kg</td>
                    <td>
                      <EditorVencimiento producto={p} empresa={empresa} editable={gestiona} />
                      {p.vida_util_dias && <div className="chico secundario">Vida útil {p.vida_util_dias} días</div>}
                    </td>
                    <td>
                      {gestiona
                        ? <EditorLimites producto={p} />
                        : `${n(p.stock_minimo)} / ${n(p.stock_maximo)}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
    </>
  );
}
