"use client";

import { useState, type FormEvent } from "react";
import { api, datosFormulario } from "@/lib/cliente";
import { CampoSector } from "@/components/ui/CampoSector";

/** Quien entra sin bodega registra la suya y queda como administrador (como en PyxisBot). */
export function RegistroBodega({ habilitado }: { habilitado: boolean }) {
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setOcupado(true);
    try {
      await api("POST", "/api/v1/registro-bodega", datosFormulario(e.currentTarget));
      window.location.href = "/tablero";
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo registrar la bodega");
      setOcupado(false);
    }
  }

  return (
    <form className="registro-bodega" onSubmit={enviar}>
      <label className="campo">
        <span>Nombre de la bodega</span>
        <input name="nombre" required minLength={2} maxLength={120} autoComplete="organization" disabled={!habilitado || ocupado} placeholder="Ej.: Surtilácteos S.A.S." />
      </label>
      <div className="registro-bodega-fila">
        <label className="campo">
          <span>NIT <span className="secundario">(opcional)</span></span>
          <input name="nit" maxLength={30} disabled={!habilitado || ocupado} placeholder="900123456-7" />
        </label>
        <CampoSector deshabilitado={!habilitado || ocupado} />
      </div>
      <p className="chico secundario">
        Se crea tu bodega con las zonas estándar (recepción, congelados, refrigerados, secos, caducados y despacho) y
        quedas como administrador. Es un espacio cerrado: ninguna otra bodega ve tus datos. Luego registras a tus
        clientes (las empresas dueñas de la mercancía), invitas a tu equipo y conectas tus robots.
      </p>
      {error && <p className="campo-error" role="alert">{error}</p>}
      <button className="boton" type="submit" disabled={!habilitado || ocupado}>
        {ocupado ? "Creando tu bodega…" : "Registrar mi bodega"}
      </button>
    </form>
  );
}
