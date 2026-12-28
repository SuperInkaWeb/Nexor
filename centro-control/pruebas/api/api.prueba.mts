// Pruebas de la API de punta a punta contra un PostgreSQL real (con migraciones + demo).
//   PRUEBAS_DB_URL=postgresql:///cc_pruebas npm run prueba:api
// Necesita una base recién cargada: las pruebas registran movimientos.
import * as movs from "@/app/api/v1/movimientos/route";
import * as stock from "@/app/api/v1/stock/route";
import * as alertas from "@/app/api/v1/alertas/route";
import * as resumen from "@/app/api/v1/resumen/route";
import * as yo from "@/app/api/v1/yo/route";
import * as keys from "@/app/api/v1/api-keys/route";
import * as key from "@/app/api/v1/api-keys/[id]/route";
import * as miembro from "@/app/api/v1/miembros/[id]/route";
import * as invitaciones from "@/app/api/v1/invitaciones/route";
import * as empresas from "@/app/api/v1/empresas/route";
import * as cambiarEmpresa from "@/app/api/v1/sesion/empresa/route";
import * as productos from "@/app/api/v1/productos/route";
import * as producto from "@/app/api/v1/productos/[id]/route";
import * as sugerencia from "@/app/api/v1/despacho/sugerencia/route";
import * as caducados from "@/app/api/v1/caducados/route";
import * as trasladar from "@/app/api/v1/caducados/trasladar/route";
import * as configuracion from "@/app/api/v1/configuracion/route";
import * as ubic from "@/app/api/v1/ubicaciones/route";
import * as salud from "@/app/api/v1/salud/route";
import * as reenviar from "@/app/api/v1/invitaciones/[id]/reenviar/route";
import * as pruebaCorreo from "@/app/api/v1/correo/prueba/route";
import * as asistente from "@/app/api/v1/asistente/route";
import * as registroBodega from "@/app/api/v1/registro-bodega/route";
import * as zonasRuta from "@/app/api/v1/zonas/route";
import * as clientesRuta from "@/app/api/v1/clientes/route";
import * as clienteRuta from "@/app/api/v1/clientes/[id]/route";
import * as existenciasRuta from "@/app/api/v1/existencias/route";
import * as camionesRuta from "@/app/api/v1/camiones/route";
import * as camionRuta from "@/app/api/v1/camiones/[id]/route";
import { consulta } from "@/lib/db";
import { responder as responderReglas, bienvenida as bienvenidaReglas } from "@/lib/asistente/responder";

const B = "http://x/api/v1";
const g = globalThis as any;
let fallos = 0;

async function llamar(h: any, metodo: string, url: string, opts: { cuerpo?: any; clave?: string; params?: any; cabeceras?: Record<string, string> } = {}) {
  const req = new Request(B + url, {
    method: metodo,
    headers: { ...(opts.cuerpo ? { "content-type": "application/json" } : {}), ...(opts.clave ? { authorization: `Bearer ${opts.clave}` } : {}), ...(opts.cabeceras ?? {}) },
    body: opts.cuerpo ? JSON.stringify(opts.cuerpo) : undefined,
  });
  const res: Response = await h(req, { params: Promise.resolve(opts.params ?? {}) });
  return { estado: res.status, json: await res.json() };
}
function espera(nombre: string, cond: boolean, extra?: any) {
  console.log(`${cond ? "ok  " : "FALLO"} ${nombre}${cond ? "" : " → " + JSON.stringify(extra)?.slice(0, 600)}`);
  if (!cond) fallos++;
}
function como(sub: string, email: string, name: string, verificado = true, empresa?: number) {
  g.__sesion = { user: { sub, email, name, email_verified: verificado } };
  g.__cookies = empresa ? { ccb_empresa: String(empresa) } : {};
}
const nadie = () => { g.__sesion = null; g.__cookies = {}; };

process.env.ADMIN_EMAILS = "jefe@plataforma.co";

let r = await llamar(salud.GET, "GET", "/salud");
espera("salud responde ok", r.estado === 200 && r.json.estado === "ok", r);

nadie();
r = await llamar(stock.GET, "GET", "/stock");
espera("sin sesión → 401", r.estado === 401, r);

// --- Plataforma y empresas -------------------------------------------------------
como("auth0|jefe", "jefe@plataforma.co", "Jefe Plataforma", false);
r = await llamar(yo.GET, "GET", "/yo");
espera("correo de plataforma SIN verificar no recibe acceso", r.estado === 403 && r.json.error.codigo === "SIN_EMPRESA", r);

como("auth0|jefe", "jefe@plataforma.co", "Jefe Plataforma");
r = await llamar(yo.GET, "GET", "/yo");
espera("superadmin verificado ve las dos empresas", r.json.data?.superadmin === true && r.json.data.empresas.length === 2 && r.json.data.rol === "admin", r);
const avicola = r.json.data.empresas.find((e: any) => e.slug === "avicola-demo").id;
const lacteos = r.json.data.empresas.find((e: any) => e.slug === "lacteos-andinos").id;

como("auth0|jefe", "jefe@plataforma.co", "Jefe Plataforma", true, lacteos);
r = await llamar(stock.GET, "GET", "/stock");
espera("stock filtrado por empresa activa (Lácteos: 3 productos)", r.estado === 200 && r.json.data.length === 3 && r.json.data.every((s: any) => s.sku.includes("-")), r.json.data?.map((s: any) => s.sku));

r = await llamar(cambiarEmpresa.POST, "POST", "/sesion/empresa", { cuerpo: { empresa_id: avicola } });
espera("cambiar de empresa fija la cookie", r.estado === 200 && g.__cookiesFijadas?.ccb_empresa === String(avicola), r);

r = await llamar(empresas.POST, "POST", "/empresas", { cuerpo: { nombre: "Frigorífico del Norte", sector: "Cárnicos", email_admin: "Gerente@FrigoNorte.co" } });
espera("superadmin crea empresa con bodega estándar e invita a su admin", r.estado === 201 && r.json.data.slug === "frigorifico-del-norte" && r.json.data.enlace_invitacion?.includes("/invitacion/"), r);
const frigo = r.json.data.id;

// --- Invitaciones -------------------------------------------------------------------
como("auth0|jefe", "jefe@plataforma.co", "Jefe Plataforma", true, avicola);
r = await llamar(invitaciones.POST, "POST", "/invitaciones", { cuerpo: { email: "Ana@Bodega.co", rol: "operador" } });
espera("admin invita un correo a su empresa", r.estado === 201 && r.json.data.email === "ana@bodega.co" && r.json.data.enlace.includes(r.json.data.token), r);
espera("sin SMTP configurado la invitación se crea y avisa que no se envió", r.json.data.correo?.enviado === false, r.json.data.correo);

