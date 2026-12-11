// Sustituto del driver de Neon para pruebas locales: ejecuta el SQL con psql
// contra PRUEBAS_DB_URL (un PostgreSQL desechable con esquema + datos demo).
import { execFileSync } from "node:child_process";
function lit(v: unknown): string {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "number" || typeof v === "bigint") return String(v);
  if (typeof v === "boolean") return v ? "true" : "false";
  if (Array.isArray(v)) return `ARRAY[${v.map(lit).join(",")}]::text[]`;
  return "'" + String(v).replace(/'/g, "''") + "'";
}
export function neon(_url: string) {
  return {
    async query(text: string, params: unknown[] = []) {
      let sql = text;
      for (let i = params.length; i >= 1; i--) sql = sql.replaceAll("$" + i, lit(params[i - 1]));
      const sinRetorno =
        (/^\s*(INSERT|UPDATE|DELETE)/i.test(sql) && !/RETURNING/i.test(sql)) ||
        (/^\s*WITH/i.test(sql) && /\)\s*(INSERT|UPDATE|DELETE)\b/i.test(sql) && !/\bRETURNING\b(?![\s\S]*\)\s*(INSERT|UPDATE|DELETE)\b)/i.test(sql));
      const envuelto = sinRetorno ? `${sql}; SELECT '[]'` : `WITH t AS (${sql}) SELECT coalesce(json_agg(t), '[]') FROM t`;
      try {
        const out = execFileSync("psql", [process.env.PRUEBAS_DB_URL!, "-At", "-v", "ON_ERROR_STOP=1"], { input: envuelto, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });
        const lineas = out.trim().split("\n"); const i = lineas.findIndex((l) => l.startsWith("[")); return JSON.parse(lineas.slice(i).join("\n"));
      } catch (e: any) {
        const m = String(e.stderr).match(/ERROR:\s+(.*)/);
        const err: any = new Error(m ? m[1] : String(e.stderr) + String(e.message) + "\nSQL: " + envuelto.slice(0, 400));
        const code = String(e.stderr).includes("duplicate key") ? "23505" : undefined;
        err.code = code;
        throw err;
      }
    },
  };
}
export type NeonQueryFunction<A, B> = any;
