import type { Metadata } from "next";
import { listarEmpresas } from "@/lib/repos/empresas";
import { usuarioDePagina } from "@/lib/pagina";
import { fechaHora, n } from "@/lib/formato";
import { Encabezado, Insignia, Panel, SinAcceso } from "@/components/ui";
import { EstadoBodega, FormBodega } from "@/components/admin/Bodegas";

export const metadata: Metadata = { title: "Bodegas" };

export default async function Bodegas() {
  const yo = await usuarioDePagina();
  if (!yo.superadmin) return <SinAcceso />;
  const empresas = await listarEmpresas();

  return (
    <>
      <Encabezado
        titulo="Bodegas"
        descripcion="Cada bodega es un espacio cerrado con su propio dueño: catálogo, clientes, inventario, equipo y robots. Ninguna bodega ve los datos de otra. Las bodegas también se registran solas al ingresar."
      />
      <div className="pila">
        <Panel titulo="Nueva bodega" icono="mas">
          <FormBodega invita={yo.nombre} />
        </Panel>
        <Panel titulo="Bodegas en la plataforma" icono="empresas" extra={<span className="chico secundario">{empresas.length}</span>} sinCuerpo>
          <div className="tabla-marco">
            <table className="tabla">
              <thead>
                <tr><th>Empresa</th><th>Sector</th><th className="num">Personas</th><th className="num">Invitaciones</th><th className="num">Productos</th><th className="num">Ubicaciones</th><th>Creada</th><th>Estado</th><th /></tr>
              </thead>
              <tbody>
                {empresas.map((e) => (
                  <tr key={e.id}>
                    <td>
                      <span className="fila"><span className="empresa-inicial" style={{ ["--color-empresa" as string]: e.color, width: 26, height: 26, fontSize: 11 }}>{e.nombre.slice(0, 2).toUpperCase()}</span>
                        <span><strong>{e.nombre}</strong>{e.nit && <><br /><span className="secundario chico">NIT {e.nit}</span></>}</span></span>
                    </td>
                    <td>{e.sector ?? "—"}</td>
                    <td className="num">{n(e.miembros)}</td>
                    <td className="num">{n(e.invitaciones_pendientes)}</td>
                    <td className="num">{n(e.productos)}</td>
                    <td className="num">{n(e.ubicaciones)}</td>
                    <td className="secundario">{fechaHora(e.creado)}</td>
                    <td>{e.activa ? <Insignia tono="correcto">Activa</Insignia> : <Insignia>Suspendida</Insignia>}</td>
                    <td><EstadoBodega id={e.id} activa={e.activa} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="chico secundario" style={{ padding: "12px 24px" }}>
            Para invitar personas a una empresa, cámbiate a ella con el selector de la barra lateral y entra a Equipo e invitaciones.
          </p>
        </Panel>
      </div>
    </>
  );
}
