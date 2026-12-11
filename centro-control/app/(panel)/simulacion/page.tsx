import type { Metadata } from "next";
import { usuarioDePagina } from "@/lib/pagina";
import { Encabezado, SinAcceso } from "@/components/ui";
import { SimuladorBodega } from "@/components/simulacion/SimuladorBodega";

export const metadata: Metadata = { title: "Simulación 3D" };

export default async function Simulacion() {
  const u = await usuarioDePagina();
  if (!u.puede("inventario:leer")) return <SinAcceso />;

  return (
    <>
      <Encabezado
        empresa={u.empresa.nombre}
        titulo="Simulación 3D de la bodega"
        descripcion="Gemelo digital en Unity con la bodega estándar: da la orden de organizar una estiba o de despachar y los AMR y AGV la ejecutan con el inventario real."
      />
      <SimuladorBodega puedeRegistrar={u.puede("movimientos:registrar")} />
    </>
  );
}
