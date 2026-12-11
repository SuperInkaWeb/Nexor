"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, ErrorCliente } from "@/lib/cliente";
import { Icono } from "@/components/ui/Icono";

/** Registra el traslado de todas las estibas caducadas al puesto de caducados. */
export function BotonTrasladar({ pendientes, puede }: { pendientes: number; puede: boolean }) {
  const router = useRouter();
  const [estado, setEstado] = useState<"listo" | "confirmar" | "enviando">("listo");
  const [aviso, setAviso] = useState<{ tono: string; texto: string }>();

  if (!puede) return null;
  if (estado === "confirmar") {
    return (
      <span className="fila">
        <span className="chico">¿Las {pendientes} estibas ya están (o van) en el puesto de caducados?</span>
        <button
          className="boton"
          data-variante="critico"
          onClick={async () => {
            setEstado("enviando");
            try {
              const r = await api<{ trasladadas: number }>("POST", "/api/v1/caducados/trasladar");
              setAviso({ tono: "correcto", texto: `${r.trasladadas} estibas registradas en el puesto de caducados.` });
              router.refresh();
            } catch (e) {
              setAviso({ tono: "critico", texto: e instanceof ErrorCliente ? e.message : "No se pudo registrar el traslado" });
            } finally {
              setEstado("listo");
            }
          }}
        >
          Sí, registrar traslado
        </button>
        <button className="boton" data-variante="secundario" onClick={() => setEstado("listo")}>Cancelar</button>
      </span>
    );
  }
  return (
    <span className="fila">
      {aviso && <span className="aviso" data-tono={aviso.tono} role="status">{aviso.texto}</span>}
      {pendientes > 0 && (
        <button className="boton" data-variante="critico" disabled={estado === "enviando"} onClick={() => setEstado("confirmar")}>
          <Icono nombre="traslado" /> {estado === "enviando" ? "Registrando…" : "Trasladar al puesto de caducados"}
        </button>
      )}
    </span>
  );
}
