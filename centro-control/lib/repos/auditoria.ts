import "server-only";
import { consulta } from "../db";

export async function auditar(
  empresaId: number | null,
  usuarioId: number | null,
  accion: string,
  entidad: string,
  entidadId: string | number,
  datos: object = {},
) {
  await consulta(
    `INSERT INTO auditoria (empresa_id, usuario_id, accion, entidad, entidad_id, datos) VALUES ($1, $2, $3, $4, $5, $6)`,
    [empresaId, usuarioId, accion, entidad, String(entidadId), JSON.stringify(datos)],
  );
}
