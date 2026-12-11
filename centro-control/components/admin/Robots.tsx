"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, datosFormulario } from "@/lib/cliente";
import { Icono } from "@/components/ui/Icono";
import { mensajeDe, BotonCopiar } from "./comun";

// Robots y claves de acceso de la bodega.

export function FormEquipo() {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string>();
  const [nueva, setNueva] = useState<{ dispositivo: string; clave: string }>();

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
            const r = await api<{ dispositivo: string; clave: string }>("POST", "/api/v1/api-keys", datosFormulario(form));
            setNueva(r);
            form.reset();
            router.refresh();
          } catch (e) {
            setError(mensajeDe(e));
          } finally {
            setOcupado(false);
          }
        }}
      >
        <label className="campo">
          <span>Código del equipo</span>
          <input name="dispositivo" required placeholder="AGV-CG-01" />
          <span className="campo-ayuda">Aparece en el historial</span>
        </label>
        <label className="campo" style={{ gridColumn: "span 2" }}>
          <span>Descripción</span>
          <input name="nombre" required placeholder="AGV de almacenamiento, zona de congelados" />
        </label>
        <div className="formulario-acciones">
          <button className="boton" type="submit" disabled={ocupado}><Icono nombre="claves" /> {ocupado ? "Creando…" : "Crear clave"}</button>
          {error && <span className="campo-error">{error}</span>}
        </div>
      </form>
      {nueva && (
        <div className="aviso" data-tono="advertencia" role="status">
          Clave de <strong>{nueva.dispositivo}</strong>. Cópiala ahora y guárdala en el equipo: no se volverá a mostrar.
          <code className="clave-generada">{nueva.clave}</code>
          <div style={{ marginTop: 8 }}><BotonCopiar texto={nueva.clave} etiqueta="Copiar clave" /></div>
        </div>
      )}
    </div>
  );
}

export function RevocarClave({ id, dispositivo }: { id: number; dispositivo: string }) {
  const router = useRouter();
  const [confirmar, setConfirmar] = useState(false);
  const [error, setError] = useState<string>();

  if (!confirmar) {
    return <button className="boton" data-variante="peligro" onClick={() => setConfirmar(true)}>Revocar</button>;
  }
  return (
    <span className="fila">
      <span className="chico">¿{dispositivo} dejará de operar?</span>
      <button
        className="boton"
        data-variante="critico"
        onClick={async () => {
          try { await api("DELETE", `/api/v1/api-keys/${id}`); router.refresh(); } catch (e) { setError(mensajeDe(e)); }
        }}
      >
        Sí, revocar
      </button>
      <button className="boton" data-variante="secundario" onClick={() => setConfirmar(false)}>Cancelar</button>
      {error && <span className="campo-error">{error}</span>}
    </span>
  );
}
