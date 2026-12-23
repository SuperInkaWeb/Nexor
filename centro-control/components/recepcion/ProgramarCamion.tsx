"use client";

import { useMemo, useState } from "react";
import { api } from "@/lib/cliente";
import {
  CAPACIDAD_CAMION, UNIDADES_POR_ESTIBA, ZONAS_RACK, cronograma, mezclaDeProductos, nuevoCamion, siguienteNumero, totalMezcla, zonaDeClase,
  type CamionProgramado, type LineaCamion,
} from "@/lib/recepcion";
import { NOMBRE_ZONA } from "@/lib/simulacion";
import { useEnvio } from "@/components/catalogo/envio";

// Programación de camiones de recepción: hora, placa, proveedor y los productos que trae.
// Se guarda en la base de datos (PUT /api/v1/camiones) y la Simulación 3D lo recibe en el muelle 4.

export type ProductoOpcion = {
  sku: string; nombre: string; clase_temperatura: string; cliente: string | null; unidad: string;
};

type Linea = { clave: number; sku: string; estibas: string; unidades: string; lote: string; vence: string };

let siguienteClave = 1;
const lineaVacia = (): Linea => ({ clave: siguienteClave++, sku: "", estibas: "1", unidades: "", lote: "", vence: "" });

export function ProgramarCamion({ hoy, productos, proveedores }: { hoy: string; productos: ProductoOpcion[]; proveedores: string[] }) {
  const { ocupado, aviso, ejecutar } = useEnvio();
  const [fecha, setFecha] = useState(hoy);
  const [hora, setHora] = useState("08:00");
  const [placa, setPlaca] = useState("");
  const [proveedor, setProveedor] = useState("");
  const [lineas, setLineas] = useState<Linea[]>([lineaVacia()]);
  const [faltan, setFaltan] = useState<string>();

  // Productos agrupados por cliente; los del proveedor escrito van primero
  const grupos = useMemo(() => {
    const mapa = new Map<string, ProductoOpcion[]>();
    for (const p of productos) {
      const g = p.cliente ?? "De la bodega";
      mapa.set(g, [...(mapa.get(g) ?? []), p]);
    }
    const prov = proveedor.trim().toLowerCase();
    return [...mapa.entries()].sort(([a], [b]) => Number(b.toLowerCase() === prov) - Number(a.toLowerCase() === prov) || a.localeCompare(b));
  }, [productos, proveedor]);

  const elegidas: LineaCamion[] = lineas
    .filter((l) => l.sku && Number(l.estibas) > 0)
    .map((l) => ({
      sku: l.sku,
      producto: productos.find((p) => p.sku === l.sku)?.nombre ?? l.sku,
      estibas: Math.round(Number(l.estibas)),
      ...(Number(l.unidades) > 0 ? { unidades: Math.round(Number(l.unidades)) } : {}),
      ...(l.lote.trim() ? { lote: l.lote.trim() } : {}),
      ...(l.vence ? { vence: l.vence } : {}),
    }));
  const mezcla = mezclaDeProductos(elegidas, productos);
  const total = totalMezcla(mezcla);
  const plan = cronograma(hora, total);
  const excede = total > CAPACIDAD_CAMION;

  function cambiar(clave: number, campo: keyof Linea, valor: string) {
    setLineas((ls) => ls.map((l) => (l.clave === clave ? { ...l, [campo]: valor } : l)));
  }

  function validar() {
    if (!fecha) return "Elige la fecha de llegada";
    if (!/^\d{2}:\d{2}$/.test(hora)) return "Escribe la hora de llegada";
    if (!placa.trim()) return "Escribe la placa del camión";
    if (!proveedor.trim()) return "Escribe el proveedor";
    if (lineas.some((l) => !l.sku)) return "Elige el producto de cada fila o quita las filas vacías";
    if (lineas.some((l) => !(Number(l.estibas) >= 1))) return "Cada producto necesita al menos 1 estiba";
    const sinZona = lineas.map((l) => productos.find((p) => p.sku === l.sku)).find((p) => p && !zonaDeClase(p.clase_temperatura));
    if (sinZona) return `${sinZona.nombre} no se guarda en racks (no es congelado, refrigerado ni seco): quítalo de este camión`;
    if (new Set(lineas.map((l) => l.sku)).size !== lineas.length) return "Un producto está repetido: junta sus estibas en una sola fila";
    if (!elegidas.length) return "Agrega al menos un producto";
    if (excede) return `El furgón lleva máximo ${CAPACIDAD_CAMION} estibas; este camión suma ${total}`;
    return undefined;
  }

  async function programar(ev: React.FormEvent) {
    ev.preventDefault();
    const error = validar();
    setFaltan(error);
    if (error) return;
    const ok = await ejecutar(async () => {
      // El número del camión se toma de los ya programados ese día (CAM-AAMMDD-n)
      const delDia = await api<{ id: string; fecha: string }[]>("GET", `/api/v1/camiones?desde=${fecha}&hasta=${fecha}`);
      const camion: CamionProgramado = nuevoCamion(fecha, siguienteNumero(delDia, fecha), hora, placa.trim().toUpperCase(), proveedor.trim(), mezcla, elegidas);
      await api("PUT", "/api/v1/camiones", { camiones: [camion] });
      return `Camión ${camion.placa} programado para el ${fecha} a las ${hora} (${camion.id}), con ${total} estibas.`;
    });
    if (ok) {
      setPlaca("");
      setLineas([lineaVacia()]);
    }
  }

  return (
    <form className="formulario programar-camion" noValidate onSubmit={programar}>
      <label className="campo"><span>Fecha de llegada</span><input type="date" value={fecha} min={hoy} onChange={(e) => setFecha(e.target.value)} required /></label>
      <label className="campo"><span>Hora</span><input type="time" value={hora} onChange={(e) => setHora(e.target.value)} required /></label>
      <label className="campo"><span>Placa</span>
        <input value={placa} onChange={(e) => setPlaca(e.target.value.toUpperCase())} maxLength={20} placeholder="ABC123" autoCapitalize="characters" required />
      </label>
      <label className="campo" style={{ gridColumn: "span 2" }}><span>Proveedor</span>
        <input value={proveedor} onChange={(e) => setProveedor(e.target.value)} maxLength={120} list="proveedores-camion" placeholder="Quién envía la mercancía" required />
        <datalist id="proveedores-camion">{proveedores.map((p) => <option key={p} value={p} />)}</datalist>
      </label>

      <div className="ancho">
        <div className="lineas-camion" role="table" aria-label="Productos que trae el camión">
          <div className="linea-camion cabecera" role="row">
            <span role="columnheader">Producto</span>
            <span role="columnheader">Estibas</span>
            <span role="columnheader">Unid./estiba</span>
            <span role="columnheader">Lote</span>
            <span role="columnheader">Vence</span>
            <span role="columnheader"><span className="sr-only">Quitar</span></span>
          </div>
          {lineas.map((l, i) => {
            const p = productos.find((x) => x.sku === l.sku);
            const zona = p ? zonaDeClase(p.clase_temperatura) : null;
            return (
              <div className="linea-camion" role="row" key={l.clave}>
                <span role="cell">
                  <select aria-label={`Producto ${i + 1}`} value={l.sku} onChange={(e) => cambiar(l.clave, "sku", e.target.value)}>
                    <option value="">Elige un producto…</option>
                    {grupos.map(([g, ps]) => (
                      <optgroup key={g} label={g}>
                        {ps.map((x) => <option key={x.sku} value={x.sku}>{x.nombre} · {x.sku}</option>)}
                      </optgroup>
                    ))}
                  </select>
                  {p && <small className="secundario">{zona ? NOMBRE_ZONA[zona] : "Sin zona de rack"}</small>}
                </span>
                <span role="cell"><input aria-label={`Estibas de ${p?.nombre ?? `producto ${i + 1}`}`} type="number" min={1} max={CAPACIDAD_CAMION} value={l.estibas} onChange={(e) => cambiar(l.clave, "estibas", e.target.value)} /></span>
                <span role="cell"><input aria-label="Unidades por estiba" type="number" min={1} value={l.unidades} placeholder={String(UNIDADES_POR_ESTIBA)} onChange={(e) => cambiar(l.clave, "unidades", e.target.value)} /></span>
                <span role="cell"><input aria-label="Lote" value={l.lote} maxLength={40} placeholder="Automático" onChange={(e) => cambiar(l.clave, "lote", e.target.value)} /></span>
                <span role="cell"><input aria-label="Fecha de vencimiento" type="date" value={l.vence} min={fecha} onChange={(e) => cambiar(l.clave, "vence", e.target.value)} /></span>
                <span role="cell">
                  <button type="button" className="boton" data-variante="secundario" aria-label={`Quitar fila ${i + 1}`} disabled={lineas.length === 1}
                    onClick={() => setLineas((ls) => ls.filter((x) => x.clave !== l.clave))}>Quitar</button>
                </span>
              </div>
            );
          })}
        </div>
        <button type="button" className="boton" data-variante="secundario" onClick={() => setLineas((ls) => [...ls, lineaVacia()])} disabled={lineas.length >= 60}>
          Agregar producto
        </button>
        <p className="chico secundario">Si dejas vacíos las unidades, el lote o el vencimiento, se usan {UNIDADES_POR_ESTIBA} unidades por estiba, un lote por día y la vida útil del producto.</p>
      </div>

      <div className="ancho resumen-camion" aria-live="polite">
        <strong data-excede={excede || undefined}>{total} de {CAPACIDAD_CAMION} estibas</strong>
        {ZONAS_RACK.filter((z) => mezcla[z]).map((z) => <span key={z}>{NOMBRE_ZONA[z]}: {mezcla[z]}</span>)}
        {total > 0 && <span className="secundario">Descarga {plan.inicioDescarga}–{plan.finDescarga} · cierre estimado {plan.cierre}</span>}
      </div>

      <div className="formulario-acciones">
        <button className="boton" type="submit" disabled={ocupado}>{ocupado ? "Programando…" : "Programar camión"}</button>
        {faltan && <span className="campo-error">{faltan}</span>}
        {!faltan && aviso && <span className={aviso.tono === "critico" ? "campo-error" : "chico secundario"}>{aviso.texto}</span>}
      </div>
    </form>
  );
}

/** Quita un camión que aún no ha llegado. */
export function QuitarCamion({ id, placa }: { id: string; placa: string }) {
  const { ocupado, aviso, ejecutar } = useEnvio();
  const [confirmar, setConfirmar] = useState(false);
  if (!confirmar)
    return <button className="boton" data-variante="secundario" onClick={() => setConfirmar(true)}>Quitar</button>;
  return (
    <span className="fila" style={{ gap: 6, flexWrap: "nowrap" }}>
      <button className="boton" data-variante="peligro" disabled={ocupado}
        onClick={() => ejecutar(async () => {
          await api("DELETE", `/api/v1/camiones/${encodeURIComponent(id)}`);
          return `Camión ${placa} quitado`;
        })}>
        {ocupado ? "Quitando…" : `Sí, quitar ${placa || id}`}
      </button>
      <button className="boton" data-variante="secundario" onClick={() => setConfirmar(false)}>No</button>
      {aviso?.tono === "critico" && <span className="campo-error">{aviso.texto}</span>}
    </span>
  );
}