process.env.SMTP_USUARIO = "centro.control@gmail.com";
process.env.SMTP_CLAVE = "abcd efgh ijkl mnop";
r = await llamar(invitaciones.POST, "POST", "/invitaciones", { cuerpo: { email: "laura@bodega.co", rol: "supervisor" } });
const correo = g.__correos?.at(-1);
espera("con SMTP la invitación sale por correo con el enlace", r.json.data.correo?.enviado === true && correo?.to === "laura@bodega.co" && correo.html.includes(r.json.data.token) && correo.subject.includes("Avícola Demo"), { correo: r.json.data.correo, to: correo?.to });
r = await llamar(reenviar.POST, "POST", `/invitaciones/${r.json.data.id}/reenviar`, { params: { id: String(r.json.data.id) } });
espera("reenviar invitación pendiente", r.estado === 200 && r.json.data.correo.enviado === true && g.__correos.length === 2, r);
g.__smtpFalla = true;
r = await llamar(pruebaCorreo.POST, "POST", "/correo/prueba");
espera("credenciales de Gmail malas → motivo claro", r.json.data.correo.enviado === false && /contraseña de aplicación/.test(r.json.data.correo.motivo), r.json.data);
g.__smtpFalla = false;

r = await llamar(invitaciones.POST, "POST", "/invitaciones", { cuerpo: { email: "no-es-correo", rol: "operador" } });
espera("correo inválido → 422", r.estado === 422, r);

como("auth0|ana", "ana@bodega.co", "Ana Operaria", false);
r = await llamar(yo.GET, "GET", "/yo");
espera("invitación NO se acepta con correo sin verificar", r.estado === 403 && r.json.error.codigo === "SIN_EMPRESA", r);

como("auth0|ana", "ana@bodega.co", "Ana Operaria", true);
r = await llamar(yo.GET, "GET", "/yo");
espera("con correo verificado la invitación se acepta sola", r.json.data?.rol === "operador" && r.json.data.empresa.id === avicola && r.json.data.empresas.length === 1, r);
const anaId = r.json.data.id;

r = await llamar(cambiarEmpresa.POST, "POST", "/sesion/empresa", { cuerpo: { empresa_id: lacteos } });
espera("no puede cambiarse a una empresa ajena → 403", r.estado === 403, r);
r = await llamar(empresas.POST, "POST", "/empresas", { cuerpo: { nombre: "Pirata" } });
espera("solo la plataforma crea empresas → 403", r.estado === 403, r);
r = await llamar(configuracion.PUT, "PUT", "/configuracion", { cuerpo: { dias_alerta_vencimiento: 90, dias_fefo: 30, dias_caducado: 7 } });
espera("operador no cambia parámetros → 403", r.estado === 403, r);

// --- Equipos de la avícola ------------------------------------------------------------
como("auth0|jefe", "jefe@plataforma.co", "Jefe Plataforma", true, avicola);
r = await llamar(keys.POST, "POST", "/api-keys", { cuerpo: { nombre: "AMR de procesos", dispositivo: "amr-01" } });
espera("crear API key de la empresa", r.estado === 201 && r.json.data.clave.startsWith("ccb_"), r);
const clave = r.json.data.clave;
const claveId = r.json.data.id;

nadie();
r = await llamar(yo.GET, "GET", "/yo", { clave });
espera("equipo queda atado a su empresa", r.json.data?.tipo === "ROBOT" && r.json.data.empresa.id === avicola, r);

r = await llamar(movs.POST, "POST", "/movimientos", { clave, cuerpo: {
  tipo: "ENTRADA", sku: "CG-MUS", lote: "L261127-A", fecha_produccion: "2026-11-27", destino: "REC-B01", cantidad: 40, estiba: "EST-90001" } });
espera("robot: entrada con lote nuevo → 201", r.estado === 201 && r.json.data.dispositivo === "AMR-01", r);

r = await llamar(movs.POST, "POST", "/movimientos", { clave, cuerpo: {
  tipo: "TRASLADO", sku: "CG-MUS", lote: "L261127-A", origen: "REC-B01", destino: "CG-R04-N3-P05", cantidad: 40, estiba: "EST-90001" } });
espera("robot: traslado a rack de congelados", r.estado === 201, r);

r = await llamar(movs.POST, "POST", "/movimientos", { clave, cuerpo: { tipo: "ENTRADA", sku: "RF-LEC-1L", lote: "X", fecha_produccion: "2026-11-27", destino: "REC-B02", cantidad: 5 } });
espera("producto de otra empresa no existe para el equipo → 404", r.estado === 404, r);

r = await llamar(movs.POST, "POST", "/movimientos", { clave, cuerpo: {
  tipo: "TRASLADO", sku: "CG-MUS", lote: "L261127-A", origen: "CG-R04-N3-P05", destino: "RF-R04-N3-P05", cantidad: 40, estiba: "EST-90001" } });
espera("cadena de frío → 422", r.estado === 422 && r.json.error.codigo === "ZONA_INCOMPATIBLE", r);

// --- FEFO y caducados ---------------------------------------------------------------------
r = await llamar(sugerencia.GET, "GET", "/despacho/sugerencia?sku=rf-sal&cantidad=60", { clave });
espera("sugerencia: primero el lote FEFO (≤ 30 días)", r.estado === 200 && r.json.data.plan[0].estado_lote === "FEFO" && r.json.data.cubierto === 60, r.json.data?.plan?.map((p: any) => p.estado_lote));

r = await llamar(caducados.GET, "GET", "/caducados", { clave });
const pendientes = r.json.data?.pendientes ?? [];
espera("lista de caducados pendientes para el AGV", r.estado === 200 && pendientes.length > 0 && r.json.data.umbral_dias === 7, r.json.data);

const cad = pendientes[0];
r = await llamar(movs.POST, "POST", "/movimientos", { clave, cuerpo: {
  tipo: "TRASLADO", sku: cad.sku, lote: cad.lote, origen: cad.ubicacion, destino: "DSP-M1", cantidad: cad.cantidad, estiba: cad.estiba_codigo } });
espera("un caducado no puede ir a despacho → 409 LOTE_CADUCADO", r.estado === 409 && r.json.error.codigo === "LOTE_CADUCADO", r);

r = await llamar(trasladar.POST, "POST", "/caducados/trasladar", { clave });
espera("trasladar caducados al puesto", r.estado === 200 && r.json.data.trasladadas === pendientes.length, r);
r = await llamar(alertas.GET, "GET", "/alertas?severidad=CRITICA", { clave });
espera("ya no hay alertas críticas de caducados", !r.json.data.some((a: any) => a.tipo === "CADUCADO"), r.json.data?.map((a: any) => a.tipo));

r = await llamar(ubic.GET, "GET", "/ubicaciones?zona=CAD", { clave });
espera("puesto de caducados existe con 8 posiciones", r.estado === 200 && r.json.data.length === 8, r.json.data?.length);

