// Marca de Nexor.
// El símbolo es una N hecha con dos parales de rack (blancos) unidos por la ruta
// de un robot (diagonal amarilla) que termina en una estiba. Colores: pizarra
// #13212D y amarillo de seguridad #F2B705, el de la cinta de piso de las bodegas.

export function SimboloNexor({ tamano = 36, titulo }: { tamano?: number; titulo?: string }) {
  return (
    <svg
      width={tamano}
      height={tamano}
      viewBox="0 0 48 48"
      role={titulo ? "img" : undefined}
      aria-hidden={titulo ? undefined : true}
      aria-label={titulo}
      className="simbolo-nexor"
    >
      <rect width="48" height="48" rx="10" fill="#13212D" />
      {/* parales del rack */}
      <rect x="10" y="10" width="6" height="28" rx="1.5" fill="#F3F6F7" />
      <rect x="32" y="10" width="6" height="28" rx="1.5" fill="#F3F6F7" />
      {/* niveles del rack */}
      <rect x="32" y="19" width="6" height="1.6" fill="#13212D" opacity=".35" />
      <rect x="32" y="28" width="6" height="1.6" fill="#13212D" opacity=".35" />
      {/* ruta del robot */}
      <path d="M13 12 L33.5 34.5" stroke="#F2B705" strokeWidth="5.2" strokeLinecap="round" />
      {/* estiba al final de la ruta */}
      <rect x="29" y="33" width="10" height="5.5" rx="1" fill="#F2B705" />
      <rect x="30.5" y="38.6" width="2.2" height="1.6" fill="#F2B705" />
      <rect x="35.3" y="38.6" width="2.2" height="1.6" fill="#F2B705" />
    </svg>
  );
}

/** Logo completo: símbolo, nombre y descriptor. `tono` = color del fondo donde va. */
export function LogoNexor({
  tono = "claro",
  tamano = 36,
  descriptor = true,
}: {
  tono?: "claro" | "oscuro";
  tamano?: number;
  descriptor?: boolean;
}) {
  return (
    <span className="logo-nexor" data-tono={tono}>
      <SimboloNexor tamano={tamano} />
      <span className="logo-nexor-texto">
        <span className="logo-nexor-nombre">NEXOR</span>
        {descriptor && <span className="logo-nexor-descriptor">Centro de control de bodega</span>}
      </span>
    </span>
  );
}
