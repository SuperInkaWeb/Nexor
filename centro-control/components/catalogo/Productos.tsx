"use client";

import { useState } from "react";
import { api, datosFormulario } from "@/lib/cliente";
import { useEnvio } from "./envio";
import type { Categoria, ClienteOpcion, Umbrales } from "./envio";

// Productos: alta, mínimos y máximos, vencimiento propio y cliente dueño.

export function FormProducto({ categorias, empresa, clientes }: { categorias: Categoria[]; empresa: Umbrales; clientes: ClienteOpcion[] }) {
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
          const p = await api<{ sku: string }>("POST", "/api/v1/productos", datosFormulario(form));
          return `Producto ${p.sku} creado.`;
        });
        if (ok) form.reset();
      }}
    >
      <label className="campo"><span>SKU</span><input name="sku" required placeholder="CG-PEC" />{err("sku")}</label>
      <label className="campo ancho" style={{ gridColumn: "span 2" }}><span>Nombre</span><input name="nombre" required />{err("nombre")}</label>
      <label className="campo">
        <span>Cliente (dueño)</span>
        <select name="cliente_id" defaultValue="">
          <option value="">De la bodega</option>
          {clientes.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
        </select>
        {err("cliente_id")}
      </label>
      <label className="campo">
        <span>Temperatura</span>
        <select name="clase_temperatura" defaultValue="CONGELADO">
          <option value="CONGELADO">Congelado</option>
          <option value="REFRIGERADO">Refrigerado</option>
          <option value="SECO">Seco</option>
        </select>
      </label>
      <label className="campo">
        <span>Categoría</span>
        <select name="categoria_id" defaultValue="">
          <option value="">Sin categoría</option>
          {categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
        </select>
      </label>
      <label className="campo">
        <span>Unidad</span>
        <select name="unidad" defaultValue="CANASTILLA">
          <option value="CANASTILLA">Canastilla</option>
          <option value="CAJA">Caja</option>
          <option value="UNIDAD">Unidad</option>
          <option value="KG">Kilogramo</option>
        </select>
      </label>
      <label className="campo"><span>Peso por unidad (kg)</span><input name="peso_unidad_kg" type="number" step="0.001" min={0} />{err("peso_unidad_kg")}</label>
      <label className="campo"><span>Vida útil (días)</span><input name="vida_util_dias" type="number" min={1} /></label>
      <label className="campo"><span>Stock mínimo</span><input name="stock_minimo" type="number" min={0} />{err("stock_minimo")}</label>
      <label className="campo"><span>Stock máximo</span><input name="stock_maximo" type="number" min={0} />{err("stock_maximo")}</label>
      <fieldset className="grupo-vencimiento ancho">
        <legend>Vencimiento de este producto <span className="secundario">· opcional: vacío usa los días de la bodega</span></legend>
        <label className="campo"><span>Alerta (días antes)</span><input name="dias_alerta_vencimiento" type="number" min={1} max={730} placeholder={String(empresa.alerta)} />{err("dias_alerta_vencimiento")}</label>
        <label className="campo"><span>FEFO (días antes)</span><input name="dias_fefo" type="number" min={1} max={365} placeholder={String(empresa.fefo)} />{err("dias_fefo")}</label>
        <label className="campo"><span>Caducado (días antes)</span><input name="dias_caducado" type="number" min={0} max={180} placeholder={String(empresa.caducado)} />{err("dias_caducado")}</label>
      </fieldset>
      <div className="formulario-acciones">
        <button className="boton" type="submit" disabled={ocupado}>{ocupado ? "Guardando…" : "Crear producto"}</button>
      </div>
      {aviso && <div className="aviso ancho" data-tono={aviso.tono} role="status">{aviso.texto}</div>}
    </form>
  );
}

type Editable = { id: number; stock_minimo: number; stock_maximo: number | null; activo: boolean };

export function EditorLimites({ producto }: { producto: Editable }) {
  const { ocupado, aviso, ejecutar } = useEnvio();
  const [min, setMin] = useState(String(producto.stock_minimo));
  const [max, setMax] = useState(producto.stock_maximo == null ? "" : String(producto.stock_maximo));
  const cambiado = min !== String(producto.stock_minimo) || max !== (producto.stock_maximo == null ? "" : String(producto.stock_maximo));

  return (
    <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
      <input aria-label="Mínimo" type="number" min={0} value={min} onChange={(e) => setMin(e.target.value)} style={{ width: 76 }} />
      <input aria-label="Máximo" type="number" min={0} value={max} placeholder="—" onChange={(e) => setMax(e.target.value)} style={{ width: 76 }} />
      {cambiado && (
        <button
          className="boton"
          disabled={ocupado}
          onClick={() =>
            ejecutar(async () => {
              await api("PATCH", `/api/v1/productos/${producto.id}`, {
                stock_minimo: Number(min),
                stock_maximo: max === "" ? null : Number(max),
              });
              return "Guardado";
            })
          }
        >
          Guardar
        </button>
      )}
      <button
        className="boton"
        data-variante={producto.activo ? "peligro" : "secundario"}
        disabled={ocupado}
        onClick={() =>
          ejecutar(async () => {
            await api("PATCH", `/api/v1/productos/${producto.id}`, { activo: !producto.activo });
            return producto.activo ? "Desactivado" : "Activado";
          })
        }
      >
        {producto.activo ? "Desactivar" : "Activar"}
      </button>
      {aviso?.tono === "critico" && <span className="campo-error">{aviso.texto}</span>}
    </div>
  );
}

