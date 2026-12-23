"use client";

import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { api, ErrorCliente } from "@/lib/cliente";
import type { Existencia, OcupacionZona } from "@/lib/tipos";
import { fecha } from "@/lib/formato";
import { NOMBRE_ZONA, agrupar, hoyISO, ocupacionDe, type EstibaInv, type Linea } from "@/lib/simulacion";
import { Insignia, Panel, Vacio } from "@/components/ui";
import { Icono } from "@/components/ui/Icono";
import { FormOrdenes, type DatosNueva, type ProductoCat } from "./FormOrdenes";
import { RecepcionCamiones } from "./RecepcionCamiones";
import {
  CAPACIDAD_CAMION, EN_PROCESO, ZONAS_RACK, camionesDelDia, generarAviso, guardarProgramacion, leerProgramacion, nuevoCamion, unirProgramacion,
  type CamionProgramado, type FaseCamion, type ZonaRack,
} from "@/lib/recepcion";

// -----------------------------------------------------------------------------
// Simulación 3D en Unity (WebGL). La página manda órdenes con SendMessage y
// Unity responde con el evento de ventana "simulacion-unity" (ver PuenteWeb.cs).
// -----------------------------------------------------------------------------

const BUILD = "/unity/Build";
const NOMBRE = "simulacion";
const REFRESCO_MS = 10_000;
const VISTAS = [
  ["general", "General"], ["proceso", "Proceso"], ["CG", "Congelados"], ["RF", "Refrigerados"], ["SC", "Secos"], ["despacho", "Muelles"], ["muelle4", "Muelle 4 (recepción)"], ["planta", "Planta"],
] as const;

type UnityInstance = {
  SendMessage: (objeto: string, metodo: string, valor?: string | number) => void;
  SetFullscreen?: (activo: number) => void;
  Quit: () => Promise<void>;
};

declare global {
  interface Window {
    createUnityInstance?: (canvas: HTMLCanvasElement, config: Record<string, unknown>, progreso?: (p: number) => void) => Promise<UnityInstance>;
  }
}

type RobotUnity = { id: string; tipo: string; zona: string; estado: string; orden: string; carga: string; bateria: number; x: number; z: number };
type EventoUnity = {
  tipo: string; id: string; tipoOrden: string; texto: string; robot: string; estiba: string; sku: string; lote: string;
  cantidad: number; origen: string; destino: string; zona: string; colocadas: number; ignoradas: number; version: string;
  ubicacion: string; producto: string; estado: string; vence: string; dias: number; libre: boolean;
  externa: boolean; peso: number; recepcion: string;
  camion: string; fase: string; total: number; descargadas: number; leidas: number; guardadas: number; temperatura: number;
  robots: RobotUnity[];
};
type EstadoOrden = "ENVIADA" | "EN_CURSO" | "COMPLETADA" | "RECHAZADA";
type TipoOrden = "NUEVA" | "TRASLADO" | "ORGANIZAR" | "DESPACHAR";
type OrdenSim = {
  id: string; tipo: TipoOrden; estiba: string; estibaReal: string; origen: string; destino: string;
  demo: boolean; lineas: Linea[]; estado: EstadoOrden; etapa: string; robots?: string;
  /** El movimiento ya estaba en el inventario: Unity solo lo anima. */
  externa?: boolean;
  /** Estiba de un camión: al guardarla se registra su ENTRADA. */
  recepcion?: string;
  /** Al llegar al muelle también se registra la SALIDA. */
  conSalida?: boolean;
  registro?: { tono: "correcto" | "critico" | "info"; texto: string };
};
type Sugerencia = { sku: string; solicitado: number; cubierto: number; plan: Array<Existencia & { tomar: number }> };
type Nota = { hora: string; texto: string; tono?: string };

const ESTADO_TEXTO: Record<string, string> = { VIGENTE: "Vigente", FEFO: "FEFO · vence pronto", CADUCADO: "Caducado" };
const ESTADO_TONO: Record<string, string> = { VIGENTE: "correcto", FEFO: "advertencia", CADUCADO: "critico" };

const hora = () => new Date().toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
const nuevoId = (() => { let n = 0; return () => `WEB-${Date.now().toString(36).toUpperCase()}-${++n}`; })();
const NOMBRE_TIPO: Record<TipoOrden, string> = { NUEVA: "Nueva estiba", TRASLADO: "Traslado", ORGANIZAR: "Organizar", DESPACHAR: "Salida" };

function cargarScript(src: string) {
  return new Promise<void>((ok, falla) => {
    if (document.querySelector(`script[src="${src}"]`)) return ok();
    const s = document.createElement("script");
    s.src = src;
    s.async = true;
    s.onload = () => ok();
    s.onerror = () => falla(new Error(`No se pudo cargar ${src}`));
    document.body.appendChild(s);
  });
}

