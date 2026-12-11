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

const archivo = Archivo({
  subsets: ["latin"],
  axes: ["wdth"],
  variable: "--font-archivo",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Centro de Control · Bodega de frío", template: "%s · Centro de Control" },
  description: "Inventario, ubicaciones, alertas e historial de la bodega de cadena de frío.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#13283b" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-CO" className={archivo.variable}>
      <body>{children}</body>
    </html>
  );
}
