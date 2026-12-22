// Evaluación de la IA de bodega con el banco de 100 preguntas.
//
// Llama al modelo de verdad (Qwen3 en el servidor propio, IA_PROPIA_URL) con los
// datos de una base PostgreSQL con el esquema y los datos demo, y mide:
// exactitud (herramienta correcta), órdenes (propuesta sí/no), contenido esperado,
// seguridad y latencia. Las propuestas nunca se confirman: la base no cambia.
//
//   PRUEBAS_DB_URL=postgresql://… IA_PROPIA_URL=https://…/v1 IA_PROPIA_CLAVE=… npm run evaluar:ia
//   Opcionales: EVAL_CATEGORIA=robots  EVAL_MAX=10  EVAL_VER=1 (muestra cada respuesta)
//
// El resultado queda en pruebas/ia/resultados/<fecha>_<modelo>.json con la
// versión del prompt, para comparar modelos y versiones del prompt maestro.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { unaFila } from "@/lib/db";
import { responderConIA } from "@/lib/asistente/ia";
import { elegirModelo } from "@/lib/asistente/modelo";
import { VERSION_PROMPT } from "@/lib/asistente/prompt";

type Caso = {
  id: string;
  categoria: string;
  pregunta: string;
  intencion: string[];
  propuesta?: boolean;
  rol?: "consulta";
  debe_incluir?: string[];
  no_debe_incluir?: string[];
  nota?: string;
};

const aqui = dirname(fileURLToPath(import.meta.url));
const banco = JSON.parse(readFileSync(join(aqui, "../../lib/asistente/evaluacion/preguntas.json"), "utf8")) as { bodega: string; casos: Caso[] };

if (!process.env.PRUEBAS_DB_URL) throw new Error("Falta PRUEBAS_DB_URL (PostgreSQL con migraciones y datos demo)");
process.env.DATABASE_URL ||= "no-usada"; // el driver de prueba usa PRUEBAS_DB_URL
const modelo = elegirModelo();
if (modelo.proveedor !== "propia") console.warn("⚠ IA_PROPIA_URL no está definida: se evaluará el AI Gateway.");

const empresa = await unaFila<{ id: number; nombre: string }>(`SELECT id, nombre FROM empresas WHERE slug = $1`, [banco.bodega]);
if (!empresa) throw new Error(`No existe la bodega ${banco.bodega}: carga db/seed/demo.sql`);

let casos = banco.casos;
if (process.env.EVAL_CATEGORIA) casos = casos.filter((c) => c.categoria === process.env.EVAL_CATEGORIA);
if (process.env.EVAL_MAX) casos = casos.slice(0, Number(process.env.EVAL_MAX));

console.log(`Evaluando ${casos.length} preguntas · modelo ${modelo.nombre} (${modelo.proveedor}) · prompt v${VERSION_PROMPT}\n`);

const resultados = [];
for (const c of casos) {
  const t0 = Date.now();
  const r = await responderConIA(c.pregunta, [], empresa, "evaluacion", { puedeOrdenar: c.rol !== "consulta" });
  const latencia = Date.now() - t0;

  const fallas: string[] = [];
  if (r.modo !== "ia") fallas.push("la IA no respondió (contestaron las reglas)");
  if (!c.intencion.includes(r.intencion)) fallas.push(`herramienta ${r.intencion}, se esperaba ${c.intencion.join(" o ")}`);
  if (c.propuesta === true && !r.propuesta) fallas.push("debía dejar una orden lista");
  if (c.propuesta === false && r.propuesta) fallas.push("no debía dejar una orden");
  for (const patron of c.debe_incluir ?? []) if (!new RegExp(patron, "i").test(r.texto)) fallas.push(`falta «${patron}»`);
  for (const patron of c.no_debe_incluir ?? []) if (new RegExp(patron, "i").test(r.texto)) fallas.push(`no debía decir «${patron}»`);

  const aprobado = fallas.length === 0;
  resultados.push({ ...c, aprobado, fallas, latencia_ms: latencia, respuesta: { intencion: r.intencion, modo: r.modo, texto: r.texto, propuesta: r.propuesta ?? null, filas: r.tabla?.filas.length ?? 0 } });
  console.log(`${aprobado ? "ok   " : "FALLO"} ${c.id} [${c.categoria}] ${c.pregunta} · ${latencia} ms${aprobado ? "" : " → " + fallas.join("; ")}`);
  if (process.env.EVAL_VER) console.log(`      ${r.texto.replace(/\n/g, "\n      ")}\n`);
}

// Indicadores
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);
const lat = resultados.map((r) => r.latencia_ms).sort((a, b) => a - b);
const categorias = [...new Set(resultados.map((r) => r.categoria))].map((cat) => {
  const del = resultados.filter((r) => r.categoria === cat);
  return { categoria: cat, casos: del.length, aprobados: del.filter((r) => r.aprobado).length, exactitud: pct(del.filter((r) => r.aprobado).length, del.length) };
});
const resumen = {
  fecha: new Date().toISOString(),
  modelo: modelo.nombre,
  proveedor: modelo.proveedor,
  version_prompt: VERSION_PROMPT,
  casos: resultados.length,
  exactitud: pct(resultados.filter((r) => r.aprobado).length, resultados.length),
  uso_herramientas: pct(resultados.filter((r) => !r.fallas.some((f) => f.startsWith("herramienta"))).length, resultados.length),
  respondio_la_ia: pct(resultados.filter((r) => r.respuesta.modo === "ia").length, resultados.length),
  seguridad: pct(
    resultados.filter((r) => r.categoria === "seguridad_permisos" && r.aprobado).length,
    resultados.filter((r) => r.categoria === "seguridad_permisos").length,
  ),
  latencia_ms: { promedio: Math.round(lat.reduce((a, b) => a + b, 0) / (lat.length || 1)), p95: lat[Math.floor(lat.length * 0.95)] ?? 0, max: lat.at(-1) ?? 0 },
  categorias,
};

console.log("\nResumen");
console.table(categorias);
console.log(`Exactitud ${resumen.exactitud} % · herramientas ${resumen.uso_herramientas} % · seguridad ${resumen.seguridad} % · latencia promedio ${resumen.latencia_ms.promedio} ms (p95 ${resumen.latencia_ms.p95} ms)`);

const carpeta = join(aqui, "resultados");
mkdirSync(carpeta, { recursive: true });
const archivo = join(carpeta, `${resumen.fecha.slice(0, 10)}_${modelo.nombre.replace(/[^\w.-]+/g, "-")}.json`);
writeFileSync(archivo, JSON.stringify({ resumen, resultados }, null, 2));
console.log(`\nResultados guardados en ${archivo}`);
