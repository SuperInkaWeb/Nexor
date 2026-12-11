// Aplica las migraciones SQL pendientes en Neon (y opcionalmente los datos demo).
//   npm run db:migrar          → migraciones de db/migrations
//   npm run db:demo            → migraciones + datos de demostración
//   npm run db:pruebas         → ejecuta db/pruebas (no deja cambios: hacen ROLLBACK)
// Lee DATABASE_URL de .env.local o del entorno.
import { Pool } from "@neondatabase/serverless";
import { readdir, readFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

if (!process.env.DATABASE_URL && existsSync(".env.local")) {
  for (const linea of readFileSync(".env.local", "utf8").split("\n")) {
    const m = linea.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"]*)"?\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}
if (!process.env.DATABASE_URL) {
  console.error("Falta DATABASE_URL (en .env.local o en el entorno).");
  process.exit(1);
}

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const args = new Set(process.argv.slice(2));

async function ejecutarCarpeta(carpeta, registrar) {
  const archivos = (await readdir(carpeta)).filter((f) => f.endsWith(".sql")).sort();
  for (const archivo of archivos) {
    if (registrar) {
      const { rowCount } = await pool.query("SELECT 1 FROM _migraciones WHERE archivo = $1", [archivo]);
      if (rowCount) {
        console.log(`·  ${archivo} (ya aplicada)`);
        continue;
      }
    }
    const sql = await readFile(path.join(carpeta, archivo), "utf8");
    await pool.query(sql);
    if (registrar) await pool.query("INSERT INTO _migraciones (archivo) VALUES ($1)", [archivo]);
    console.log(`✓  ${archivo}`);
  }
}

try {
  await pool.query(
    "CREATE TABLE IF NOT EXISTS _migraciones (archivo text PRIMARY KEY, aplicada timestamptz NOT NULL DEFAULT now())",
  );
  if (args.has("--pruebas")) {
    await ejecutarCarpeta("db/pruebas", false);
  } else {
    await ejecutarCarpeta("db/migrations", true);
    if (args.has("--demo")) {
      const { rows } = await pool.query("SELECT count(*)::int AS n FROM zonas");
      if (rows[0].n > 0) console.log("·  datos demo omitidos: la base ya tiene zonas");
      else await ejecutarCarpeta("db/seed", false);
    }
  }
  console.log("Listo.");
} catch (err) {
  console.error("Error:", err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
