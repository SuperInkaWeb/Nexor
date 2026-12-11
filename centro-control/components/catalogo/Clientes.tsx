"use client";

import { api, datosFormulario } from "@/lib/cliente";
import { useEnvio } from "./envio";

// Clientes de la bodega: las empresas dueñas de la mercancía.

/** Formulario para registrar un cliente de la bodega. */
export function FormCliente() {
  const { ocupado, aviso, ejecutar } = useEnvio();
  const err = (c: string) => aviso?.campos?.[c] && <span className="campo-error">{aviso.campos[c]}</span>;
  return (
    <form
      className="formulario"
      noValidate
      onSubmit={async (ev) => {
        ev.preventDefault();
        const form = ev.currentTarget;
        const ok = await ejecutar(async () => {
          const c = await api<{ nombre: string }>("POST", "/api/v1/clientes", datosFormulario(form));
          return `Cliente ${c.nombre} registrado. Ya puedes asignarle productos.`;
        });
        if (ok) form.reset();
      }}
    >
      <label className="campo" style={{ gridColumn: "span 2" }}><span>Nombre del cliente</span><input name="nombre" required placeholder="Empresa dueña de la mercancía" />{err("nombre")}</label>
      <label className="campo"><span>NIT</span><input name="nit" placeholder="Opcional" />{err("nit")}</label>
      <label className="campo"><span>Contacto</span><input name="contacto" placeholder="Nombre de la persona" />{err("contacto")}</label>
      <label className="campo"><span>Teléfono</span><input name="telefono" inputMode="tel" />{err("telefono")}</label>
      <label className="campo"><span>Correo</span><input name="email" type="email" />{err("email")}</label>
      <div className="formulario-acciones">
        <button className="boton" type="submit" disabled={ocupado}>{ocupado ? "Guardando…" : "Registrar cliente"}</button>
        {aviso && <span className={aviso.tono === "critico" ? "campo-error" : "chico secundario"}>{aviso.texto}</span>}
      </div>
    </form>
  );
}

/** Activa o desactiva un cliente (sus productos e historial se conservan). */
export function EstadoCliente({ cliente }: { cliente: { id: number; nombre: string; activo: boolean } }) {
  const { ocupado, aviso, ejecutar } = useEnvio();
  return (
    <>
      <button
        className="boton"
        data-variante="secundario"
        disabled={ocupado}
        onClick={() => ejecutar(async () => {
          await api("PATCH", `/api/v1/clientes/${cliente.id}`, { activo: !cliente.activo });
          return cliente.activo ? "Desactivado" : "Reactivado";
        })}
      >
        {cliente.activo ? "Desactivar" : "Reactivar"}
      </button>
      {aviso?.tono === "critico" && <span className="campo-error"> {aviso.texto}</span>}
    </>
  );
}