r = await llamar(resumen.GET, "GET", "/resumen", { clave });
espera("resumen muestra 0 caducados pendientes", r.estado === 200 && r.json.data.indicadores.caducados_pendientes === 0, r.json.data?.indicadores);

// --- Parámetros por empresa ---------------------------------------------------------------
como("auth0|jefe", "jefe@plataforma.co", "Jefe Plataforma", true, lacteos);
r = await llamar(configuracion.PUT, "PUT", "/configuracion", { cuerpo: { dias_alerta_vencimiento: 60, dias_fefo: 30, dias_caducado: 40 } });
espera("parámetros incoherentes → 422", r.estado === 422, r);
r = await llamar(configuracion.PUT, "PUT", "/configuracion", { cuerpo: { dias_alerta_vencimiento: 60, dias_fefo: 20, dias_caducado: 5 } });
espera("admin ajusta parámetros de su empresa", r.estado === 200, r);
r = await llamar(configuracion.GET, "GET", "/configuracion");
espera("los parámetros nuevos aplican solo a Lácteos", r.json.data.dias_fefo === 20, r.json.data);
g.__cookies = { ccb_empresa: String(avicola) };
r = await llamar(configuracion.GET, "GET", "/configuracion");
espera("la avícola conserva 90/30/7", r.json.data.dias_alerta_vencimiento === 90 && r.json.data.dias_fefo === 30 && r.json.data.dias_caducado === 7, r.json.data);

// --- Miembros -------------------------------------------------------------------------------
r = await llamar(productos.POST, "POST", "/productos", { cuerpo: { sku: "cg-pec", nombre: "Pechuga congelada", clase_temperatura: "CONGELADO", stock_minimo: 50, vida_util_dias: 365 } });
espera("crear producto en la empresa activa", r.estado === 201 && r.json.data.sku === "CG-PEC", r);
g.__cookies = { ccb_empresa: String(lacteos) };
r = await llamar(productos.POST, "POST", "/productos", { cuerpo: { sku: "cg-pec", nombre: "Otro", clase_temperatura: "CONGELADO" } });
espera("el mismo SKU puede existir en otra empresa", r.estado === 201, r);

// --- Vencimiento por producto ------------------------------------------------------------------
g.__cookies = { ccb_empresa: String(avicola) };
r = await llamar(productos.POST, "POST", "/productos", { cuerpo: { sku: "cg-cad", nombre: "Cadera congelada", clase_temperatura: "CONGELADO", dias_alerta_vencimiento: 120, dias_fefo: 60, dias_caducado: 15 } });
espera("producto con vencimiento propio (120/60/15)", r.estado === 201 && r.json.data.alerta_efectiva === 120 && r.json.data.fefo_efectivo === 60 && r.json.data.caducado_efectivo === 15, r.json.data);
const cadId = r.json.data.id;
r = await llamar(producto.PATCH, "PATCH", `/productos/${cadId}`, { cuerpo: { dias_caducado: 70 }, params: { id: String(cadId) } });
espera("vencimiento propio incoherente → 422 UMBRALES_INVALIDOS", r.estado === 422 && r.json.error.codigo === "UMBRALES_INVALIDOS", r);
r = await llamar(producto.PATCH, "PATCH", `/productos/${cadId}`, { cuerpo: { dias_alerta_vencimiento: null, dias_fefo: null, dias_caducado: null }, params: { id: String(cadId) } });
espera("vaciar el vencimiento propio vuelve a los días de la empresa", r.estado === 200 && r.json.data.dias_fefo === null && r.json.data.fefo_efectivo === 30 && r.json.data.caducado_efectivo === 7, r.json.data);
r = await llamar(producto.PATCH, "PATCH", `/productos/${cadId}`, { cuerpo: { dias_fefo: 45 }, params: { id: String(cadId) } });
espera("cambiar solo el FEFO del producto", r.estado === 200 && r.json.data.fefo_efectivo === 45 && r.json.data.alerta_efectiva === 90, r.json.data);

g.__cookies = { ccb_empresa: String(avicola) };
r = await llamar(miembro.PATCH, "PATCH", `/miembros/${anaId}`, { cuerpo: { rol: "supervisor" }, params: { id: String(anaId) } });
espera("admin cambia el rol de un miembro", r.estado === 200 && r.json.data.rol === "supervisor", r);

como("auth0|gerente", "gerente@frigonorte.co", "Gerente Frigo", true);
r = await llamar(yo.GET, "GET", "/yo");
espera("admin invitado al crear la empresa entra a ella", r.json.data?.empresa.id === frigo && r.json.data.rol === "admin", r);
r = await llamar(miembro.PATCH, "PATCH", `/miembros/${r.json.data.id}`, { cuerpo: { rol: "consulta" }, params: { id: String(r.json.data.id) } });
espera("no puede quitarse su propio rol de admin", r.estado === 409, r);

// --- Asistente de bodega -----------------------------------------------------------------------
como("auth0|jefe", "jefe@plataforma.co", "Jefe Plataforma", true, avicola);
const gIA = globalThis as unknown as { __ia?: Record<string, unknown>; __iaLlamadas?: Array<{ messages: Array<{ role: string; content: string }>; instructions: string }> };

