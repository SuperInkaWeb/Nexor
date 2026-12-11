import { headers } from "next/headers";
import type { Metadata } from "next";
import { listarInvitaciones, listarMiembros } from "@/lib/repos/usuarios";
import { usuarioDePagina } from "@/lib/pagina";
import { DESCRIPCION_ROL, NOMBRE_ROL, ROLES } from "@/lib/permisos";
import { fechaHora, hace } from "@/lib/formato";
import { Encabezado, Insignia, Panel, SinAcceso, Vacio } from "@/components/ui";
import { AccionesInvitacion, EditorMiembro, FormInvitacion } from "@/components/admin/Equipo";
import { PruebaCorreo } from "@/components/admin/Correo";
import { correoConfigurado } from "@/lib/correo";

export const metadata: Metadata = { title: "Equipo e invitaciones" };

const TONO_INV: Record<string, string | undefined> = { PENDIENTE: "primario", ACEPTADA: "correcto", REVOCADA: undefined, VENCIDA: "advertencia" };

export default async function Equipo() {
  const yo = await usuarioDePagina();
  if (!yo.puede("usuarios:gestionar")) return <SinAcceso />;
  const [miembros, invitaciones] = await Promise.all([listarMiembros(yo.empresa.id), listarInvitaciones(yo.empresa.id)]);
  const h = await headers();
  const origen = process.env.APP_BASE_URL || `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  const pendientes = invitaciones.filter((i) => i.estado === "PENDIENTE");
  const correoActivo = correoConfigurado();

  return (
    <>
      <Encabezado
        empresa={yo.empresa.nombre}
        titulo="Equipo e invitaciones"
        descripcion="Invita a cada persona con su correo y el rol que necesita. Al ingresar con ese correo verificado queda agregada a esta bodega sin más pasos."
      />
      <div className="pila">
        <Panel titulo="Invitar a alguien" icono="correo" extra={<PruebaCorreo activo={correoActivo} remitente={process.env.SMTP_USUARIO ?? null} />}>
          <FormInvitacion empresa={yo.empresa.nombre} invita={yo.nombre} />
        </Panel>

        <Panel titulo="Invitaciones" icono="correo" extra={<span className="chico secundario">{pendientes.length} pendientes</span>} sinCuerpo>
          {invitaciones.length === 0 ? (
            <Vacio titulo="Aún no has invitado a nadie">Las invitaciones que crees aparecerán aquí con su estado.</Vacio>
          ) : (
            <div className="tabla-marco">
              <table className="tabla">
                <thead><tr><th>Correo</th><th>Rol</th><th>Estado</th><th>Creada</th><th>Vence</th><th /></tr></thead>
                <tbody>
                  {invitaciones.map((i) => (
                    <tr key={i.id}>
                      <td><strong>{i.email}</strong>{i.invitado_por && <><br /><span className="secundario chico">por {i.invitado_por}</span></>}</td>
                      <td>{NOMBRE_ROL[i.rol]}</td>
                      <td><Insignia tono={TONO_INV[i.estado]}>{i.estado.charAt(0) + i.estado.slice(1).toLowerCase()}</Insignia></td>
                      <td className="secundario">{fechaHora(i.creado)}</td>
                      <td className="secundario">{i.estado === "PENDIENTE" ? fechaHora(i.expira) : "—"}</td>
                      <td>
                        {i.estado === "PENDIENTE" && (
                          <AccionesInvitacion id={i.id} email={i.email} rol={i.rol} enlace={`${origen}/invitacion/${i.token}`} empresa={yo.empresa.nombre} invita={yo.nombre} correoActivo={correoActivo} />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel titulo="Personas con acceso" icono="equipo" extra={<span className="chico secundario">{miembros.filter((m) => m.activo).length} activas</span>} sinCuerpo>
          {miembros.length === 0 ? (
            <Vacio titulo="Nadie ha aceptado todavía">Cuando una invitación se acepte, la persona aparecerá aquí.</Vacio>
          ) : (
            <div className="tabla-marco">
              <table className="tabla">
                <thead><tr><th>Nombre</th><th>Correo</th><th>Último acceso</th><th>Estado</th><th>Rol</th></tr></thead>
                <tbody>
                  {miembros.map((m) => (
                    <tr key={m.id}>
                      <td><strong>{m.nombre}</strong></td>
                      <td>{m.email}</td>
                      <td className="secundario">{hace(m.ultimo_acceso)}</td>
                      <td>{m.activo ? <Insignia tono="correcto">Activa</Insignia> : <Insignia>Retirada</Insignia>}</td>
                      <td><EditorMiembro id={m.id} rol={m.rol} activo={m.activo} esYo={m.id === yo.id} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel titulo="Qué puede hacer cada rol" icono="claves" sinCuerpo>
          <div className="tabla-marco">
            <table className="tabla">
              <tbody>
                {ROLES.map((r) => (
                  <tr key={r}><td style={{ width: 220 }}><strong>{NOMBRE_ROL[r]}</strong></td><td>{DESCRIPCION_ROL[r]}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
    </>
  );
}
