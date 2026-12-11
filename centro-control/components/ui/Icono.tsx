// Iconos de trazo (24×24) dibujados para este proyecto; sin dependencias.
const TRAZOS: Record<string, string> = {
  tablero: "M3 13h8V3H3zM13 21h8v-8h-8zM13 3v6h8V3zM3 21h8v-4H3z",
  inventario: "M3 7l9-4 9 4-9 4-9-4zM3 7v10l9 4 9-4V7M12 11v10",
  ubicaciones: "M4 3h16v18H4zM4 9h16M4 15h16M10 3v18",
  alertas: "M12 3l10 18H2L12 3zM12 10v4M12 17.5v.5",
  movimientos: "M4 7h13l-3-3M20 17H7l3 3",
  caducados: "M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM4 4l16 16",
  productos: "M20 7L12 3 4 7v10l8 4 8-4zM4 7l8 4 8-4M8 5l8 4",
  equipo: "M16 20v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 20v-1a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8",
  claves: "M15 7a4 4 0 1 1-3.9 5H3v3h3v3h3v-3h2.1A4 4 0 0 1 15 7z",
  empresas: "M3 21h18M5 21V7l7-4 7 4v14M9 21v-5h6v5M9 10h.01M15 10h.01",
  ajustes: "M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M14 4v4M8 10v4M16 16v4",
  salir: "M15 4h4v16h-4M10 17l5-5-5-5M15 12H3",
  entrada: "M12 3v12M7 10l5 5 5-5M4 21h16",
  salida: "M12 21V9M7 14l5-5 5 5M4 3h16",
  traslado: "M4 12h16M14 6l6 6-6 6",
  ajuste: "M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3",
  mas: "M12 5v14M5 12h14",
  camion: "M3 6h11v10H3zM14 9h4l3 3v4h-7M7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
  correo: "M3 5h18v14H3zM3 6l9 7 9-7",
  copiar: "M9 9h11v11H9zM5 15H4V4h11v1",
  menu: "M4 6h16M4 12h16M4 18h16",
  buscar: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5",
  robot: "M5 9h14v9H5zM9 13h.01M15 13h.01M12 5v4M8 18v3M16 18v3",
  reloj: "M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z",
  check: "M5 12l5 5 9-10",
  enviar: "M4 12l16-8-6 16-2-7-8-1z",
  chat: "M4 5h16v11H9l-5 4zM8 9h8M8 12h5",
  cerrar: "M6 6l12 12M18 6L6 18",
  reiniciar: "M4 12a8 8 0 1 0 2.3-5.6M4 4v4h4",
};

export type NombreIcono = keyof typeof TRAZOS;

export function Icono({ nombre, tamano = 18, className = "icono" }: { nombre: NombreIcono | string; tamano?: number; className?: string }) {
  return (
    <svg
      className={className}
      width={tamano}
      height={tamano}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={TRAZOS[nombre] ?? TRAZOS.mas} />
    </svg>
  );
}
