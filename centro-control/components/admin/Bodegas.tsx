"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, datosFormulario } from "@/lib/cliente";
import { Icono } from "@/components/ui/Icono";
import { mensajeDe, BotonCopiar, enlaceCorreo, type Envio } from "./comun";

// Bodegas de la plataforma (solo el administrador de la plataforma).

export function FormBodega({ invita }: { invita: string }) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string>();
  const [creada, setCreada] = useState<{ nombre: string; email?: string; enlace: string | null; correo: Envio | null }>();

  return (
    <div className="pila" style={{ gap: 12 }}>
      <form
        className="formulario"
        onSubmit={async (ev) => {
          ev.preventDefault();
          const form = ev.currentTarget;
          const d = datosFormulario(form);
          setOcupado(true);
          setError(undefined);
          try {
            const r = await api<{ enlace_invitacion: string | null; correo: Envio | null }>("POST", "/api/v1/empresas", {
              ...d, bodega_estandar: (form.elements.namedItem("bodega_estandar") as HTMLInputElement).checked,
            });
            setCreada({ nombre: d.nombre, email: d.email_admin, enlace: r.enlace_invitacion, correo: r.correo });
            form.reset();
            router.refresh();
          } catch (e) {
            setError(mensajeDe(e));
          } finally {
            setOcupado(false);
          }
        }}
      >
        <label className="campo" style={{ gridColumn: "span 2" }}><span>Nombre de la bodega</span><input name="nombre" required placeholder="Frigorífico del Norte S.A.S." /></label>
        <label className="campo"><span>NIT</span><input name="nit" placeholder="900.000.000-0" /></label>
        <label className="campo"><span>Sector</span><input name="sector" placeholder="Avícola, lácteos, cárnicos…" /></label>
        <label className="campo" style={{ gridColumn: "span 2" }}>
          <span>Correo del gerente o administrador de la bodega</span>
          <input name="email_admin" type="email" placeholder="gerente@empresa.com" />
          <span className="campo-ayuda">Recibe una invitación con rol de administrador</span>
        </label>
        <label className="campo" style={{ alignSelf: "center" }}>
          <span className="fila"><input type="checkbox" name="bodega_estandar" defaultChecked /> Crear bodega estándar</span>
          <span className="campo-ayuda">Recepción, congelados, refrigerados, secos, caducados y 4 muelles</span>
        </label>
        <div className="formulario-acciones">
          <button className="boton" type="submit" disabled={ocupado}><Icono nombre="empresas" /> {ocupado ? "Creando…" : "Crear bodega"}</button>
          {error && <span className="campo-error">{error}</span>}
        </div>
      </form>
      {creada && (
        <div className="aviso" data-tono="correcto" role="status">
          <div style={{ marginBottom: creada.enlace ? 8 : 0 }}>
            Bodega <strong>{creada.nombre}</strong> creada.
            {creada.correo?.enviado && <> Invitación enviada por correo a <strong>{creada.email}</strong>.</>}
            {creada.correo && !creada.correo.enviado && <> La invitación no se pudo enviar por correo ({creada.correo.motivo}); comparte el enlace.</>}
          </div>
          {creada.enlace && creada.email && !creada.correo?.enviado && (
            <div className="fila">
              <a className="boton" href={enlaceCorreo({ email: creada.email, empresa: creada.nombre, rol: "admin", enlace: creada.enlace, invita })}>
                <Icono nombre="correo" /> Enviar invitación al administrador
              </a>
              <BotonCopiar texto={creada.enlace} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function EstadoBodega({ id, activa }: { id: number; activa: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string>();
  return (
    <span className="fila">
      <button
        className="boton"
        data-variante={activa ? "peligro" : "secundario"}
        onClick={async () => {
          try { await api("PATCH", `/api/v1/empresas/${id}`, { activa: !activa }); router.refresh(); } catch (e) { setError(mensajeDe(e)); }
        }}
      >
        {activa ? "Suspender" : "Reactivar"}
      </button>
      {error && <span className="campo-error">{error}</span>}
    </span>
  );
}
