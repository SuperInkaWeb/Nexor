"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { Icono } from "@/components/ui/Icono";
import { api } from "@/lib/cliente";

type Enlace = { href: string; texto: string; icono: string; contador?: number; tono?: string };
type Grupo = { titulo: string; enlaces: Enlace[] };
type Empresa = { id: number; nombre: string; color: string; rol: string };

const NOMBRE_ROL: Record<string, string> = {
  admin: "Administrador", supervisor: "Supervisor", operador: "Operador", consulta: "Consulta",
};

function inicial(nombre: string) {
  return nombre.replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ ]/g, "").split(" ").filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase();
}

export function Lateral({
  grupos, empresas, empresaActiva, usuario,
}: {
  grupos: Grupo[];
  empresas: Empresa[];
  empresaActiva: number;
  usuario: { nombre: string; rol: string };
}) {
  const ruta = usePathname();
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [cambiando, setCambiando] = useState(false);
  const activa = empresas.find((e) => e.id === empresaActiva) ?? empresas[0];

  async function cambiar(id: number, detalles: HTMLDetailsElement | null) {
    if (detalles) detalles.open = false;
    if (id === empresaActiva) return;
    setCambiando(true);
    try {
      await api("POST", "/api/v1/sesion/empresa", { empresa_id: id });
      router.push("/tablero");
      router.refresh();
    } finally {
      setCambiando(false);
    }
  }

  return (
    <aside className="lateral" data-abierto={abierto}>
      <Link href="/tablero" className="marca">
        <span className="termometro" aria-hidden><span /><span /><span /></span>
        <span>
          <span className="marca-nombre">Centro de Control</span>
          <span className="marca-sub">Bodegas de cadena de frío</span>
        </span>
      </Link>
      <button className="boton-menu" onClick={() => setAbierto(!abierto)} aria-expanded={abierto} aria-label="Abrir menú">
        <Icono nombre="menu" />
      </button>

      <details className="selector-empresa" aria-disabled={empresas.length < 2}>
        <summary onClick={(e) => empresas.length < 2 && e.preventDefault()} aria-label="Cambiar de bodega">
          <span className="empresa-inicial" style={{ ["--color-empresa" as string]: activa.color }}>{inicial(activa.nombre)}</span>
          <span>
            <span className="empresa-nombre">{cambiando ? "Cambiando…" : activa.nombre}</span>
            <br />
            <span className="empresa-rol">{NOMBRE_ROL[usuario.rol] ?? usuario.rol}{empresas.length > 1 ? ` · ${empresas.length} bodegas` : ""}</span>
          </span>
        </summary>
        {empresas.length > 1 && (
          <div className="selector-lista" role="menu">
            {empresas.map((e) => (
              <button
                key={e.id}
                role="menuitem"
                aria-current={e.id === empresaActiva}
                onClick={(ev) => cambiar(e.id, (ev.currentTarget.closest("details") as HTMLDetailsElement) ?? null)}
              >
                <span className="empresa-inicial" style={{ ["--color-empresa" as string]: e.color, width: 26, height: 26 }}>{inicial(e.nombre)}</span>
                <span>{e.nombre}<br /><span className="secundario" style={{ fontSize: 12 }}>{NOMBRE_ROL[e.rol] ?? e.rol}</span></span>
              </button>
            ))}
          </div>
        )}
      </details>

      <nav className="menu" aria-label="Secciones">
        {grupos.map((g) => (
          <div key={g.titulo} style={{ display: "contents" }}>
            <div className="menu-grupo">{g.titulo}</div>
            {g.enlaces.map((e) => (
              <Link key={e.href} href={e.href} aria-current={ruta.startsWith(e.href) ? "page" : undefined} onClick={() => setAbierto(false)}>
                <Icono nombre={e.icono} />
                <span className="menu-texto">{e.texto}</span>
                {!!e.contador && <span className="menu-contador" data-tono={e.tono}>{e.contador}</span>}
              </Link>
            ))}
          </div>
        ))}
      </nav>

      <div className="lateral-pie">
        <strong>{usuario.nombre}</strong>
        <span>{NOMBRE_ROL[usuario.rol] ?? usuario.rol}</span>
        <br />
        <a href="/auth/logout"><Icono nombre="salir" tamano={14} /> Cerrar sesión</a>
      </div>
    </aside>
  );
}