// Con IA: el modelo (simulado) elige una herramienta; la tabla sale de la consulta real
gIA.__ia = { herramienta: "ubicacion_producto", entrada: { skus: ["cg-ala"] }, texto: "Las alas están en **CG-R01-N1-P03**." };
r = await llamar(asistente.POST, "POST", "/asistente", {
  cuerpo: { pregunta: "oye, ¿por dónde andan las alitas?", historial: [{ rol: "persona", texto: "hola" }, { rol: "asistente", texto: "Hola, ¿en qué te ayudo?" }] },
});
espera("asistente IA: usa la herramienta y muestra la tabla real", r.estado === 200 && r.json.data.modo === "ia" && r.json.data.intencion === "UBICACION" && r.json.data.texto.includes("CG-R01-N1-P03") && r.json.data.tabla.filas.length > 0, r.json);
const ultimaLlamada = gIA.__iaLlamadas!.at(-1)!;
espera("asistente IA: envía el historial y la pregunta", ultimaLlamada.messages.length === 3 && ultimaLlamada.messages[2].content.includes("alitas"), ultimaLlamada.messages);
espera("asistente IA: el catálogo del prompt es solo de la empresa activa", ultimaLlamada.instructions.includes("CG-ALA") && !/helado/i.test(ultimaLlamada.instructions), ultimaLlamada.instructions.slice(0, 200));
gIA.__ia = { herramienta: "por_vencer", entrada: { zonas: ["rf"], dias: 30 }, texto: "En refrigerados vencen 2 lotes este mes." };
r = await llamar(asistente.POST, "POST", "/asistente", { cuerpo: { pregunta: "¿qué se me va a dañar este mes en la nevera?" } });
espera("asistente IA: vencimientos con zona y plazo", r.json.data.intencion === "POR_VENCER" && r.json.data.tabla?.filas.every((f: unknown[]) => Number(f[3]) <= 30), r.json);
gIA.__ia = { herramienta: "stock", entrada: { skus: ["XX-NO-EXISTE"] }, texto: "No encontré ese producto." };
r = await llamar(asistente.POST, "POST", "/asistente", { cuerpo: { pregunta: "¿cuánto hay de helado?" } });
espera("asistente IA: SKU ajenos o inventados no consultan nada", r.json.data.modo === "ia" && !r.json.data.tabla, r.json);
gIA.__ia = { herramienta: "contenido_ubicacion", entrada: { codigo: "ZZ-99" }, texto: "Esa ubicación no existe." };
r = await llamar(asistente.POST, "POST", "/asistente", { cuerpo: { pregunta: "¿qué hay en ZZ-99?" } });
espera("asistente IA: ubicación inexistente", r.json.data.modo === "ia" && r.json.data.texto === "Esa ubicación no existe.", r.json);
gIA.__ia = { herramienta: "plan_optimizacion", entrada: {}, texto: "El plan tiene varios traslados; ¿preparo el primero?" };
r = await llamar(asistente.POST, "POST", "/asistente", { cuerpo: { pregunta: "Necesito un plan con los productos actuales para optimizar la bodega por espacio y por tipo de producto" } });
espera("IA: plan de optimización con la tabla de traslados", r.json.data.modo === "ia" && r.json.data.intencion === "OPTIMIZAR" && r.json.data.tabla?.filas.length > 0, r.json.data);
const pasoPlan = (gIA.__iaLlamadas!.at(-1)! as any).prepareStep;
espera("IA: en el primer paso se obliga a usar plan_optimizacion", pasoPlan?.({ stepNumber: 0 })?.toolChoice?.toolName === "plan_optimizacion" && !pasoPlan?.({ stepNumber: 1 })?.toolChoice, "");
espera("IA: el prompt enseña a explicar el plan", /OPTIMIZAR LA BODEGA/.test(gIA.__iaLlamadas!.at(-1)!.instructions), "");
gIA.__ia = { texto: "Hola." };
await llamar(asistente.POST, "POST", "/asistente", { cuerpo: { pregunta: "hola" } });
espera("IA: sin pregunta de plan no se obliga ninguna herramienta", !(gIA.__iaLlamadas!.at(-1)! as any).prepareStep?.({ stepNumber: 0 })?.toolChoice, "");
gIA.__ia = { texto: "No tengo información sobre camiones programados para hoy. 🚚" };
r = await llamar(asistente.POST, "POST", "/asistente", { cuerpo: { pregunta: "¿Hay camiones programados para hoy?" } });
espera("IA: camiones obliga camiones_programados en el primer paso", (gIA.__iaLlamadas!.at(-1)! as any).prepareStep?.({ stepNumber: 0 })?.toolChoice?.toolName === "camiones_programados", "");
espera("IA: si responde datos sin consultar, responden las reglas", r.json.data.modo === "reglas" && r.json.data.intencion === "CAMIONES" && !/No tengo información/.test(r.json.data.texto), r.json.data);

// Órdenes propuestas por la IA: se validan y quedan listas, pero no se registran solas
r = await llamar(existenciasRuta.GET, "GET", "/existencias?sku=CG-ALA");
const ala = r.json.data.find((x: any) => x.zona_codigo === "CG" && x.cantidad > 0);
const [libreCG] = await consulta<{ codigo: string }>(
  `SELECT u.codigo FROM ubicaciones u JOIN zonas z ON z.id = u.zona_id
   WHERE u.empresa_id = $1 AND z.codigo = 'CG' AND u.activo
     AND NOT EXISTS (SELECT 1 FROM existencias e WHERE e.ubicacion_id = u.id AND e.cantidad > 0)
   ORDER BY u.codigo LIMIT 1`, [avicola]);
const [posRF] = await consulta<{ codigo: string }>(
  `SELECT u.codigo FROM ubicaciones u JOIN zonas z ON z.id = u.zona_id WHERE u.empresa_id = $1 AND z.codigo = 'RF' ORDER BY u.codigo LIMIT 1`, [avicola]);
gIA.__ia = { herramienta: "proponer_movimiento", entrada: { tipo: "TRASLADO", sku: "cg-ala", origen: ala.ubicacion.toLowerCase(), destino: libreCG.codigo, lote: ala.lote }, texto: "Preparé el traslado; toca **Confirmar**." };
r = await llamar(asistente.POST, "POST", "/asistente", { cuerpo: { pregunta: `pasa las alas de ${ala.ubicacion} a ${libreCG.codigo}` } });
const prop = r.json.data.propuesta;
espera("IA: propone un traslado válido con datos reales", r.json.data.intencion === "PROPUESTA" && prop?.tipo === "TRASLADO" && prop.origen === ala.ubicacion && prop.destino === libreCG.codigo && prop.cantidad === ala.cantidad && prop.lote === ala.lote, r.json);
r = await llamar(existenciasRuta.GET, "GET", `/existencias?ubicacion=${libreCG.codigo}`);
espera("IA: la propuesta NO mueve nada hasta confirmar", r.json.data.length === 0, r.json.data);
espera("IA: el prompt maestro trae reglas, ejemplos y seguridad", /REGLAS DE NEGOCIO/.test(gIA.__iaLlamadas!.at(-1)!.instructions) && /SEGURIDAD/.test(gIA.__iaLlamadas!.at(-1)!.instructions) && /puedes preparar órdenes/.test(gIA.__iaLlamadas!.at(-1)!.instructions), "");

gIA.__ia = { herramienta: "proponer_movimiento", entrada: { tipo: "TRASLADO", sku: "CG-ALA", origen: ala.ubicacion, destino: posRF.codigo, lote: ala.lote }, texto: "No se puede." };
r = await llamar(asistente.POST, "POST", "/asistente", { cuerpo: { pregunta: "pasa las alas a refrigerados" } });
espera("IA: congelado a refrigerados → sin propuesta", r.json.data.modo === "ia" && !r.json.data.propuesta, r.json.data);
gIA.__ia = { herramienta: "proponer_movimiento", entrada: { tipo: "SALIDA", sku: "CG-ALA", origen: ala.ubicacion, lote: ala.lote, cantidad: ala.cantidad + 1 }, texto: "No alcanza." };
r = await llamar(asistente.POST, "POST", "/asistente", { cuerpo: { pregunta: "despacha más alas de las que hay" } });
espera("IA: más cantidad de la disponible → sin propuesta", r.json.data.modo === "ia" && !r.json.data.propuesta, r.json.data);
gIA.__ia = { herramienta: "proponer_movimiento", entrada: { tipo: "TRASLADO", sku: "CG-HEL-VAI", origen: ala.ubicacion, destino: libreCG.codigo }, texto: "Ese producto no es de esta bodega." };
r = await llamar(asistente.POST, "POST", "/asistente", { cuerpo: { pregunta: "mueve el helado" } });
espera("IA: producto de otra bodega → sin propuesta", r.json.data.modo === "ia" && !r.json.data.propuesta, r.json.data);

