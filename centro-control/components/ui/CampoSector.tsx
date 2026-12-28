"use client";

import { useState } from "react";
import { NOMBRES_SECTORES, OTRO_SECTOR } from "@/lib/sectores";

/**
 * Sector de la bodega: una lista y, si se elige «Otro», un campo para escribirlo.
 * Lo que se envía es un solo campo oculto `sector` con el sector final.
 */
export function CampoSector({ deshabilitado, opcional = true }: { deshabilitado?: boolean; opcional?: boolean }) {
  const [opcion, setOpcion] = useState("");
  const [otro, setOtro] = useState("");
  const valor = opcion === OTRO_SECTOR ? otro.trim() : opcion;

  return (
    <>
      <label className="campo">
        <span>Sector {opcional && <span className="secundario">(opcional)</span>}</span>
        <select value={opcion} onChange={(e) => setOpcion(e.target.value)} disabled={deshabilitado}>
          <option value="">Elegir…</option>
          {NOMBRES_SECTORES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </label>
      {opcion === OTRO_SECTOR && (
        <label className="campo">
          <span>¿Cuál sector?</span>
          <input
            value={otro}
            onChange={(e) => setOtro(e.target.value)}
            required
            minLength={3}
            maxLength={60}
            disabled={deshabilitado}
            placeholder="Ej.: panadería, flores, bebidas"
            autoFocus
          />
        </label>
      )}
      <input type="hidden" name="sector" value={valor} />
    </>
  );
}