export function SimuladorBodega({ puedeRegistrar }: { puedeRegistrar: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const unityRef = useRef<UnityInstance | null>(null);
  const listoRef = useRef(false);
  /** Versión del build de Unity (la recepción de camiones necesita la 3 o superior). */
  const versionRef = useRef("");
  const sincronizadoRef = useRef(false);
  const ordenesRef = useRef(new Map<string, OrdenSim>());
  const [, refrescar] = useReducer((x: number) => x + 1, 0);

  const [estado, setEstado] = useState<"verificando" | "sin-build" | "cargando" | "lista" | "error">("verificando");
  const [progreso, setProgreso] = useState(0);
  const [falla, setFalla] = useState("");
  const [robots, setRobots] = useState<RobotUnity[]>([]);
  const [notas, setNotas] = useState<Nota[]>([]);
  const [existencias, setExistencias] = useState<Existencia[]>([]);
  const [cargandoDatos, setCargandoDatos] = useState(false);

  // Registrar por defecto: así Unity y la página muestran siempre el mismo inventario
  const [registrar, setRegistrar] = useState(puedeRegistrar);
  /** Hubo órdenes en modo práctica: la escena ya no coincide con el inventario. */
  const practicaRef = useRef(false);
  const registrarRef = useRef(registrar);
  registrarRef.current = registrar;
  const [velocidad, setVelocidad] = useState(1);
  const [etiquetas, setEtiquetas] = useState(true);
  const [panelInterno, setPanelInterno] = useState(false);
  const [colorPor, setColorPor] = useState<"zona" | "vencimiento">("zona");
  const [libresVisibles, setLibresVisibles] = useState(true);
  const [auto, setAuto] = useState(true);
  const autoRef = useRef(auto);
  autoRef.current = auto;
  const ultimaFirmaRef = useRef("");
  const [actualizado, setActualizado] = useState("");
  const [zonas, setZonas] = useState<OcupacionZona[]>([]);
  const [seleccion, setSeleccion] = useState<EventoUnity | null>(null);

  // Camiones de recepción programados: se guardan en la base de datos (así los ven
  // el equipo y el asistente con IA) y en este navegador como respaldo.
  const [camiones, setCamionesEstado] = useState<CamionProgramado[]>([]);
  const camionesRef = useRef<CamionProgramado[]>([]);
  /** Conteos de la simulación que ya traía el camión antes de reanudar. */
  const baseRef = useRef(new Map<string, number>());
  const pendienteSubirRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const avisoSyncRef = useRef(false);
  function fallaSync(e: unknown) {
    if (avisoSyncRef.current) return;
    avisoSyncRef.current = true;
    anotar(`No se pudo guardar la programación de camiones en el servidor (${(e as Error).message}). Queda guardada en este navegador.`, "advertencia");
  }
  function subirCamiones() {
    if (pendienteSubirRef.current) clearTimeout(pendienteSubirRef.current);
    pendienteSubirRef.current = setTimeout(() => {
      pendienteSubirRef.current = null;
      if (!camionesRef.current.length) return;
      api("PUT", "/api/v1/camiones", { camiones: camionesRef.current })
        .then(() => { avisoSyncRef.current = false; })
        .catch(fallaSync);
    }, 1200);
  }
  function setCamiones(f: (l: CamionProgramado[]) => CamionProgramado[]) {
    const antes = camionesRef.current;
    camionesRef.current = f(antes);
    setCamionesEstado(camionesRef.current);
    guardarProgramacion(camionesRef.current);
    // Los camiones quitados se borran del servidor; los demás se suben juntos
    const quedan = new Set(camionesRef.current.map((c) => c.id));
    for (const c of antes) if (!quedan.has(c.id)) api("DELETE", `/api/v1/camiones/${encodeURIComponent(c.id)}`).catch(() => {});
    subirCamiones();
  }
  function cambiarCamion(id: string, f: (c: CamionProgramado) => Partial<CamionProgramado>) {
    setCamiones((l) => l.map((c) => (c.id === id ? { ...c, ...f(c) } : c)));
  }
  useEffect(() => {
    let vigente = true;
    const local = leerProgramacion();
    camionesRef.current = local;
    setCamionesEstado(local);
    const hace7 = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
    api<{ datos: CamionProgramado }[]>("GET", `/api/v1/camiones?desde=${hace7}`)
      .then((filas) => {
        if (!vigente) return;
        const { lista, soloLocales } = unirProgramacion(filas.map((f) => f.datos), camionesRef.current);
        camionesRef.current = lista;
        setCamionesEstado(lista);
        guardarProgramacion(lista);
        // Los programados antes en este navegador pasan a la base de datos
        if (soloLocales.length) api("PUT", "/api/v1/camiones", { camiones: soloLocales }).catch(fallaSync);
      })
      .catch(fallaSync);
    return () => {
      vigente = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

    const [aviso, setAviso] = useState<{ tono: string; texto: string } | null>(null);

  const anotar = (texto: string, tono?: string) => setNotas((n) => [{ hora: hora(), texto, tono }, ...n].slice(0, 60));

  // ------------------------------- Datos --------------------------------
  async function cargarExistencias() {
    setCargandoDatos(true);
    try {
      const [filas, oz] = await Promise.all([
        api<Existencia[]>("GET", "/api/v1/existencias"),
        api<OcupacionZona[]>("GET", "/api/v1/zonas").catch(() => null),
      ]);
      setExistencias(filas);
      if (oz) setZonas(oz);
      setActualizado(hora());
      return filas;
    } catch (e) {
      anotar(`No se pudo leer el inventario: ${(e as Error).message}`, "critico");
      return null;
    } finally {
      setCargandoDatos(false);
    }
  }

  const estibas = useMemo(() => agrupar(existencias), [existencias]);
  const activas = [...ordenesRef.current.values()].filter((o) => o.estado === "ENVIADA" || o.estado === "EN_CURSO");
  const estibasOcupadas = new Set(activas.map((o) => o.estibaReal || o.estiba));
  const destinosOcupados = new Set(activas.map((o) => o.destino));

  // ---------------------------- Puente Unity ----------------------------
  function enviar(metodo: string, valor?: unknown) {
    const u = unityRef.current;
    if (!u) return false;
    if (valor === undefined) u.SendMessage("PuenteWeb", metodo);
    else u.SendMessage("PuenteWeb", metodo, typeof valor === "string" ? valor : JSON.stringify(valor));
    return true;
  }

  async function sincronizar() {
    if (!unityRef.current || !listoRef.current || sincronizadoRef.current) return;
    sincronizadoRef.current = true;
    enviar("Configurar", {
      velocidad, hud: panelInterno ? 1 : 0, etiquetas: etiquetas ? 1 : 0, color: colorPor, libres: libresVisibles ? 1 : 0,
    });
    const filas = await cargarExistencias();
    if (filas) enviarOcupacion(filas, true);
  }

  /** Envía el inventario a Unity; si no cambió desde el último envío, no hace nada (salvo forzar). */
  function enviarOcupacion(filas: Existencia[], forzar = false) {
    const { estibas, firma } = ocupacionDe(filas);
    if (!forzar && firma === ultimaFirmaRef.current) return false;
    ultimaFirmaRef.current = firma;
    return enviar("CargarOcupacion", { estibas });
  }

  // Actualización automática: si el inventario cambió en el Centro de Control, la escena se ajusta sola
  useEffect(() => {
    if (estado !== "lista") return;
    const id = setInterval(async () => {
      if (!autoRef.current || document.hidden) return;
      const filas = await cargarExistencias();
      if (!filas) return;
      // En modo práctica la escena tiene movimientos que no están en el inventario: no se pisan
      if (practicaRef.current && !registrarRef.current) return;
      if (enviarOcupacion(filas)) anotar("El inventario cambió: la escena se actualiza con los robots");
    }, REFRESCO_MS);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estado]);

  function actualizar(id: string, cambios: Partial<OrdenSim>) {
    const o = ordenesRef.current.get(id);
    if (!o) return;
    ordenesRef.current.set(id, { ...o, ...cambios });
    refrescar();
  }

  async function registrarEnInventario(o: OrdenSim) {
    const movimientos: Array<Record<string, unknown>> = [];
    const motivo = `Simulación 3D: ${NOMBRE_TIPO[o.tipo].toLowerCase()}`;
    // La entrada de una NUEVA ya se registró antes de enviarla; aquí va el traslado a su destino
    if (o.destino && o.origen !== o.destino)
      o.lineas.forEach((l, i) => movimientos.push({
        tipo: "TRASLADO", sku: l.sku, lote: l.lote, cantidad: l.cantidad, origen: o.origen, destino: o.destino,
        estiba: o.estibaReal || undefined, dispositivo: "SIM-UNITY", referencia: `${o.id}-T${i + 1}`, motivo,
      }));
    if (o.conSalida)
      o.lineas.forEach((l, i) => movimientos.push({
        tipo: "SALIDA", sku: l.sku, lote: l.lote, cantidad: l.cantidad, origen: o.destino,
        estiba: o.estibaReal || undefined, dispositivo: "SIM-UNITY", referencia: `${o.id}-S${i + 1}`, motivo: "Simulación 3D: salida en muelle",
      }));
    if (movimientos.length === 0) return;
    let bien = 0;
    const errores: string[] = [];
    for (const m of movimientos) {
      try {
        await api("POST", "/api/v1/movimientos", m);
        bien++;
      } catch (e) {
        errores.push(e instanceof ErrorCliente ? e.message : String(e));
      }
    }
    actualizar(o.id, {
      registro: errores.length
        ? { tono: "critico", texto: `No se registró: ${errores.join(" · ")}` }
        : { tono: "correcto", texto: `${bien} ${bien === 1 ? "movimiento registrado" : "movimientos registrados"}` },
    });
    anotar(errores.length ? `${o.id}: error al registrar (${errores[0]})` : `${o.id}: registrado en el inventario`, errores.length ? "critico" : "correcto");
    const filas = await cargarExistencias();
    if (filas) enviarOcupacion(filas);
  }

  // ----------------------------- Recepción ------------------------------
  const FASES: FaseCamion[] = ["LLEGANDO", "ATRACADO", "DESCARGANDO", "DESCARGADO", "LIBERADO", "COMPLETO"];

  function manejarCamion(ev: EventoUnity) {
    const base = baseRef.current.get(ev.camion) ?? 0;
    const fase = ev.fase === "EN_COLA" ? "EN_PATIO" : (FASES as string[]).includes(ev.fase) ? (ev.fase as FaseCamion) : undefined;
    const existe = camionesRef.current.some((c) => c.id === ev.camion);
    if (existe)
      cambiarCamion(ev.camion, (c) => ({
        ...(fase ? { fase } : {}),
        descargadas: base + ev.descargadas, leidas: base + ev.leidas, guardadas: base + ev.guardadas, mensaje: ev.texto,
        ...(fase === "LLEGANDO" && !c.inicio ? { inicio: hora() } : {}),
        ...(fase === "COMPLETO" ? { fin: hora() } : {}),
      }));
    anotar(ev.texto, fase === "COMPLETO" ? "correcto" : undefined);
    if (fase === "COMPLETO" && existe) {
      const c = camionesRef.current.find((x) => x.id === ev.camion);
      if (c && registrarRef.current)
        setAviso({ tono: c.errores ? "advertencia" : "correcto", texto: `${c.id}: ${c.registradas.length} de ${c.estibas.length} estibas registradas en el inventario.` });
    }
  }

  /** La estiba del camión quedó en su rack: ENTRADA en el inventario con los datos del aviso. */
  async function registrarRecepcion(o: OrdenSim, destino: string) {
    const c = camionesRef.current.find((x) => x.id === o.recepcion);
    const e = c?.estibas.find((x) => x.codigo === o.estiba);
    if (!c || !e) {
      practicaRef.current = true;
      actualizar(o.id, { registro: { tono: "info", texto: "Camión de prueba: no se registra" } });
      return;
    }
    if (!registrarRef.current) {
      practicaRef.current = true;
      actualizar(o.id, { registro: { tono: "info", texto: "Modo práctica: no se registró" } });
      return;
    }
    try {
      await api("POST", "/api/v1/movimientos", {
        tipo: "ENTRADA", sku: e.sku, lote: e.lote, cantidad: e.cantidad, destino, estiba: e.codigo,
        fecha_produccion: e.produccion, fecha_vencimiento: e.vence || undefined,
        dispositivo: "SIM-UNITY", referencia: `${e.codigo}-E`, motivo: `Recepción ${c.id} (${c.placa}, ${c.proveedor})`,
      });
      cambiarCamion(c.id, (x) => ({ registradas: x.registradas.includes(e.codigo) ? x.registradas : [...x.registradas, e.codigo] }));
      actualizar(o.id, { registro: { tono: "correcto", texto: `ENTRADA registrada en ${destino}` } });
    } catch (err) {
      const texto = err instanceof ErrorCliente ? err.message : String(err);
      cambiarCamion(c.id, (x) => ({ errores: x.errores + 1 }));
      actualizar(o.id, { registro: { tono: "critico", texto: `No se registró: ${texto}` } });
      anotar(`${e.codigo}: error al registrar la entrada (${texto})`, "critico");
    }
    const filas = await cargarExistencias();
    if (filas) enviarOcupacion(filas);
  }

  function programarCamion(fecha: string, horaLlegada: string, placa: string, proveedor: string, mezcla: Record<ZonaRack, number>) {
    const delDia = camionesRef.current.filter((c) => c.fecha === fecha);
    const numero = delDia.reduce((m, c) => Math.max(m, Number(c.id.split("-").pop()) || 0), 0) + 1;
    if (delDia.some((c) => c.hora === horaLlegada)) return `Ya hay un camión programado a las ${horaLlegada}: el muelle 4 recibe uno a la vez.`;
    setCamiones((l) => [...l, nuevoCamion(fecha, numero, horaLlegada, placa, proveedor, mezcla)]);
    return null;
  }

  /**
   * Botón «Llega un camión ahora»: crea el camión con la hora actual, reparte las estibas entre
   * las zonas según el espacio libre y arranca la descarga de una vez.
   */
  async function llegaCamionAhora(cantidad: number): Promise<string | null> {
    const libres = ZONAS_RACK.map((z) => {
      const oz = zonas.find((x) => x.codigo === z);
      return oz ? Math.max(0, oz.ubicaciones - oz.ocupadas) : 0;
    });
    const total = libres.reduce((a, b) => a + b, 0);
    if (total < cantidad) return `No caben ${cantidad} estibas: solo hay ${total} posiciones libres en los racks.`;
    // Reparto proporcional al espacio libre de cada zona, sin pasarse de lo que cabe
    const mezcla = { CG: 0, RF: 0, SC: 0 } as Record<ZonaRack, number>;
    let asignadas = 0;
    ZONAS_RACK.forEach((z, i) => {
      mezcla[z] = Math.min(libres[i], Math.floor((cantidad * libres[i]) / total));
      asignadas += mezcla[z];
    });
    for (let i = 0; asignadas < cantidad; i = (i + 1) % 3) {
      const z = ZONAS_RACK[i];
      if (mezcla[z] < libres[i]) { mezcla[z]++; asignadas++; }
    }
    const ahora = new Date();
    const fecha = hoyISO(ahora);
    const horaLlegada = `${String(ahora.getHours()).padStart(2, "0")}:${String(ahora.getMinutes()).padStart(2, "0")}`;
    const delDia = camionesRef.current.filter((c) => c.fecha === fecha);
    const numero = delDia.reduce((m, c) => Math.max(m, Number(c.id.split("-").pop()) || 0), 0) + 1;
    const camion = nuevoCamion(fecha, numero, horaLlegada, `TRK-${100 + numero}`, "Planta de beneficio · carga nueva", mezcla);
    setCamiones((l) => [...l, camion]);
    const error = await iniciarCamion(camion.id);
    if (!error) enviar("Camara", "muelle4");
    return error;
  }

  function diaEjemplo(fecha: string) {
    setCamiones((l) => [...l.filter((c) => c.fecha !== fecha), ...camionesDelDia(fecha)]);
  }

  async function iniciarCamion(id: string): Promise<string | null> {
    let c = camionesRef.current.find((x) => x.id === id);
    if (!c) return "No encontré el camión";
    if (!listoRef.current) return "La simulación no está cargada";
    if (Number(versionRef.current.split(".")[0] || 0) < 3)
      return `La simulación publicada es la versión ${versionRef.current || "anterior"}: compila en Unity la versión 3 (menú Simulación bodega › 2. Construir WebGL) y súbela para recibir camiones.`;
    if (c.estibas.length === 0) {
      try {
        const productos = await api<ProductoCat[]>("GET", "/api/v1/productos");
        const estibas = generarAviso(c, productos.filter((x) => x.activo !== false));
        cambiarCamion(id, () => ({ estibas }));
        c = { ...c, estibas };
      } catch (e) {
        return `No se pudo armar el aviso: ${(e as Error).message}`;
      }
    }
    // Solo lo que aún no está en el inventario (al reanudar)
    const enInventario = new Set(existencias.map((f) => f.estiba_codigo).filter(Boolean));
    const porEnviar = c.estibas.filter((e) => !c!.registradas.includes(e.codigo) && !enInventario.has(e.codigo));
    if (porEnviar.length === 0) {
      cambiarCamion(id, () => ({ fase: "COMPLETO", mensaje: "Todas las estibas ya están en el inventario" }));
      return null;
    }
    if (porEnviar.length > CAPACIDAD_CAMION) return `Un furgón lleva máximo ${CAPACIDAD_CAMION} estibas`;
    // Cupo según el Centro de Control
    for (const z of ZONAS_RACK) {
      const oz = zonas.find((x) => x.codigo === z);
      const necesita = porEnviar.filter((e) => e.zona === z).length;
      if (oz && necesita > oz.ubicaciones - oz.ocupadas)
        return `No caben: ${NOMBRE_ZONA[z]} tiene ${oz.ubicaciones - oz.ocupadas} posiciones libres y el camión trae ${necesita}.`;
    }
    baseRef.current.set(id, c.estibas.length - porEnviar.length);
    cambiarCamion(id, () => ({ fase: "EN_PATIO", mensaje: "Aviso enviado a la simulación", descargadas: 0, leidas: 0, guardadas: 0, errores: 0 }));
    const ok = enviar("RecibirCamion", {
      id: c.id, placa: c.placa, proveedor: c.proveedor, hora: c.hora,
      estibas: porEnviar.map((e) => ({ codigo: e.codigo, sku: e.sku, producto: e.producto, lote: e.lote, cantidad: e.cantidad, vence: e.vence, peso: e.peso, zona: e.zona })),
    });
    if (!ok) return "La simulación no está cargada";
    anotar(`${c.id}: aviso con ${porEnviar.length} estibas enviado al muelle 4`);
    return null;
  }

  function quitarCamion(id: string) {
    setCamiones((l) => l.filter((c) => c.id !== id));
  }

  // Eventos que llegan de Unity. Se guarda la versión más reciente en un ref
  // para que el listener (registrado una vez) no use estados viejos.
  const manejarRef = useRef<(e: EventoUnity) => void>(() => {});
  manejarRef.current = (ev: EventoUnity) => {
    const o = ev.id ? ordenesRef.current.get(ev.id) : undefined;
    switch (ev.tipo) {
      case "LISTO":
        listoRef.current = true;
        versionRef.current = ev.version ?? "";
        setEstado("lista");
        anotar(`Simulación lista (versión ${ev.version})`, "correcto");
        setTimeout(sincronizar, 0);
        break;
      case "ROBOTS":
        setRobots(ev.robots ?? []);
        break;
      case "OCUPACION":
        anotar(ev.texto);
        break;
      case "SELECCION":
        setSeleccion(ev);
        break;
      case "INTERFERENCIA":
        anotar(ev.texto, "critico");
        break;
      case "CAMION":
        manejarCamion(ev);
        break;
      case "CAMION_RECHAZADO":
        if (ev.camion) cambiarCamion(ev.camion, () => ({ fase: "RECHAZADO", mensaje: ev.texto }));
        anotar(`Camión rechazado: ${ev.texto}`, "critico");
        setAviso({ tono: "critico", texto: ev.texto });
        break;
      case "LECTURA":
        cambiarCamion(ev.camion, (c) => ({
          lecturas: [{ codigo: ev.estiba, sku: ev.sku, peso: ev.peso, temperatura: ev.temperatura, hora: hora() }, ...c.lecturas].slice(0, 5),
        }));
        anotar(`${ev.texto} · ${Math.round(ev.peso)} kg · ${ev.temperatura.toFixed(1)} °C (${ev.robot})`);
        break;
      case "ORDEN_ACEPTADA":
        if (o) actualizar(ev.id, { estado: "EN_CURSO", etapa: "Aceptada", estiba: ev.estiba, origen: ev.origen, destino: ev.destino });
        else if (ev.recepcion) {
          // Guardado de una estiba recibida en camión: al terminar se registra su ENTRADA
          ordenesRef.current.set(ev.id, {
            id: ev.id, tipo: "TRASLADO", estiba: ev.estiba, estibaReal: ev.estiba, origen: ev.origen, destino: ev.destino,
            demo: false, recepcion: ev.recepcion, lineas: [{ sku: ev.sku, lote: ev.lote, cantidad: ev.cantidad }],
            estado: "EN_CURSO", etapa: "Guardado de recepción",
          });
          refrescar();
        } else {
          // Orden que nació en Unity: un cambio del inventario que se anima (externa) o una prueba
          ordenesRef.current.set(ev.id, {
            id: ev.id, tipo: ev.tipoOrden as TipoOrden, estiba: ev.estiba, estibaReal: "", origen: ev.origen, destino: ev.destino,
            demo: !ev.externa, externa: ev.externa, lineas: [], estado: "EN_CURSO",
            etapa: ev.externa ? "Movimiento del inventario" : "Prueba desde Unity",
          });
          refrescar();
        }
        anotar(ev.texto);
        break;
      case "ORDEN_RECHAZADA":
        if (o) actualizar(ev.id, { estado: "RECHAZADA", etapa: ev.texto });
        anotar(`Orden rechazada: ${ev.texto}`, "critico");
        setAviso({ tono: "critico", texto: ev.texto });
        break;
      case "ETAPA":
        if (o) actualizar(ev.id, { etapa: ev.texto });
        break;
      case "ORDEN_COMPLETADA": {
        if (!o) break;
        const terminada = { ...o, estado: "COMPLETADA" as const, etapa: "Completada", robots: ev.robot };
        ordenesRef.current.set(ev.id, terminada);
        refrescar();
        anotar(`${ev.texto} (${ev.robot})`, "correcto");
        if (o.recepcion) void registrarRecepcion(terminada, ev.destino);
        else if (o.externa) actualizar(ev.id, { registro: { tono: "info", texto: "Ya estaba en el inventario" } });
        else if (o.demo) { practicaRef.current = true; actualizar(ev.id, { registro: { tono: "info", texto: "Prueba: no se registra" } }); }
        else if (!registrarRef.current) { practicaRef.current = true; actualizar(ev.id, { registro: { tono: "info", texto: "Modo práctica: no se registró" } }); }
        else void registrarEnInventario(terminada);
        break;
      }
      case "REINICIADA":
        setCamiones((l) => l.map((c) => (EN_PROCESO.includes(c.fase)
          ? { ...c, fase: "INTERRUMPIDO" as const, mensaje: "La simulación se reinició: reanuda con las estibas que faltan" }
          : c)));
        for (const x of ordenesRef.current.values())
          if (x.estado === "ENVIADA" || x.estado === "EN_CURSO") ordenesRef.current.set(x.id, { ...x, estado: "RECHAZADA", etapa: "Cancelada al reiniciar" });
        refrescar();
        anotar(ev.texto);
        break;
    }
  };

  useEffect(() => {
    const oir = (e: Event) => {
      try {
        manejarRef.current(JSON.parse((e as CustomEvent<string>).detail) as EventoUnity);
      } catch (err) {
        console.error("[simulación] evento no válido", err);
      }
    };
    window.addEventListener("simulacion-unity", oir);
    return () => window.removeEventListener("simulacion-unity", oir);
  }, []);

  // Carga del build WebGL
  useEffect(() => {
    let cancelado = false;
    (async () => {
      const r = await fetch(`${BUILD}/${NOMBRE}.loader.js`, { method: "HEAD", cache: "no-store" }).catch(() => null);
      if (!r || !r.ok) {
        if (!cancelado) setEstado("sin-build");
        void cargarExistencias();
        return;
      }
      await cargarScript(`${BUILD}/${NOMBRE}.loader.js`);
      if (cancelado || !window.createUnityInstance || !canvasRef.current) return;
      setEstado("cargando");
      const inst = await window.createUnityInstance(canvasRef.current, {
        dataUrl: `${BUILD}/${NOMBRE}.data`,
        frameworkUrl: `${BUILD}/${NOMBRE}.framework.js`,
        codeUrl: `${BUILD}/${NOMBRE}.wasm`,
        streamingAssetsUrl: "StreamingAssets",
        companyName: "Centro de Control Bodega",
        productName: "Simulación bodega",
        productVersion: "1.0",
      }, (p) => setProgreso(p));
      if (cancelado) { void inst.Quit(); return; }
      unityRef.current = inst;
      void sincronizar();
    })().catch((e) => {
      if (cancelado) return;
      setEstado("error");
      setFalla((e as Error)?.message ?? String(e));
    });
    return () => {
      cancelado = true;
      const u = unityRef.current;
      unityRef.current = null;
      listoRef.current = false;
      sincronizadoRef.current = false;
      if (u) void u.Quit().catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ------------------------------ Órdenes -------------------------------
  function mandar(o: Omit<OrdenSim, "estado" | "etapa">, extra: Record<string, unknown>) {
    const orden: OrdenSim = { ...o, estado: "ENVIADA", etapa: "Enviada a la simulación" };
    ordenesRef.current.set(o.id, orden);
    refrescar();
    const ok = enviar("RecibirOrden", {
      id: o.id, tipo: o.tipo, estiba: o.estiba, origen: o.origen, destino: o.destino, demo: o.demo,
      sku: o.lineas[0]?.sku ?? "", lote: o.lineas[0]?.lote ?? "", cantidad: o.lineas.reduce((s, l) => s + l.cantidad, 0), ...extra,
    });
    if (!ok) actualizar(o.id, { estado: "RECHAZADA", etapa: "La simulación no está cargada" });
  }

  const estibasEnOrden = new Set(activas.map((o) => o.estibaReal || o.estiba));
  const apartadas = new Set(activas.flatMap((o) => [o.destino, o.tipo === "NUEVA" ? o.origen : ""]).filter(Boolean));

  /** Nueva estiba: primero la ENTRADA en el inventario (si se registra) y luego el brazo la arma en Unity. */
  async function crearNueva(d: DatosNueva): Promise<string | null> {
    const id = nuevoId();
    const linea: Linea = { sku: d.producto.sku, lote: d.lote, cantidad: d.cantidad };
    let vence = d.vence;
    if (registrarRef.current) {
      try {
        await api("POST", "/api/v1/movimientos", {
          tipo: "ENTRADA", sku: d.producto.sku, lote: d.lote, cantidad: d.cantidad, destino: d.recepcion, estiba: d.estiba,
          fecha_produccion: d.produccion, fecha_vencimiento: d.vence || undefined,
          dispositivo: "SIM-UNITY", referencia: `${id}-E`, motivo: "Simulación 3D: nueva estiba",
        });
      } catch (e) {
        return `No se registró la entrada: ${(e as Error).message}`;
      }
      const filas = await cargarExistencias();
      const fila = filas?.find((f) => f.estiba_codigo === d.estiba);
      if (fila) vence = fila.fecha_vencimiento;
      anotar(`${id}: entrada registrada en ${d.recepcion}`, "correcto");
    }
    mandar({
      id, tipo: "NUEVA", estiba: d.estiba, estibaReal: d.estiba, origen: d.recepcion, destino: d.destino, demo: false, lineas: [linea],
    }, {
      producto: d.producto.nombre, vence, estado: "VIGENTE", peso: Math.round(d.cantidad * (d.producto.peso_unidad_kg || 0)),
    });
    return null;
  }

  function trasladar(e: EstibaInv, destino: string) {
    mandar({ id: nuevoId(), tipo: "TRASLADO", estiba: e.codigo, estibaReal: e.codigoReal, origen: e.ubicacion, destino, demo: false, lineas: e.lineas }, {});
  }

  function salidaEstiba(e: EstibaInv, muelle: string, conSalida: boolean) {
    mandar({ id: nuevoId(), tipo: "DESPACHAR", estiba: e.codigo, estibaReal: e.codigoReal, origen: e.ubicacion, destino: muelle, demo: false, lineas: e.lineas, conSalida }, {});
  }

  async function salidaPlan(sku: string, cantidad: number, muelle: string, conSalida: boolean): Promise<string | null> {
    try {
      const s = await api<Sugerencia>("GET", `/api/v1/despacho/sugerencia?sku=${encodeURIComponent(sku)}&cantidad=${cantidad}`);
      const grupos = new Map<string, { codigo: string; real: string; ubicacion: string; lineas: Linea[] }>();
      for (const f of s.plan) {
        const clave = `${f.ubicacion}|${f.estiba_codigo || ""}`;
        const g = grupos.get(clave) ?? { codigo: f.estiba_codigo || `SIN-${f.ubicacion}`, real: f.estiba_codigo || "", ubicacion: f.ubicacion, lineas: [] };
        g.lineas.push({ sku: f.sku, lote: f.lote, cantidad: f.tomar });
        grupos.set(clave, g);
      }
      let enviadas = 0, omitidas = 0;
      for (const g of grupos.values()) {
        if (estibasEnOrden.has(g.real || g.codigo)) { omitidas++; continue; }
        mandar({ id: nuevoId(), tipo: "DESPACHAR", estiba: g.codigo, estibaReal: g.real, origen: g.ubicacion, destino: muelle, demo: false, lineas: g.lineas, conSalida }, {});
        enviadas++;
      }
      const falta = s.solicitado - s.cubierto;
      return `Plan FEFO/FIFO: ${enviadas} ${enviadas === 1 ? "estiba" : "estibas"} al ${muelle}` +
        (falta > 0 ? `. Faltan ${falta} unidades en stock.` : ".") + (omitidas > 0 ? ` ${omitidas} ya estaban en otra orden.` : "");
    } catch (e) {
      return (e as Error).message;
    }
  }

  function sincronizarAhora() {
    practicaRef.current = false;
    ultimaFirmaRef.current = "";
    void cargarExistencias().then((filas) => { if (filas) enviarOcupacion(filas, true); });
    anotar("Escena sincronizada con el inventario");
  }

  function reiniciar() {
    enviar("Reiniciar");
    sincronizadoRef.current = false;
    ultimaFirmaRef.current = "";
    setSeleccion(null);
    setTimeout(() => void sincronizar(), 300);
  }

  const lista = estado === "lista";
  const filasSeleccion = seleccion && !seleccion.libre
    ? existencias.filter((f) => f.ubicacion === seleccion.ubicacion && (f.estiba_codigo || `SIN-${f.ubicacion}`) === seleccion.estiba)
    : [];
  const zonasRack = zonas.filter((z) => ["CG", "RF", "SC"].includes(z.codigo));
  const ordenes = [...ordenesRef.current.values()].reverse().slice(0, 12);

  // ------------------------------- Vista --------------------------------
  return (
    <div className="sim-rejilla">
      <div className="pila">
        <section className="panel">
          <div className="panel-cabeza">
            <h2><Icono nombre="robot" />Gemelo digital</h2>
            <div className="fila">
              <label className="sim-control">
                Velocidad
                <select value={velocidad} disabled={!lista} onChange={(e) => { const v = Number(e.target.value); setVelocidad(v); enviar("Configurar", { velocidad: v }); }}>
                  {[0.5, 1, 2, 4, 8].map((v) => <option key={v} value={v}>×{v}</option>)}
                </select>
              </label>
              <label className="sim-control">
                Color
                <select value={colorPor} disabled={!lista} onChange={(e) => { const v = e.target.value as "zona" | "vencimiento"; setColorPor(v); enviar("Configurar", { color: v }); }}>
                  <option value="zona">por zona</option>
                  <option value="vencimiento">por vencimiento</option>
                </select>
              </label>
              <label className="sim-control">
                <input type="checkbox" checked={libresVisibles} disabled={!lista} onChange={(e) => { setLibresVisibles(e.target.checked); enviar("Configurar", { libres: e.target.checked ? 1 : 0 }); }} />
                Libres
              </label>
              <label className="sim-control">
                <input type="checkbox" checked={etiquetas} disabled={!lista} onChange={(e) => { setEtiquetas(e.target.checked); enviar("Configurar", { etiquetas: e.target.checked ? 1 : 0 }); }} />
                Códigos
              </label>
              <label className="sim-control">
                <input type="checkbox" checked={panelInterno} disabled={!lista} onChange={(e) => { setPanelInterno(e.target.checked); enviar("Configurar", { hud: e.target.checked ? 1 : 0 }); }} />
                Panel de Unity
              </label>
              <button className="boton" data-variante="secundario" disabled={!lista} onClick={() => unityRef.current?.SetFullscreen?.(1)}>Pantalla completa</button>
              <button className="boton" data-variante="secundario" disabled={!lista} onClick={reiniciar}><Icono nombre="reiniciar" tamano={16} />Reiniciar</button>
            </div>
          </div>
          <div className="sim-lienzo">
            <canvas ref={canvasRef} id="unity-canvas" tabIndex={-1} aria-label="Simulación 3D de la bodega" />
            {estado !== "lista" && (
              <div className="sim-capa">
                {estado === "verificando" && <p>Buscando la simulación…</p>}
                {estado === "cargando" && (
                  <div>
                    <p>Cargando la simulación 3D… {Math.round(progreso * 100)} %</p>
                    <div className="sim-progreso"><span style={{ width: `${Math.round(progreso * 100)}%` }} /></div>
                  </div>
                )}
                {estado === "sin-build" && (
                  <div className="sim-instrucciones">
                    <strong>Todavía no se ha publicado la versión WebGL de la simulación.</strong>
                    <p>En Unity, abre el proyecto <span className="codigo">simulacion-unity</span> y usa el menú
                      <span className="codigo"> Simulación bodega › 2. Construir WebGL para el Centro de Control</span>.
                      Elige la carpeta <span className="codigo">centro-control/public</span> y sube los archivos de
                      <span className="codigo"> public/unity/Build</span> al repositorio.</p>
                  </div>
                )}
                {estado === "error" && <p>No se pudo iniciar la simulación: {falla}</p>}
              </div>
            )}
          </div>
          {colorPor === "vencimiento" ? (
            <div className="sim-leyenda">
              <span><i style={{ background: "#2DB37A" }} />Vigente</span>
              <span><i style={{ background: "#F08C1A" }} />FEFO (vence pronto)</span>
              <span><i style={{ background: "#DC4B3E" }} />Caducado</span>
              <span><i style={{ background: "#22C55E", opacity: 0.45 }} />Posición libre</span>
            </div>
          ) : (
            <div className="sim-leyenda">
              <span><i style={{ background: "#3A7BD5" }} />Congelado</span>
              <span><i style={{ background: "#2DB37A" }} />Refrigerado</span>
              <span><i style={{ background: "#E0A526" }} />Seco</span>
              <span><i style={{ background: "#F08C1A" }} />Franja FEFO</span>
              <span><i style={{ background: "#DC4B3E" }} />Franja caducado</span>
              <span><i style={{ background: "#22C55E", opacity: 0.45 }} />Posición libre</span>
            </div>
          )}
          <div className="sim-vistas">
            {VISTAS.map(([clave, texto]) => (
              <button key={clave} className="boton" data-variante="secundario" disabled={!lista} onClick={() => enviar("Camara", clave)}>{texto}</button>
            ))}
            <span className="secundario chico">Arrastra para girar · Mayús + arrastrar para mover · rueda para acercar · clic en una estiba para ver su detalle</span>
          </div>
        </section>

        <Panel titulo="Robots" icono="robot" extra={<span className="chico secundario">4 AMR · 3 AGV · 2 AGV de muelle</span>} sinCuerpo>
          {robots.length === 0 ? <Vacio titulo="Sin datos de los robots">Aparecen cuando la simulación está cargada.</Vacio> : (
            <div className="tabla-marco">
              <table className="tabla">
                <thead><tr><th>Robot</th><th>Estado</th><th>Carga</th><th>Orden</th><th className="num">Batería</th></tr></thead>
                <tbody>
                  {robots.map((r) => (
                    <tr key={r.id}>
                      <td><strong className="codigo">{r.id}</strong><br /><span className="secundario chico">{r.tipo === "AGV" ? `Almacenamiento · ${NOMBRE_ZONA[r.zona] ?? r.zona}` : r.tipo === "AGV-M" ? "Descarga de camiones · muelle 4" : ["AMR-03", "AMR-04"].includes(r.id) ? "Transporte · recepción" : "Transporte · despacho"}</span></td>
                      <td><Insignia tono={r.estado === "Disponible" ? "correcto" : r.estado === "Esperando paso" ? "advertencia" : "primario"}>{r.estado}</Insignia></td>
                      <td className="codigo">{r.carga || "—"}</td>
                      <td className="codigo chico">{r.orden || "—"}</td>
                      <td className="num">
                        <span className="sim-bateria" data-baja={r.bateria < 25}><span style={{ width: `${r.bateria}%` }} /></span> {Math.round(r.bateria)} %
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>

      <div className="pila">
        {aviso && <div className="aviso" data-tono={aviso.tono} role="status">{aviso.texto}</div>}

        <Panel titulo="Ocupación de la bodega" icono="ubicaciones" extra={<span className="chico secundario">{actualizado ? `Actualizado ${actualizado}` : ""}</span>}>
          {zonasRack.length === 0 ? <p className="secundario chico">Sin datos de las zonas.</p> : (
            <div className="sim-zonas">
              {zonasRack.map((z) => (
                <div key={z.codigo} className="sim-zona">
                  <div className="fila" style={{ justifyContent: "space-between" }}>
                    <strong>{z.nombre}</strong>
                    <span className="chico"><strong>{z.ocupadas}</strong> / {z.ubicaciones} llenas · {Math.round(z.porcentaje)} %</span>
                  </div>
                  <div className="sim-barra"><span style={{ width: `${Math.min(100, z.porcentaje)}%`, background: z.color }} /></div>
                  <span className="chico secundario">{z.ubicaciones - z.ocupadas} libres</span>
                </div>
              ))}
            </div>
          )}
          <label className="sim-control" style={{ marginTop: 10 }}>
            <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />
            Actualizar sola cada {REFRESCO_MS / 1000} s
          </label>
        </Panel>

        {seleccion && (
          <Panel titulo={seleccion.libre ? "Posición libre" : "Detalle de la estiba"} icono="inventario"
            extra={<button className="boton" data-variante="secundario" style={{ padding: "3px 9px" }} onClick={() => setSeleccion(null)}>Cerrar</button>}>
            <dl className="sim-detalle">
              <dt>Ubicación</dt><dd className="codigo">{seleccion.ubicacion || "En un robot"}</dd>
              {!seleccion.libre && (
                <>
                  <dt>Estiba</dt><dd className="codigo">{seleccion.estiba}</dd>
                  <dt>Estado</dt><dd><Insignia tono={ESTADO_TONO[seleccion.estado]}>{ESTADO_TEXTO[seleccion.estado] ?? seleccion.estado}</Insignia></dd>
                  {seleccion.peso > 0 && <><dt>Peso</dt><dd>≈ {Math.round(seleccion.peso)} kg con la estiba</dd></>}
                </>
              )}
            </dl>
            {!seleccion.libre && (filasSeleccion.length > 0 ? (
              <div className="tabla-marco" style={{ marginTop: 10 }}>
                <table className="tabla">
                  <thead><tr><th>Producto</th><th>Lote</th><th>Vence</th><th className="num">Cant.</th></tr></thead>
                  <tbody>
                    {filasSeleccion.map((f) => (
                      <tr key={f.id} data-resalte={f.estado_lote === "CADUCADO" ? "caducado" : f.estado_lote === "FEFO" ? "fefo" : undefined}>
                        <td><span className="codigo">{f.sku}</span><br /><span className="chico">{f.producto}</span></td>
                        <td className="codigo chico">{f.lote}</td>
                        <td className="chico">{fecha(f.fecha_vencimiento)}<br /><span className="secundario">{f.dias_para_vencer < 0 ? `hace ${-f.dias_para_vencer} días` : f.dias_para_vencer === 0 ? "hoy" : `en ${f.dias_para_vencer} días`}</span></td>
                        <td className="num">{f.cantidad}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="chico secundario" style={{ marginTop: 8 }}>
                {seleccion.sku} · lote {seleccion.lote} · {seleccion.cantidad} und
                {seleccion.vence ? ` · vence ${fecha(seleccion.vence.slice(0, 10))}` : ""}
                <br />Esta estiba no coincide con el inventario actual (prueba o movida en modo práctica).
              </p>
            ))}
            {seleccion.libre && <p className="chico secundario" style={{ marginTop: 8 }}>Sin estiba. El AGV puede guardar aquí una estiba de {NOMBRE_ZONA[seleccion.zona] ?? seleccion.zona}.</p>}
          </Panel>
        )}

        <RecepcionCamiones
          lista={lista} registrar={registrar} camiones={camiones} zonas={zonas}
          onProgramar={programarCamion} onIniciar={iniciarCamion} onQuitar={quitarCamion} onDiaEjemplo={diaEjemplo} onLlegaAhora={llegaCamionAhora}
          onVer={() => enviar("Camara", "muelle4")}
        />

        <FormOrdenes
          lista={lista} registrar={registrar} estibas={estibas} existencias={existencias}
          enOrden={estibasEnOrden} apartadas={apartadas}
          onNueva={crearNueva} onTraslado={trasladar} onSalidaPlan={salidaPlan} onSalidaEstiba={salidaEstiba}
          onPrueba={(tipo) => enviar("Prueba", tipo)}
        />

        <Panel titulo="Registro en el inventario" icono="movimientos">
          {puedeRegistrar ? (
            <label className="sim-interruptor">
              <input type="checkbox" checked={registrar} onChange={(e) => setRegistrar(e.target.checked)} />
              <span>
                <strong>{registrar ? "Registrar en el inventario" : "Modo práctica"}</strong><br />
                <span className="secundario chico">
                  {registrar
                    ? "Cada orden queda en Movimientos (dispositivo SIM-UNITY): Unity y la página muestran lo mismo."
                    : "Los robots se mueven, pero el inventario no cambia."}
                </span>
              </span>
            </label>
          ) : (
            <p className="secundario chico">Tu rol solo permite ver la simulación; las órdenes no cambian el inventario.</p>
          )}
          <div className="fila" style={{ marginTop: 10, gap: 8 }}>
            <button className="boton" data-variante="secundario" disabled={!lista} onClick={sincronizarAhora}>
              <Icono nombre="reiniciar" tamano={16} />Sincronizar con el inventario
            </button>
            {cargandoDatos && <span className="secundario chico">Actualizando…</span>}
          </div>
        </Panel>

        <Panel titulo="Órdenes" icono="traslado" extra={<span className="chico secundario">{activas.length} en curso</span>}>
          {ordenes.length === 0 ? <p className="secundario chico">Aún no hay órdenes.</p> : (
            <ul className="sim-ordenes">
              {ordenes.map((o) => (
                <li key={o.id} data-estado={o.estado}>
                  <div className="fila">
                    <Insignia tono={o.estado === "COMPLETADA" ? "correcto" : o.estado === "RECHAZADA" ? "critico" : "primario"}>
                      {NOMBRE_TIPO[o.tipo] ?? o.tipo}
                    </Insignia>
                    <span className="codigo">{o.estiba || "…"}</span>
                    {o.demo && <Insignia>Prueba</Insignia>}
                    {o.externa && <Insignia tono="info">Del inventario</Insignia>}
                    {o.recepcion && <Insignia tono="info">Recepción</Insignia>}
                  </div>
                  <div className="chico"><span className="codigo">{o.origen || "?"}</span> → <span className="codigo">{o.destino || "?"}</span></div>
                  <div className="chico secundario">{o.etapa}</div>
                  {o.registro && <div className="chico" data-tono={o.registro.tono}>{o.registro.texto}</div>}
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel titulo="Bitácora" icono="reloj">
          {notas.length === 0 ? <p className="secundario chico">Sin eventos.</p> : (
            <ul className="sim-bitacora">
              {notas.map((n, i) => <li key={i} data-tono={n.tono}><span className="secundario">{n.hora}</span> {n.texto}</li>)}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