// La persona confirma: se registra con la API de movimientos de siempre
r = await llamar(movs.POST, "POST", "/movimientos", { cuerpo: { tipo: prop.tipo, sku: prop.sku, lote: prop.lote, cantidad: prop.cantidad, origen: prop.origen, destino: prop.destino, estiba: prop.estiba, motivo: prop.motivo, referencia: prop.referencia } });
espera("confirmar la propuesta registra el traslado", r.estado === 201 && r.json.data.destino === libreCG.codigo && r.json.data.referencia === "ASISTENTE-IA", r.json);
r = await llamar(existenciasRuta.GET, "GET", `/existencias?ubicacion=${libreCG.codigo}`);
espera("tras confirmar, la estiba está en el destino", r.json.data.length === 1 && r.json.data[0].sku === "CG-ALA", r.json.data);

// Rol de solo consulta: la IA no prepara órdenes
r = await llamar(miembro.PATCH, "PATCH", `/miembros/${anaId}`, { cuerpo: { rol: "consulta" }, params: { id: String(anaId) } });
como("auth0|ana", "ana@bodega.co", "Ana Operaria", true, avicola);
gIA.__ia = { herramienta: "proponer_movimiento", entrada: { tipo: "TRASLADO", sku: "CG-ALA", origen: libreCG.codigo, destino: ala.ubicacion }, texto: "Tu rol no puede." };
r = await llamar(asistente.POST, "POST", "/asistente", { cuerpo: { pregunta: "devuelve las alas" } });
espera("IA: rol consulta → sin propuesta y el prompt lo sabe", r.json.data.modo === "ia" && !r.json.data.propuesta && /solo consulta/.test(gIA.__iaLlamadas!.at(-1)!.instructions), r.json.data);
como("auth0|jefe", "jefe@plataforma.co", "Jefe Plataforma", true, avicola);
r = await llamar(miembro.PATCH, "PATCH", `/miembros/${anaId}`, { cuerpo: { rol: "supervisor" }, params: { id: String(anaId) } });

// Qwen3 propio: el razonamiento interno no llega a la pantalla
gIA.__ia = { texto: "<think>pensando…</think>Hola, ¿en qué te ayudo?" };
r = await llamar(asistente.POST, "POST", "/asistente", { cuerpo: { pregunta: "hola" } });
espera("IA: se quita el bloque <think> de Qwen3", r.json.data.texto === "Hola, ¿en qué te ayudo?", r.json.data);
process.env.IA_PROPIA_URL = "https://ia.ejemplo.co/v1";
process.env.IA_PROPIA_MODELO = "Qwen/Qwen3-4B";
gIA.__ia = { texto: "Listo." };
r = await llamar(asistente.POST, "POST", "/asistente", { cuerpo: { pregunta: "hola" } });
const conQwen = gIA.__iaLlamadas!.at(-1)! as any;
espera("IA propia: usa el servidor propio con Qwen3 y apaga el modo de razonamiento", conQwen.instructions.trim().endsWith("/no_think") && conQwen.model?.modelId === "Qwen/Qwen3-4B" && !conQwen.providerOptions, { modelo: conQwen.model?.modelId, fin: conQwen.instructions.slice(-20) });
process.env.IA_PROPIA_URL = "https://ollama.com/v1";
process.env.IA_PROPIA_MODELO = "gpt-oss:20b";
gIA.__ia = { texto: "Listo." };
r = await llamar(asistente.POST, "POST", "/asistente", { cuerpo: { pregunta: "hola" } });
const conOllama = gIA.__iaLlamadas!.at(-1)! as any;
espera("Ollama Cloud: gpt-oss con razonamiento bajo y sin /no_think", conOllama.model?.modelId === "gpt-oss:20b" && conOllama.providerOptions?.["ia-propia"]?.reasoningEffort === "low" && !conOllama.instructions.trim().endsWith("/no_think"), { modelo: conOllama.model?.modelId, opciones: conOllama.providerOptions });
process.env.IA_PROPIA_RAZONAMIENTO = "medium";
r = await llamar(asistente.POST, "POST", "/asistente", { cuerpo: { pregunta: "hola" } });
espera("Ollama Cloud: IA_PROPIA_RAZONAMIENTO cambia el nivel", (gIA.__iaLlamadas!.at(-1)! as any).providerOptions?.["ia-propia"]?.reasoningEffort === "medium", "");
delete process.env.IA_PROPIA_RAZONAMIENTO;
delete process.env.IA_PROPIA_URL;
delete process.env.IA_PROPIA_MODELO;

