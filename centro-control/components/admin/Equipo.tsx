"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, datosFormulario } from "@/lib/cliente";
import { Icono } from "@/components/ui/Icono";
import { ROLES, mensajeDe, BotonCopiar, enlaceCorreo, type Envio } from "./comun";

// Equipo e invitaciones: roles de cada persona, invitaciones por correo.

export function EditorMiembro({ id, rol, activo, esYo }: { id: number; rol: string; activo: boolean; esYo: boolean }) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string>();

  async function guardar(cambios: { rol?: string; activo?: boolean }) {
    setOcupado(true);
    setError(undefined);
    try {
      await api("PATCH", `/api/v1/miembros/${id}`, cambios);
      router.refresh();
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="fila">
      <select aria-label="Rol" defaultValue={rol} disabled={ocupado || esYo || !activo} onChange={(e) => guardar({ rol: e.target.value })}>
        {ROLES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
      {!esYo && (
        <button className="boton" data-variante={activo ? "peligro" : "secundario"} disabled={ocupado} onClick={() => guardar({ activo: !activo })}>
          {activo ? "Retirar de la bodega" : "Reincorporar"}
        </button>
      )}
      {esYo && <span className="chico secundario">Tu cuenta</span>}
      {error && <span className="campo-error">{error}</span>}
    </div>
  );
}


export function FormInvitacion({ empresa, invita }: { empresa: string; invita: string }) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string>();
  const [creada, setCreada] = useState<{ email: string; rol: string; enlace: string; correo: Envio }>();

  return (
    <div className="pila" style={{ gap: 12 }}>
      <form
        className="formulario"
        onSubmit={async (ev) => {
          ev.preventDefault();
          const form = ev.currentTarget;
          setOcupado(true);
          setError(undefined);
          try {
            const r = await api<{ email: string; rol: string; enlace: string; correo: Envio }>("POST", "/api/v1/invitaciones", datosFormulario(form));
            setCreada(r);
            form.reset();
            router.refresh();
          } catch (e) {
            setError(mensajeDe(e));
          } finally {
            setOcupado(false);
          }
        }}
      >
        <label className="campo" style={{ gridColumn: "span 2" }}>
          <span>Correo de la persona</span>
          <input name="email" type="email" required placeholder="nombre@empresa.com" autoComplete="off" />
        </label>
        <label className="campo">
          <span>Rol</span>
          <select name="rol" defaultValue="operador">
            {ROLES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </select>
        </label>
        <div className="formulario-acciones">
          <button className="boton" type="submit" disabled={ocupado}><Icono nombre="correo" /> {ocupado ? "Enviando…" : "Enviar invitación"}</button>
          <span className="campo-ayuda">Le llega un correo con el enlace. Al entrar con ese mismo correo (verificado) queda agregada sola.</span>
          {error && <span className="campo-error">{error}</span>}
        </div>
      </form>
      {creada && (creada.correo.enviado ? (
        <div className="aviso" data-tono="correcto" role="status">
          <div style={{ marginBottom: 8 }}>
            Correo de invitación enviado a <strong>{creada.email}</strong>. Si no lo ve, que revise <em>Spam</em> o <em>Promociones</em>; también puedes compartir el enlace:
          </div>
          <BotonCopiar texto={creada.enlace} />
        </div>
      ) : (
        <div className="aviso" data-tono="advertencia" role="status">
          <div style={{ marginBottom: 8 }}>
            La invitación para <strong>{creada.email}</strong> quedó creada, pero el correo no se envió: {creada.correo.motivo}.
            Comparte el enlace por otro medio (WhatsApp, chat o tu correo):
          </div>
          <div className="fila">
            <BotonCopiar texto={creada.enlace} />
            <a className="boton" data-variante="secundario" href={enlaceCorreo({ ...creada, empresa, invita })}><Icono nombre="correo" /> Abrir mi programa de correo</a>
          </div>
        </div>
      ))}
    </div>
  );
}

export function AccionesInvitacion({ id, email, rol, enlace, empresa, invita, correoActivo }: { id: number; email: string; rol: string; enlace: string; empresa: string; invita: string; correoActivo: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [estado, setEstado] = useState<"listo" | "enviando" | "enviado">("listo");
  return (
    <span className="fila">
      {correoActivo ? (
        <button
          className="boton"
          data-variante="secundario"
          disabled={estado === "enviando"}
          onClick={async () => {
            setEstado("enviando");
            setError(undefined);
            try {
              const r = await api<{ correo: Envio }>("POST", `/api/v1/invitaciones/${id}/reenviar`);
              if (r.correo.enviado) setEstado("enviado");
              else { setEstado("listo"); setError(r.correo.motivo); }
            } catch (e) {
              setEstado("listo");
              setError(mensajeDe(e));
            }
          }}
        >
          <Icono nombre={estado === "enviado" ? "check" : "correo"} /> {estado === "enviando" ? "Enviando…" : estado === "enviado" ? "Reenviado" : "Reenviar"}
        </button>
      ) : (
        <a className="boton" data-variante="secundario" href={enlaceCorreo({ email, rol, enlace, empresa, invita })} title="Abrir correo"><Icono nombre="correo" /> Reenviar</a>
      )}
      <BotonCopiar texto={enlace} etiqueta="Enlace" />
      <button
        className="boton"
        data-variante="peligro"
        onClick={async () => {
          try { await api("DELETE", `/api/v1/invitaciones/${id}`); router.refresh(); } catch (e) { setError(mensajeDe(e)); }
        }}
      >
        Revocar
      </button>
      {error && <span className="campo-error">{error}</span>}
    </span>
  );
}
