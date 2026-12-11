import type { Metadata } from "next";
import { listarApiKeys } from "@/lib/repos/usuarios";
import { usuarioDePagina } from "@/lib/pagina";
import { fechaHora, hace } from "@/lib/formato";
import { Encabezado, Insignia, Panel, SinAcceso, Vacio } from "@/components/ui";
import { FormEquipo, RevocarClave } from "@/components/admin/Robots";

export const metadata: Metadata = { title: "Robots y claves" };

export default async function Equipos() {
  const yo = await usuarioDePagina();
  if (!yo.puede("apikeys:gestionar")) return <SinAcceso />;
  const claves = await listarApiKeys(yo.empresa.id);

  return (
    <>
      <Encabezado
        empresa={yo.empresa.nombre}
        titulo="Robots y claves"
        descripcion="El AMR, los AGV, el brazo clasificador y la estación de inventario se conectan a la API con una clave propia de esta bodega. Cada movimiento queda firmado con el equipo que lo hizo."
      />
      <div className="pila">
        <Panel titulo="Nueva clave de equipo" icono="claves">
          <FormEquipo />
        </Panel>
        <Panel titulo="Claves de esta bodega" icono="robot" sinCuerpo>
          {claves.length === 0 ? (
            <Vacio titulo="Aún no hay equipos conectados">Crea una clave por cada robot o estación.</Vacio>
          ) : (
            <div className="tabla-marco">
              <table className="tabla">
                <thead><tr><th>Equipo</th><th>Descripción</th><th>Clave</th><th>Último uso</th><th>Creada</th><th>Estado</th><th /></tr></thead>
                <tbody>
                  {claves.map((k) => (
                    <tr key={k.id}>
                      <td className="codigo"><strong>{k.dispositivo}</strong></td>
                      <td>{k.nombre}</td>
                      <td className="codigo secundario">{k.prefijo}…</td>
                      <td>{hace(k.ultimo_uso)}</td>
                      <td className="secundario">{fechaHora(k.creado)}{k.creado_por && <><br />{k.creado_por}</>}</td>
                      <td>{k.activo ? <Insignia tono="correcto">Activa</Insignia> : <Insignia>Revocada</Insignia>}</td>
                      <td>{k.activo && <RevocarClave id={k.id} dispositivo={k.dispositivo} />}</td>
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
