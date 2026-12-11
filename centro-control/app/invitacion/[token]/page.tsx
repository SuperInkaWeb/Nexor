import type { Metadata } from "next";
import { invitacionPorToken } from "@/lib/repos/usuarios";
import { NOMBRE_ROL } from "@/lib/permisos";
import { fechaHora } from "@/lib/formato";

export const metadata: Metadata = { title: "Invitación" };
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ token: string }> };

export default async function Invitacion({ params }: Props) {
  const { token } = await params;
  const inv = /^[A-Za-z0-9_-]{20,64}$/.test(token) ? await invitacionPorToken(token) : null;

  return (
    <main className="pantalla-centro">
      <div className="tarjeta-centro">
        <span className="termometro" aria-hidden><span /><span /><span /></span>
        {!inv ? (
          <>
            <h1>Invitación no encontrada</h1>
            <p className="secundario">Revisa que el enlace esté completo o pide una nueva invitación al administrador de tu empresa.</p>
          </>
        ) : inv.estado !== "PENDIENTE" ? (
          <>
            <h1>{inv.estado === "ACEPTADA" ? "Esta invitación ya fue aceptada" : inv.estado === "VENCIDA" ? "Esta invitación venció" : "Esta invitación fue revocada"}</h1>
            <p className="secundario">
              {inv.estado === "ACEPTADA"
                ? "Ingresa con tu correo para entrar al centro de control."
                : "Pide al administrador de tu bodega que te envíe una invitación nueva."}
            </p>
            {inv.estado === "ACEPTADA" && <a className="boton" href="/auth/login?returnTo=/tablero">Ingresar</a>}
          </>
        ) : (
          <>
            <div>
              <div className="encabezado-empresa">{inv.empresa}</div>
              <h1>Te invitaron al Centro de Control</h1>
            </div>
            <p className="secundario">
              Entrarás como <strong>{NOMBRE_ROL[inv.rol]}</strong>. Usa exactamente el correo <strong>{inv.email}</strong>;
              al ingresar con ese correo verificado quedarás agregado a la empresa.
            </p>
            <div className="fila">
              <a className="boton" data-tamano="grande" href={`/auth/login?returnTo=/tablero&login_hint=${encodeURIComponent(inv.email)}`}>Ya tengo cuenta: ingresar</a>
              <a className="boton" data-variante="secundario" data-tamano="grande" href={`/auth/login?returnTo=/tablero&screen_hint=signup&login_hint=${encodeURIComponent(inv.email)}`}>Crear mi cuenta</a>
            </div>
            <p className="chico secundario">
              Si creas la cuenta con correo y contraseña, te llegará un mensaje para verificar el correo: confírmalo y vuelve a ingresar.
              La invitación vence el {fechaHora(inv.expira)}.
            </p>
          </>
        )}
      </div>
    </main>
  );
}