// Camiones de recepción programados: en la base de datos, por bodega, visibles para la IA
const hoyBog = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date());
const camion = (id: string, hora: string, extra: Record<string, unknown> = {}) => ({
  id, fecha: hoyBog, hora, placa: "TRK-315", proveedor: "Planta de beneficio", fase: "PROGRAMADO",
  mezcla: { CG: 15, RF: 12, SC: 6 }, estibas: [], descargadas: 0, leidas: 0, guardadas: 0, registradas: [], errores: 0, mensaje: "", lecturas: [], ...extra,
});
r = await llamar(camionesRuta.PUT, "PUT", "/camiones", { cuerpo: { camiones: [camion("CAM-PRUEBA-1", "23:59"), camion("CAM-PRUEBA-2", "00:01", { placa: "TRK-100" })] } });
espera("camiones: se guardan en la base", r.estado === 200 && r.json.data.guardados === 2, r.json);
r = await llamar(camionesRuta.PUT, "PUT", "/camiones", { cuerpo: { camiones: [camion("CAM-PRUEBA-1", "23:59", { proveedor: "Granja El Roble" })] } });
r = await llamar(camionesRuta.GET, "GET", `/camiones?desde=${hoyBog}&hasta=${hoyBog}`);
const c1 = r.json.data.find((c: any) => c.id === "CAM-PRUEBA-1");
espera("camiones: se listan con su detalle y se actualizan", r.json.data.length === 2 && c1.hora === "23:59" && c1.estibas === 33 && c1.proveedor === "Granja El Roble" && c1.datos.placa === "TRK-315" && r.json.data[0].id === "CAM-PRUEBA-2", r.json.data);
r = await llamar(camionesRuta.PUT, "PUT", "/camiones", { cuerpo: { camiones: [camion("x", "25:00")] } });
espera("camiones: datos inválidos → error de validación", r.estado >= 400 && r.estado < 500 && r.json.error?.codigo === "VALIDACION", r.json);
// Camión con los productos que trae (Operación › Programar camiones)
const conProductos = camion("CAM-PRUEBA-3", "22:30", {
  placa: "ABC123", proveedor: "Granja El Roble", mezcla: { CG: 4, RF: 2, SC: 0 },
  productos: [
    { sku: "CG-ALA", producto: "Alas de pollo congeladas", estibas: 4, unidades: 10, lote: "L-ROBLE-01" },
    { sku: "RF-PEC", producto: "Pechuga fresca", estibas: 2, vence: hoyBog },
  ],
});
r = await llamar(camionesRuta.PUT, "PUT", "/camiones", { cuerpo: { camiones: [conProductos] } });
espera("camiones: se programan con sus productos", r.estado === 200 && r.json.data.guardados === 1, r.json);
r = await llamar(camionesRuta.GET, "GET", `/camiones?desde=${hoyBog}&hasta=${hoyBog}`);
const c3 = r.json.data.find((c: any) => c.id === "CAM-PRUEBA-3");
espera("camiones: guardan los productos, lote y unidades", c3?.estibas === 6 && c3.datos.productos.length === 2 && c3.datos.productos[0].lote === "L-ROBLE-01" && c3.datos.productos[0].unidades === 10 && c3.placa === "ABC123", c3);
r = await llamar(camionesRuta.PUT, "PUT", "/camiones", { cuerpo: { camiones: [{ ...conProductos, mezcla: { CG: 5, RF: 2, SC: 0 } }] } });
espera("camiones: estibas por zona distintas a los productos → validación", r.estado === 422 && r.json.error?.codigo === "VALIDACION", r.json);
r = await llamar(camionesRuta.PUT, "PUT", "/camiones", { cuerpo: { camiones: [{ ...conProductos, mezcla: { CG: 0, RF: 0, SC: 0 }, productos: [{ sku: "RF-PEC", estibas: 0 }] }] } });
espera("camiones: producto con 0 estibas → validación", r.estado === 422 && r.json.error?.codigo === "VALIDACION", r.json);
r = await llamar(camionesRuta.PUT, "PUT", "/camiones", { cuerpo: { camiones: [{ ...conProductos, mezcla: { CG: 0, RF: 3, SC: 0 }, productos: [{ sku: "RF-LEC-1L", estibas: 3 }] }] } });
espera("camiones: producto de otra bodega → 422", r.estado === 422 && r.json.error?.codigo === "PRODUCTO_INVALIDO", r.json);
r = await llamar(camionRuta.DELETE, "DELETE", "/camiones/CAM-PRUEBA-3", { params: { id: "CAM-PRUEBA-3" } });
espera("camiones: quitar el camión con productos", r.estado === 200, r.json);
como("auth0|jefe", "jefe@plataforma.co", "Jefe Plataforma", true, lacteos);
r = await llamar(camionesRuta.GET, "GET", "/camiones");
espera("camiones: otra bodega no los ve", r.estado === 200 && !r.json.data.some((c: any) => c.id.startsWith("CAM-PRUEBA")), r.json.data);
como("auth0|jefe", "jefe@plataforma.co", "Jefe Plataforma", true, avicola);

gIA.__ia = { herramienta: "camiones_programados", entrada: { cuando: "hoy" }, texto: "Hoy llega un camión a las 23:59." };
r = await llamar(asistente.POST, "POST", "/asistente", { cuerpo: { pregunta: "¿hay camiones programados hoy?" } });
espera("IA: consulta los camiones programados de hoy", r.json.data.modo === "ia" && r.json.data.intencion === "CAMIONES" && r.json.data.tabla?.filas.length === 2 && /camiones_programados/.test(gIA.__iaLlamadas!.at(-1)!.instructions), r.json.data);

r = await llamar(camionRuta.DELETE, "DELETE", "/camiones/CAM-PRUEBA-2", { params: { id: "CAM-PRUEBA-2" } });
espera("camiones: quitar uno", r.estado === 200 && r.json.data.eliminado === "CAM-PRUEBA-2", r.json);
r = await llamar(camionRuta.DELETE, "DELETE", "/camiones/CAM-PRUEBA-2", { params: { id: "CAM-PRUEBA-2" } });
espera("camiones: quitar uno que no existe → 404", r.estado === 404, r.json);