type ConVencimiento = {
  id: number;
  sku: string;
  vida_util_dias: number | null;
  dias_alerta_vencimiento: number | null;
  dias_fefo: number | null;
  dias_caducado: number | null;
  alerta_efectiva: number;
  fefo_efectivo: number;
  caducado_efectivo: number;
};

const texto = (v: number | null) => (v == null ? "" : String(v));
const numero = (v: string) => (v.trim() === "" ? null : Number(v));

/** Muestra y edita el vencimiento propio de un producto. Vacío = usa el de la empresa. */
export function EditorVencimiento({ producto, empresa, editable }: { producto: ConVencimiento; empresa: Umbrales; editable: boolean }) {
  const { ocupado, aviso, ejecutar } = useEnvio();
  const [abierto, setAbierto] = useState(false);
  const [v, setV] = useState({
    vida: texto(producto.vida_util_dias),
    alerta: texto(producto.dias_alerta_vencimiento),
    fefo: texto(producto.dias_fefo),
    caducado: texto(producto.dias_caducado),
  });
  const propio = producto.dias_alerta_vencimiento != null || producto.dias_fefo != null || producto.dias_caducado != null;

  const resumen = (
    <div className="vencimiento-resumen">
      <span className="vencimiento-escala" title="Alerta · FEFO · Caducado (días antes de vencer)">
        <b data-tramo="alerta">{producto.alerta_efectiva}</b>
        <b data-tramo="fefo">{producto.fefo_efectivo}</b>
        <b data-tramo="caducado">{producto.caducado_efectivo}</b>
      </span>
      <span className="insignia" data-tono={propio ? "primario" : undefined}>{propio ? "Propio" : "Bodega"}</span>
    </div>
  );
  if (!editable) return resumen;

  const guardar = (cuerpo: Record<string, number | null>, mensaje: string) =>
    ejecutar(async () => {
      await api("PATCH", `/api/v1/productos/${producto.id}`, cuerpo);
      setAbierto(false);
      return mensaje;
    });

  if (!abierto) {
    return (
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        {resumen}
        <button className="boton" data-variante="secundario" onClick={() => setAbierto(true)}>Configurar</button>
        {aviso?.tono === "correcto" && <span className="chico secundario">{aviso.texto}</span>}
      </div>
    );
  }

  const campo = (clave: keyof typeof v, etiqueta: string, porDefecto: string, min: number, max: number, nombre: string) => (
    <label className="campo">
      <span>{etiqueta}</span>
      <input type="number" min={min} max={max} value={v[clave]} placeholder={porDefecto}
        onChange={(e) => setV({ ...v, [clave]: e.target.value })} style={{ width: 96 }} />
      {aviso?.campos?.[nombre] && <span className="campo-error">{aviso.campos[nombre]}</span>}
    </label>
  );

  return (
    <div className="editor-vencimiento">
      {campo("vida", "Vida útil", "—", 1, 3650, "vida_util_dias")}
      {campo("alerta", "Alerta", String(empresa.alerta), 1, 730, "dias_alerta_vencimiento")}
      {campo("fefo", "FEFO", String(empresa.fefo), 1, 365, "dias_fefo")}
      {campo("caducado", "Caducado", String(empresa.caducado), 0, 180, "dias_caducado")}
      <div className="editor-vencimiento-acciones">
        <button className="boton" disabled={ocupado}
          onClick={() => guardar({
            vida_util_dias: numero(v.vida),
            dias_alerta_vencimiento: numero(v.alerta),
            dias_fefo: numero(v.fefo),
            dias_caducado: numero(v.caducado),
          }, `Vencimiento de ${producto.sku} guardado`)}>
          {ocupado ? "Guardando…" : "Guardar"}
        </button>
        {propio && (
          <button className="boton" data-variante="secundario" disabled={ocupado}
            onClick={() => {
              setV({ ...v, alerta: "", fefo: "", caducado: "" });
              guardar({ dias_alerta_vencimiento: null, dias_fefo: null, dias_caducado: null }, "Ahora usa los días de la bodega");
            }}>
            Usar los de la bodega
          </button>
        )}
        <button className="boton" data-variante="secundario" disabled={ocupado} onClick={() => setAbierto(false)}>Cancelar</button>
      </div>
      <p className="chico secundario ancho">Días antes de la fecha de vencimiento. Vacío usa los de la bodega ({empresa.alerta} · {empresa.fefo} · {empresa.caducado}). Debe cumplirse caducado &lt; FEFO ≤ alerta.</p>
      {aviso?.tono === "critico" && <span className="campo-error ancho">{aviso.texto}</span>}
    </div>
  );
}

/** Cambia el cliente dueño de un producto (solo clientes de esta bodega). */
export function EditorCliente({ producto, clientes }: { producto: { id: number; sku: string; cliente_id: number | null }; clientes: ClienteOpcion[] }) {
  const { ocupado, aviso, ejecutar } = useEnvio();
  return (
    <>
      <select
        aria-label={`Cliente dueño de ${producto.sku}`}
        defaultValue={producto.cliente_id ?? ""}
        disabled={ocupado}
        onChange={(e) => {
          const valor = e.target.value ? Number(e.target.value) : null;
          void ejecutar(async () => {
            await api("PATCH", `/api/v1/productos/${producto.id}`, { cliente_id: valor });
            return "Guardado";
          });
        }}
      >
        <option value="">De la bodega</option>
        {clientes.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
      </select>
      {aviso && <span className={aviso.tono === "critico" ? "campo-error" : "chico secundario"}> {aviso.texto}</span>}
    </>
  );
}
