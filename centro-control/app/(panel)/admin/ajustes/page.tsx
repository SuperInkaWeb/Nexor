import type { Metadata } from "next";
import { umbralesVencimiento } from "@/lib/repos/inventario";
import { usuarioDePagina } from "@/lib/pagina";
import { Encabezado, Panel, SinAcceso } from "@/components/ui";
import { FormAjustes } from "@/components/admin/Ajustes";

export const metadata: Metadata = { title: "Ajustes de vencimiento" };

export default async function Ajustes() {
  const yo = await usuarioDePagina();
  if (!yo.puede("configuracion:gestionar")) return <SinAcceso />;
  const u = await umbralesVencimiento(yo.empresa.id);

  return (
    <>
      <Encabezado
        empresa={yo.empresa.nombre}
        titulo="Ajustes de vencimiento"
        descripcion="Cuántos días antes del vencimiento cambia el estado de un lote. Son los días de la bodega: los usa todo producto que no tenga los suyos (Productos › Configurar)."
      />
      <div className="pila">
        <Panel titulo="Umbrales" icono="reloj">
          <FormAjustes inicial={u} />
        </Panel>
        <Panel titulo="Cómo se aplican" icono="ajustes" sinCuerpo>
          <div className="tabla-marco">
            <table className="tabla">
              <thead><tr><th>Días para vencer</th><th>Estado del lote</th><th>Qué hace el sistema</th></tr></thead>
              <tbody>
                <tr><td>Más de {u.alerta}</td><td>Vigente</td><td>Se despacha por FIFO (primero lo que entró antes).</td></tr>
                <tr><td>{u.fefo + 1} a {u.alerta}</td><td>Vigente con aviso</td><td>Alerta informativa para planear el despacho.</td></tr>
                <tr data-resalte="fefo"><td>{u.caducado + 1} a {u.fefo}</td><td>FEFO</td><td>Pasa al frente de la fila de despacho, ordenado por vencimiento. Alerta de advertencia.</td></tr>
                <tr data-resalte="caducado"><td>{u.caducado} o menos</td><td>Caducado</td><td>Deja de contar como disponible, no se despacha y debe ir al puesto de caducados. Alerta crítica hasta que se traslade.</td></tr>
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
    </>
  );
}