// Sin IA disponible: responde el asistente por reglas
gIA.__ia = { falla: true };
const preguntar = async (pregunta: string) => {
  const res = await llamar(asistente.POST, "POST", "/asistente", { cuerpo: { pregunta } });
  if (process.env.VER_ASISTENTE) console.log(`\n» ${pregunta}\n  [${res.json.data?.intencion}] ${res.json.data?.texto?.replace(/\n/g, "\n  ")}\n  tabla: ${res.json.data?.tabla?.filas?.length ?? 0} filas · ${res.json.data?.tabla?.filas?.[0]?.map((c: any) => (typeof c === "object" ? c.texto : c)).join(" | ") ?? ""}`);
  return res;
};
r = await llamar(asistente.GET, "GET", "/asistente");
espera("asistente: saludo con preguntas sugeridas", r.estado === 200 && r.json.data.intencion === "BIENVENIDA" && r.json.data.sugerencias.length >= 4 && /Avícola/.test(r.json.data.texto), r.json);
r = await preguntar("¿Dónde están las alas de pollo?");
espera("asistente: ubicación de un producto (respaldo por reglas)", r.estado === 200 && r.json.data.modo === "reglas" && r.json.data.intencion === "UBICACION" && r.json.data.tabla.filas.length > 0 && /CG-ALA/.test(r.json.data.texto), r.json);
r = await preguntar("¿Qué productos están próximos a vencer?");
espera("asistente: próximos a vencer", r.json.data.intencion === "POR_VENCER" && r.json.data.tabla?.filas.length > 0, r.json);
r = await preguntar("qué vence en los próximos 30 días en refrigerados");
espera("asistente: vencer con plazo y zona", r.json.data.intencion === "POR_VENCER" && r.json.data.tabla?.filas.every((f: any[]) => Number(f[3]) <= 30), r.json);
r = await preguntar("¿Hay camiones programados para hoy?");
espera("asistente: camiones programados (reglas)", r.json.data.intencion === "CAMIONES" && r.json.data.tabla?.filas.length === 1 && /23:59/.test(r.json.data.texto) && /TRK-315/.test(r.json.data.texto), r.json.data);
r = await preguntar("qué camiones llegan mañana");
espera("asistente: sin camiones mañana", r.json.data.intencion === "CAMIONES" && /No hay camiones/.test(r.json.data.texto) && /mañana/.test(r.json.data.texto), r.json.data);
r = await preguntar("¿Hay espacios libres en congelados?");
espera("asistente: espacios por zona", r.json.data.intencion === "ESPACIOS" && r.json.data.tabla.filas.length === 1 && /posici/.test(r.json.data.texto), r.json);
r = await preguntar("¿Dónde guardo pechuga fresca?");
espera("asistente: dónde guardar según temperatura", r.json.data.intencion === "ESPACIOS" && /Refrigerad/i.test(r.json.data.tabla.filas[0][0].texto), r.json);
r = await preguntar("despachar 30 de RF-SAL");
espera("asistente: plan de despacho FEFO", r.json.data.intencion === "DESPACHO" && r.json.data.tabla.filas.length > 0 && r.json.data.enlace.href.includes("nuevo=SALIDA"), r.json);
r = await preguntar("¿Qué caducados hay?");
espera("asistente: caducados", r.json.data.intencion === "CADUCADOS", r.json);
r = await preguntar("¿cuánto hay de harina?");
espera("asistente: stock de un producto", r.json.data.intencion === "STOCK" && /SC-HAR/.test(r.json.data.texto), r.json);
r = await preguntar("qué hay que reponer");
espera("asistente: stock bajo", r.json.data.intencion === "STOCK_BAJO", r.json);
r = await preguntar("qué hizo el AMR-01");
espera("asistente: movimientos de un robot", r.json.data.intencion === "MOVIMIENTOS" && r.json.data.tabla?.filas.length > 0, r.json);
r = await preguntar("qué hay en CG-R01-N1-P01");
espera("asistente: contenido de una ubicación", r.json.data.intencion === "CONTENIDO_UBICACION" && /CG-R01-N1-P01/.test(r.json.data.texto), r.json);
r = await preguntar("qué hay en congelados");
espera("asistente: contenido de una zona", r.json.data.intencion === "CONTENIDO_ZONA", r.json);
r = await preguntar("¿cómo está la bodega?");
espera("asistente: resumen", r.json.data.intencion === "RESUMEN" && r.json.data.tabla.filas.length === 6, r.json);
r = await preguntar("¿qué hay que despachar primero?");
espera("asistente: FEFO", r.json.data.intencion === "FEFO", r.json);
r = await preguntar("Necesito que me hagas un plan con los productos actuales que tengo en la bodega para optimizar por espacio y por tipo de producto");
espera("asistente: plan de optimización (respaldo por reglas)", r.json.data.intencion === "OPTIMIZAR" && /posiciones/.test(r.json.data.texto), r.json.data);
r = await preguntar("¿Qué hay en la bodega?");
espera("asistente: «¿qué hay en la bodega?» lista los productos", r.json.data.intencion === "INVENTARIO" && r.json.data.tabla?.filas.length > 0 && /productos?\*\* con existencias/.test(r.json.data.texto), r.json.data);
{
  await consulta("UPDATE empresas SET sector = 'Helados' WHERE id = $1", [frigo]);
  const vacia = await responderReglas("¿Qué hay en la bodega?", { id: frigo, nombre: "Frigorífico del Norte" });
  espera("asistente: bodega vacía lo dice y nombra su sector", vacia.intencion === "INVENTARIO" && /está vacía/.test(vacia.texto) && /helados/.test(vacia.texto) && !vacia.tabla, vacia);
  const duda = await responderReglas("blablá xyz", { id: frigo, nombre: "Frigorífico del Norte" });
  espera("asistente: los ejemplos son del sector (helados, no pechuga)", /helado/.test(duda.texto) && !/pechuga/.test(duda.texto), duda.texto);
  const hola = await bienvenidaReglas({ id: frigo, nombre: "Frigorífico del Norte" }, "Andrea");
  espera("asistente: el saludo nombra el sector", /\(helados\)/.test(hola.texto), hola.texto);
  await consulta("UPDATE empresas SET sector = 'Panadería artesanal' WHERE id = $1", [frigo]);
  const otro = await responderReglas("¿Qué hay en la bodega?", { id: frigo, nombre: "Frigorífico del Norte" });
  espera("asistente: un sector escrito a mano también se usa", /panadería artesanal/.test(otro.texto), otro.texto);
}
r = await preguntar("alertas");
espera("asistente: alertas", r.json.data.intencion === "ALERTAS", r.json);
r = await preguntar("xyz abc");
espera("asistente: pregunta no entendida ofrece ejemplos", r.json.data.intencion === "NO_ENTENDIDO" && r.json.data.sugerencias.length > 0, r.json);
r = await preguntar("¿Dónde hay helado de vainilla?");
espera("asistente: no ve productos de otra empresa", r.json.data.intencion === "PRODUCTO_DESCONOCIDO", r.json);
r = await preguntar("");
espera("asistente: pregunta vacía → 422", r.estado === 422, r);
nadie();
r = await llamar(asistente.POST, "POST", "/asistente", { cuerpo: { pregunta: "hola" } });
espera("asistente: sin sesión → 401", r.estado === 401, r);

// --- Revocar clave ---------------------------------------------------------------------------
como("auth0|jefe", "jefe@plataforma.co", "Jefe Plataforma", true, avicola);
r = await llamar(key.DELETE, "DELETE", `/api-keys/${claveId}`, { params: { id: String(claveId) } });
espera("revocar clave", r.estado === 200, r);
nadie();
r = await llamar(stock.GET, "GET", "/stock", { clave });
espera("clave revocada → 401", r.estado === 401, r);

