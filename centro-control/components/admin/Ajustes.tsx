"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/cliente";
import { Icono } from "@/components/ui/Icono";
import { mensajeDe } from "./comun";

// Ajustes de vencimiento de la bodega.

export function FormAjustes({ inicial }: { inicial: { alerta: number; fefo: number; caducado: number } }) {
  const router = useRouter();
  const [v, setV] = useState(inicial);
  const [aviso, setAviso] = useState<{ tono: string; texto: string }>();
  const [ocupado, setOcupado] = useState(false);
  const campo = (k: keyof typeof v, titulo: string, ayuda: string) => (
    <label className="campo">
      <span>{titulo}</span>
      <input type="number" min={0} value={v[k]} onChange={(e) => setV({ ...v, [k]: Number(e.target.value) })} />
      <span className="campo-ayuda">{ayuda}</span>
    </label>
  );
  return (
    <form
      className="formulario"
      onSubmit={async (ev) => {
        ev.preventDefault();
        setOcupado(true);
        setAviso(undefined);
        try {
          await api("PUT", "/api/v1/configuracion", { dias_alerta_vencimiento: v.alerta, dias_fefo: v.fefo, dias_caducado: v.caducado });
          setAviso({ tono: "correcto", texto: "Ajustes guardados. Las alertas y el orden de despacho ya usan los nuevos valores." });
          router.refresh();
        } catch (e) {
          setAviso({ tono: "critico", texto: mensajeDe(e) });
        } finally {
          setOcupado(false);
        }
      }}
    >
      {campo("alerta", "Aviso de vencimiento (días)", "Alerta informativa; 90 = 3 meses")}
      {campo("fefo", "FEFO (días)", "Desde aquí el lote se despacha primero")}
      {campo("caducado", "Caducado (días)", "Desde aquí va al puesto de caducados")}
      <div className="formulario-acciones">
        <button className="boton" type="submit" disabled={ocupado}><Icono nombre="check" /> {ocupado ? "Guardando…" : "Guardar ajustes"}</button>
        <button type="button" className="boton" data-variante="secundario" onClick={() => setV({ alerta: 90, fefo: 30, caducado: 7 })}>Volver a 90 / 30 / 7</button>
      </div>
      {aviso && <div className="aviso ancho" data-tono={aviso.tono} role="status">{aviso.texto}</div>}
    </form>
  );
}
