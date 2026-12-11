"use client";

import { useState } from "react";
import { ErrorCliente } from "@/lib/cliente";
import { Icono } from "@/components/ui/Icono";

// Piezas compartidas por las pantallas de administración.

export const ROLES: Array<[string, string, string]> = [
  ["admin", "Administrador", "Todo en la bodega, incluidas invitaciones"],
  ["supervisor", "Supervisor", "Catálogo, ubicaciones y ajustes"],
  ["operador", "Operador", "Registra entradas, traslados y salidas"],
  ["consulta", "Consulta", "Solo lectura"],
];

export function mensajeDe(e: unknown) {
  return e instanceof ErrorCliente ? e.message : "No se pudo conectar con el servidor";
}

/** Texto del correo de invitación (se abre en el programa de correo de quien invita). */
export function enlaceCorreo(d: { email: string; empresa: string; rol: string; enlace: string; invita: string }) {
  const rol = ROLES.find((r) => r[0] === d.rol)?.[1] ?? d.rol;
  const asunto = `Invitación al Centro de Control · ${d.empresa}`;
  const cuerpo = [
    "Hola,",
    "",
    `${d.invita} te invitó a ${d.empresa} en el Centro de Control de bodega, con el rol de ${rol}.`,
    "",
    `1. Abre este enlace: ${d.enlace}`,
    `2. Ingresa o crea tu cuenta usando exactamente este correo: ${d.email}`,
    "3. Si te llega un correo de verificación, confírmalo y vuelve a entrar.",
    "",
    "La invitación vence en 14 días.",
  ].join("\n");
  return `mailto:${encodeURIComponent(d.email)}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(cuerpo)}`;
}

export function BotonCopiar({ texto, etiqueta = "Copiar enlace" }: { texto: string; etiqueta?: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <button
      type="button"
      className="boton"
      data-variante="secundario"
      onClick={async () => {
        try { await navigator.clipboard.writeText(texto); setCopiado(true); setTimeout(() => setCopiado(false), 1800); } catch { /* sin permiso de portapapeles */ }
      }}
    >
      <Icono nombre={copiado ? "check" : "copiar"} /> {copiado ? "Copiado" : etiqueta}
    </button>
  );
}

/** Resultado del envío automático de un correo. */
export type Envio = { enviado: true } | { enviado: false; motivo: string };
