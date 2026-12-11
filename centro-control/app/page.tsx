import { redirect } from "next/navigation";
import { auth0 } from "@/lib/auth0";

const FLUJO = [
  { color: "var(--proceso)", titulo: "Recepción", texto: "El brazo clasifica por zona y categoría" },
  { color: "var(--congelado)", titulo: "Congelados", texto: "−25 a −18 °C" },
  { color: "var(--refrigerado)", titulo: "Refrigerados", texto: "0 a 4 °C" },
  { color: "var(--seco)", titulo: "Secos", texto: "Insumos y empaque" },
  { color: "var(--caducados)", titulo: "Caducados", texto: "≤ 7 días para vencer" },
  { color: "var(--despacho)", titulo: "Despacho", texto: "Cuatro muelles" },
];

export default async function Inicio() {
  if (await auth0.getSession()) redirect("/tablero");

  return (
    <main className="ingreso">
      <section className="ingreso-arte">
        <div>
          <h1>Centro de control de la bodega de frío</h1>
          <p>Para cada bodega y los clientes cuya mercancía guarda: stock por lote y ubicación, despacho FEFO, puesto de caducados, alertas y el historial de cada estiba que mueven el AMR, los AGV y el brazo clasificador.</p>
        </div>
        <ol className="ingreso-flujo" aria-label="Recorrido de la mercancía">
          {FLUJO.map((f) => (
            <li key={f.titulo} style={{ ["--color-zona" as string]: f.color }}>
              <strong>{f.titulo}</strong>
              {f.texto}
            </li>
          ))}
        </ol>
      </section>
      <section className="ingreso-acceso">
        <h2>Ingresa a tu bodega</h2>
        <p className="secundario">Cada bodega es un espacio cerrado: su inventario, sus clientes, su equipo y sus robots no los ve ninguna otra. Si tu bodega ya usa el Centro de Control, ingresa con el correo al que te invitaron. Si eres el gerente o el primero de tu bodega, crea tu cuenta y regístrala.</p>
        <a className="boton" data-tamano="grande" href="/auth/login?returnTo=/tablero">Ingresar</a>
        <a className="boton" data-variante="secundario" data-tamano="grande" href="/auth/login?returnTo=/tablero&screen_hint=signup">Crear cuenta y registrar mi bodega</a>
      </section>
    </main>
  );
}
