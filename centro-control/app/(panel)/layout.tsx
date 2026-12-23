import { redirect } from "next/navigation";
import { sesionActual } from "@/lib/sesion";
import { puede } from "@/lib/permisos";
import { unaFila } from "@/lib/db";
import { Lateral } from "@/components/marco/Lateral";
import { Asistente } from "@/components/asistente/Asistente";
import { RegistroBodega } from "@/components/registro/RegistroBodega";

export const dynamic = "force-dynamic";

function PantallaCentro({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <main className="pantalla-centro">
      <div className="tarjeta-centro">
        <span className="termometro" aria-hidden><span /><span /><span /></span>
        <h1>{titulo}</h1>
        {children}
      </div>
    </main>
  );
}

export default async function LayoutPanel({ children }: { children: React.ReactNode }) {
  const s = await sesionActual();
  if (s.estado === "SIN_SESION") redirect("/auth/login");

  if (s.estado === "DESACTIVADO") {
    return (
      <PantallaCentro titulo="Tu cuenta está desactivada">
        <p className="secundario">Un administrador debe reactivarla para que vuelvas a ingresar.</p>
        <a className="boton" data-variante="secundario" href="/auth/logout">Cerrar sesión</a>
      </PantallaCentro>
    );
  }

  if (s.estado === "SIN_EMPRESA") {
    return (
      <PantallaCentro titulo="Registra tu bodega">
        <p className="secundario">
          Hola, <strong>{s.nombre}</strong>. Ingresaste como <strong>{s.email}</strong> y tu cuenta aún no pertenece a ninguna
          bodega. Si eres el gerente o el primero de tu bodega, regístrala aquí. Si te invitaron, verifica tu correo y vuelve a
          intentarlo: entrarás directo a la bodega que te invitó.
        </p>
        {!s.correoVerificado && (
          <div className="aviso" data-tono="advertencia">
            Tu correo todavía no está verificado. Abre el mensaje de verificación que te envió el sistema de ingreso y vuelve
            a entrar: hace falta para registrar una bodega o aceptar una invitación.
          </div>
        )}
        <RegistroBodega habilitado={s.correoVerificado} />
        <div className="fila">
          <a className="boton" data-variante="secundario" href="/tablero">Ya me invitaron, volver a intentar</a>
          <a className="boton" data-variante="secundario" href="/auth/logout">Usar otro correo</a>
        </div>
      </PantallaCentro>
    );
  }

  const actor = s.actor;
  const conteo = await unaFila<{ criticas: number; caducados: number }>(
    `SELECT (SELECT count(*) FROM v_alertas WHERE empresa_id = $1 AND severidad = 'CRITICA')::int AS criticas,
            (SELECT count(*) FROM v_existencias WHERE empresa_id = $1 AND estado_lote = 'CADUCADO' AND NOT en_caducados)::int AS caducados`,
    [actor.empresa.id],
  );

  // Menú lateral: del día a día a la configuración
  const grupos = [
    {
      titulo: "Operación",
      enlaces: [
        { href: "/tablero", texto: "Tablero", icono: "tablero" },
        { href: "/movimientos", texto: "Movimientos", icono: "movimientos" },
        { href: "/camiones", texto: "Programar camiones", icono: "camion" },
        { href: "/inventario", texto: "Inventario", icono: "inventario" },
        { href: "/caducados", texto: "Caducados", icono: "caducados", contador: conteo?.caducados ?? 0 },
        { href: "/alertas", texto: "Alertas", icono: "alertas", contador: conteo?.criticas ?? 0 },
      ],
    },
    {
      titulo: "Bodega",
      enlaces: [
        { href: "/ubicaciones", texto: "Mapa de bodega", icono: "ubicaciones" },
        { href: "/simulacion", texto: "Simulación 3D", icono: "robot" },
      ],
    },
    {
      titulo: "Catálogo",
      enlaces: [
        { href: "/clientes", texto: "Clientes", icono: "empresas" },
        { href: "/productos", texto: "Productos", icono: "productos" },
      ],
    },
    ...(puede(actor.rol, "usuarios:gestionar")
      ? [{
          titulo: "Administración",
          enlaces: [
            { href: "/admin/equipo", texto: "Equipo e invitaciones", icono: "equipo" },
            { href: "/admin/equipos", texto: "Robots y claves", icono: "claves" },
            { href: "/admin/ajustes", texto: "Ajustes de vencimiento", icono: "ajustes" },
          ],
        }]
      : []),
    ...(actor.superadmin
      ? [{ titulo: "Plataforma", enlaces: [{ href: "/admin/bodegas", texto: "Bodegas", icono: "empresas" }] }]
      : []),
  ];

  return (
    <div className="app">
      <Lateral
        grupos={grupos}
        empresas={actor.empresas.map((e) => ({ id: e.id, nombre: e.nombre, color: e.color, rol: actor.superadmin ? "admin" : e.rol }))}
        empresaActiva={actor.empresa.id}
        usuario={{ nombre: actor.nombre, rol: actor.rol }}
      />
      <main className="contenido">{children}</main>
      {puede(actor.rol, "inventario:leer") && <Asistente empresaId={actor.empresa.id} />}
    </div>
  );
}
