"use client";

import { useState } from "react";
import { api } from "@/lib/cliente";
import { Icono } from "@/components/ui/Icono";
import { mensajeDe, type Envio } from "./comun";

// Estado del envío de correos de invitación.

export function PruebaCorreo({ activo, remitente }: { activo: boolean; remitente: string | null }) {
  const [estado, setEstado] = useState<"listo" | "enviando">("listo");
  const [aviso, setAviso] = useState<{ tono: string; texto: string }>();
  return (
    <div className="pila" style={{ gap: 12 }}>
      <div className="fila">
        {activo
          ? <span className="insignia" data-tono="correcto">Activo · se envía desde {remitente}</span>
          : <span className="insignia" data-tono="advertencia">No configurado · las invitaciones se comparten con el enlace</span>}
        {activo && (
          <button
            className="boton"
            data-variante="secundario"
            disabled={estado === "enviando"}
            onClick={async () => {
              setEstado("enviando");
              setAviso(undefined);
              try {
                const r = await api<{ para: string; correo: Envio }>("POST", "/api/v1/correo/prueba");
                setAviso(r.correo.enviado
                  ? { tono: "correcto", texto: `Correo de prueba enviado a ${r.para}. Revisa tu bandeja (y Spam).` }
                  : { tono: "critico", texto: r.correo.motivo });
              } catch (e) {
                setAviso({ tono: "critico", texto: mensajeDe(e) });
              } finally {
                setEstado("listo");
              }
            }}
          >
            <Icono nombre="correo" /> {estado === "enviando" ? "Enviando…" : "Enviarme un correo de prueba"}
          </button>
        )}
      </div>
      {aviso && <div className="aviso" data-tono={aviso.tono} role="status">{aviso.texto}</div>}
    </div>
  );
}