// --- Clientes de la bodega (dueños de la mercancía) ----------------------------------------
como("auth0|jefe", "jefe@plataforma.co", "Jefe Plataforma", true, avicola);
r = await llamar(clientesRuta.GET, "GET", "/clientes");
espera("cada bodega lista sus clientes con lo que tienen guardado", r.estado === 200 && r.json.data.length === 2 && r.json.data.every((c: any) => c.unidades > 0), r.json);
const roble = r.json.data.find((c: any) => c.nombre.startsWith("Granja El Roble")).id;
r = await llamar(clientesRuta.POST, "POST", "/clientes", { cuerpo: { nombre: "Distribuidora Andina", nit: "900999000-1", contacto: "Sofía" } });
espera("registrar cliente", r.estado === 201 && r.json.data.nombre === "Distribuidora Andina" && r.json.data.productos === 0, r);
const andina = r.json.data.id;
r = await llamar(clientesRuta.POST, "POST", "/clientes", { cuerpo: { nombre: "distribuidora andina" } });
espera("nombre de cliente repetido en la misma bodega → 409", r.estado === 409, r);
r = await llamar(productos.POST, "POST", "/productos", { cuerpo: { sku: "rf-yog", nombre: "Yogur de prueba", clase_temperatura: "REFRIGERADO", cliente_id: andina } });
espera("producto nuevo con su cliente dueño", r.estado === 201 && r.json.data.cliente === "Distribuidora Andina", r);
como("auth0|jefe", "jefe@plataforma.co", "Jefe Plataforma", true, lacteos);
r = await llamar(clientesRuta.GET, "GET", "/clientes");
espera("otra bodega no ve esos clientes", r.json.data.every((c: any) => c.nombre !== "Distribuidora Andina" && !c.nombre.startsWith("Granja")), r.json);
const clienteLacteos = r.json.data[0].id;
r = await llamar(clientesRuta.POST, "POST", "/clientes", { cuerpo: { nombre: "Distribuidora Andina" } });
espera("el mismo nombre de cliente puede existir en otra bodega", r.estado === 201, r);
r = await llamar(clienteRuta.GET, "GET", `/clientes/${andina}`, { params: { id: String(andina) } });
espera("no se abre un cliente de otra bodega → 404", r.estado === 404, r);
como("auth0|jefe", "jefe@plataforma.co", "Jefe Plataforma", true, avicola);
const yogur = (await llamar(productos.GET, "GET", "/productos")).json.data.find((p: any) => p.sku === "RF-YOG").id;
r = await llamar(producto.PATCH, "PATCH", `/productos/${yogur}`, { cuerpo: { cliente_id: clienteLacteos }, params: { id: String(yogur) } });
espera("asignar un cliente de otra bodega → 422 CLIENTE_INVALIDO", r.estado === 422 && r.json.error.codigo === "CLIENTE_INVALIDO", r);
r = await llamar(stock.GET, "GET", `/stock?cliente=${roble}`);
espera("stock filtrado por cliente", r.estado === 200 && r.json.data.length > 0 && r.json.data.every((f: any) => f.cliente_id === roble), r.json);
r = await llamar(clienteRuta.PATCH, "PATCH", `/clientes/${andina}`, { cuerpo: { activo: false }, params: { id: String(andina) } });
espera("desactivar cliente", r.estado === 200 && r.json.data.activo === false, r);
r = await llamar(miembro.PATCH, "PATCH", `/miembros/${anaId}`, { cuerpo: { rol: "operador" }, params: { id: String(anaId) } });
como("auth0|ana", "ana@bodega.co", "Ana Operaria", true);
r = await llamar(clientesRuta.POST, "POST", "/clientes", { cuerpo: { nombre: "Cliente pirata" } });
espera("operador no registra clientes → 403", r.estado === 403, r);
r = await llamar(clientesRuta.GET, "GET", "/clientes");
espera("operador sí consulta los clientes", r.estado === 200 && r.json.data.length >= 2, r);

// --- Registro de empresa propia (como en PyxisBot) ----------------------------------------
como("auth0|sinver", "sinver@frigoAndino.co", "Sin Verificar", false);
r = await llamar(registroBodega.POST, "POST", "/registro-bodega", { cuerpo: { nombre: "Frigo Falso" } });
espera("registrar empresa exige correo verificado", r.estado === 403 && r.json.error.codigo === "CORREO_NO_VERIFICADO", r);
como("auth0|nueva", "gerente@frigoandino.co", "Gerente Andino", true);
r = await llamar(registroBodega.POST, "POST", "/registro-bodega", { cuerpo: { nombre: "Frigorífico Andino", sector: "Cárnicos" } });
espera("persona sin empresa registra la suya", r.estado === 201 && r.json.data.empresa.slug === "frigorifico-andino" && g.__cookiesFijadas?.ccb_empresa === String(r.json.data.empresa.id), r);
const frigoAndino = r.json.data.empresa.id;
como("auth0|nueva", "gerente@frigoandino.co", "Gerente Andino", true, frigoAndino);
r = await llamar(yo.GET, "GET", "/yo");
espera("queda como administradora de su empresa", r.estado === 200 && r.json.data.empresa.id === frigoAndino && r.json.data.rol === "admin" && r.json.data.empresas.length === 1, r);
r = await llamar(zonasRuta.GET, "GET", "/zonas");
espera("su empresa nace con la bodega estándar (6 zonas)", r.estado === 200 && r.json.data.length === 6, r);
r = await llamar(stock.GET, "GET", "/stock");
espera("no ve el inventario de otras empresas", r.estado === 200 && r.json.data.length === 0, r);
r = await llamar(registroBodega.POST, "POST", "/registro-bodega", { cuerpo: { nombre: "Otra más" } });
espera("no puede registrar una segunda empresa por esta vía", r.estado === 409 && r.json.error.codigo === "YA_TIENE_EMPRESA", r);

// --- Tokens de acceso de Auth0 (API del Centro de Control) ----------------------------------
process.env.AUTH0_DOMAIN = "dev-prueba.us.auth0.com";
process.env.AUTH0_AUDIENCE = "https://centro-control-bodega.vercel.app/api";
const EMISOR = "https://dev-prueba.us.auth0.com/";
nadie();
r = await llamar(yo.GET, "GET", "/yo", { clave: `jwt~auth0|nueva~https://centro-control-bodega.vercel.app/api~${EMISOR}` });
espera("token de Auth0 para la API del Centro de Control → acceso a su empresa", r.estado === 200 && r.json.data.empresa.id === frigoAndino, r);
r = await llamar(yo.GET, "GET", "/yo", { clave: `jwt~auth0|nueva~https://api.pyxisbot.com~${EMISOR}` });
espera("token emitido para la API de PyxisBot → 401", r.estado === 401, r);
r = await llamar(yo.GET, "GET", "/yo", { clave: `jwt~auth0|nueva~https://centro-control-bodega.vercel.app/api~https://otro.auth0.com/` });
espera("token de otro emisor → 401", r.estado === 401, r);
r = await llamar(yo.GET, "GET", "/yo", { clave: `jwt~auth0|nadie~https://centro-control-bodega.vercel.app/api~${EMISOR}` });
espera("token de alguien que nunca ingresó → 401", r.estado === 401, r);
r = await llamar(stock.GET, "GET", "/stock", { clave: `jwt~auth0|nueva~https://centro-control-bodega.vercel.app/api~${EMISOR}`, cabeceras: { "x-empresa": "avicola-demo" } });
espera("token + X-Empresa de una empresa ajena → 401", r.estado === 401, r);
r = await llamar(stock.GET, "GET", "/stock", { clave: `jwt~auth0|jefe~https://centro-control-bodega.vercel.app/api~${EMISOR}`, cabeceras: { "x-empresa": "avicola-demo" } });
espera("token + X-Empresa elige la empresa", r.estado === 200 && r.json.data.length > 0, r);
delete process.env.AUTH0_AUDIENCE;
r = await llamar(yo.GET, "GET", "/yo", { clave: `jwt~auth0|nueva~https://centro-control-bodega.vercel.app/api~${EMISOR}` });
espera("sin AUTH0_AUDIENCE configurada no se aceptan tokens", r.estado === 401, r);

console.log(fallos ? `\n${fallos} FALLOS` : "\nTodo correcto");
process.exit(fallos ? 1 : 0);
