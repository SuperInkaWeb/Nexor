import { leerJson, ok, parametros, ruta } from "@/lib/api";
import { sinPermiso } from "@/lib/errores";
import { puede } from "@/lib/permisos";
import { exigirPermiso } from "@/lib/sesion";
import { listar, registrar } from "@/lib/repos/movimientos";
import { filtrosMovimientos, movimientoNuevo } from "@/lib/validacion";

/** Historial paginado: ?pagina=1&por_pagina=50&tipo=&sku=&ubicacion=&dispositivo=&desde=&hasta= */
export const GET = ruta(async (req) => {
  const { empresa } = await exigirPermiso(req, "inventario:leer");
  const { filas, meta } = await listar({ ...filtrosMovimientos.parse(parametros(req)), empresa: empresa.id });
  return ok(filas, { meta });
});

/**
 * Registra ENTRADA, SALIDA, TRASLADO o AJUSTE. Lo usan el panel, el AMR, los
 * AGV y el brazo clasificador. Los AJUSTE requieren rol supervisor o admin.
 */
export const POST = ruta(async (req) => {
  const actor = await exigirPermiso(req, "movimientos:registrar");
  const datos = movimientoNuevo.parse(await leerJson(req));
  if (datos.tipo === "AJUSTE" && !puede(actor.rol, "movimientos:ajustar")) throw sinPermiso();
  return ok(await registrar(datos, actor), { estado: 201 });
});
