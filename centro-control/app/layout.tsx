import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";
// Estilos por tema, en este orden (los posteriores ajustan a los anteriores)
import "./estilos/01-base.css";
import "./estilos/02-marco.css";
import "./estilos/03-componentes.css";
import "./estilos/04-pantallas.css";
import "./estilos/05-pantallas-pequenas.css";
import "./estilos/06-productos.css";
import "./estilos/07-asistente.css";
import "./estilos/08-simulacion.css";
import "./estilos/09-portada.css";
import "./estilos/10-camiones.css";

const archivo = Archivo({
  subsets: ["latin"],
  axes: ["wdth"],
  variable: "--font-archivo",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Nexor · Centro de control de bodega", template: "%s · Nexor" },
  description: "Nexor: centro de control de bodegas y almacenes. Inventario por lote y ubicación, despacho FEFO, alertas de vencimiento y robots AMR, AGV y brazo clasificador en una sola pantalla.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#13212d" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-CO" className={archivo.variable}>
      <body>{children}</body>
    </html>
  );
}
