import { useState } from "react";
import { useRouter } from "next/navigation";
import { ErrorCliente } from "@/lib/cliente";

// Utilidades compartidas por los formularios del catálogo (productos y clientes).

export type Categoria = { id: number; nombre: string };
export type ClienteOpcion = { id: number; nombre: string };
export type Umbrales = { alerta: number; fefo: number; caducado: number };

/** Envía un cambio, muestra el resultado y refresca la pantalla. */
export function useEnvio() {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<{ tono: string; texto: string; campos?: Record<string, string> }>();
  async function ejecutar(fn: () => Promise<string>) {
    setOcupado(true);
    setAviso(undefined);
    try {
      setAviso({ tono: "correcto", texto: await fn() });
      router.refresh();
      return true;
    } catch (e) {
      const ec = e instanceof ErrorCliente ? e : null;
      setAviso({
        tono: "critico",
        texto: ec?.message ?? "No se pudo conectar con el servidor",
        campos: Object.fromEntries((ec?.detalles ?? []).map((d) => [d.campo, d.mensaje])),
      });
      return false;
    } finally {
      setOcupado(false);
    }
  }
  return { ocupado, aviso, ejecutar };
}

