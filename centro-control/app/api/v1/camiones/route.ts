import { leerJson, ok, parametros, ruta } from "@/lib/api";
import { exigirProductosDeBodega, guardarCamiones, listarCamiones } from "@/lib/repos/camiones";
import { exigirPermiso } from "@/lib/sesion";
import { camionesGuardar } from "@/lib/validacion";

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Camiones de recepción programados de la bodega.
 * GET ?desde=AAAA-MM-DD&hasta=AAAA-MM-DD (opcionales).
 */
export const GET = ruta(async (req) => {
  const { empresa } = await exigirPermiso(req, "inventario:leer");
  const p = parametros(req);
  const desde = p.desde && FECHA.test(p.desde) ? p.desde : undefined;
  const hasta = p.hasta && FECHA.test(p.hasta) ? p.hasta : undefined;
  const filas = await listarCamiones(empresa.id, desde, hasta);
  return ok(filas, { meta: { total: filas.length } });
});

/**
 * Crea o actualiza camiones programados: { camiones: [...] } (el detalle completo va en datos).
 * Cada camión puede traer `productos` (sku, estibas, unidades, lote, vence); deben ser de esta bodega.
 */
export const PUT = ruta(async (req) => {
  const actor = await exigirPermiso(req, "movimientos:registrar");
  const { camiones } = camionesGuardar.parse(await leerJson(req));
  await exigirProductosDeBodega(actor.empresa.id, camiones.flatMap((c) => (c.productos ?? []).map((l) => l.sku)));
  const quien = actor.tipo === "USUARIO" ? actor.email : actor.dispositivo;
  const guardados = await guardarCamiones(
    actor.empresa.id,
    camiones.map((c) => ({ id: c.id, fecha: c.fecha, hora: c.hora, placa: c.placa, proveedor: c.proveedor, fase: c.fase, mezcla: c.mezcla, datos: c })),
    quien,
  );
  return ok({ guardados });
});
