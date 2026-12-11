import "server-only";
import { consulta, Filtros } from "../db";
import type { Alerta } from "../tipos";

export async function listar(empresa: number, f: { severidad?: string; tipo?: string } = {}) {
  const w = new Filtros()
    .agregar("empresa_id = ?", empresa)
    .agregar("severidad = ?", f.severidad)
    .agregar("tipo = ?", f.tipo);
  return consulta<Alerta>(
    `SELECT * FROM v_alertas ${w.where()}
     ORDER BY CASE severidad WHEN 'CRITICA' THEN 0 WHEN 'ADVERTENCIA' THEN 1 ELSE 2 END,
              CASE tipo WHEN 'CADUCADO' THEN 0 WHEN 'ZONA_INCOMPATIBLE' THEN 1 WHEN 'AGOTADO' THEN 2
                        WHEN 'FEFO' THEN 3 WHEN 'STOCK_BAJO' THEN 4 ELSE 5 END, titulo`,
    w.valores,
  );
}
