// Matriz de permisos por rol. Es la única fuente de verdad: la usan la API,
// las páginas y el menú lateral.

export const ROLES = ["admin", "supervisor", "operador", "consulta"] as const;
export type RolUsuario = (typeof ROLES)[number];
/** Los equipos (AMR, AGV, brazo) se autentican con API key y reciben este rol. */
export type Rol = RolUsuario | "equipo";

export type Permiso =
  | "inventario:leer"
  | "movimientos:registrar"
  | "movimientos:ajustar"
  | "catalogo:gestionar"
  | "ubicaciones:gestionar"
  | "usuarios:gestionar"
  | "apikeys:gestionar"
  | "configuracion:gestionar";

const MATRIZ: Record<Rol, readonly Permiso[]> = {
  admin: [
    "inventario:leer",
    "movimientos:registrar",
    "movimientos:ajustar",
    "catalogo:gestionar",
    "ubicaciones:gestionar",
    "usuarios:gestionar",
    "apikeys:gestionar",
    "configuracion:gestionar",
  ],
  supervisor: [
    "inventario:leer",
    "movimientos:registrar",
    "movimientos:ajustar",
    "catalogo:gestionar",
    "ubicaciones:gestionar",
  ],
  operador: ["inventario:leer", "movimientos:registrar"],
  consulta: ["inventario:leer"],
  equipo: ["inventario:leer", "movimientos:registrar"],
};

export function puede(rol: Rol, permiso: Permiso): boolean {
  return MATRIZ[rol]?.includes(permiso) ?? false;
}

export const NOMBRE_ROL: Record<Rol, string> = {
  admin: "Administrador",
  supervisor: "Supervisor de bodega",
  operador: "Operador",
  consulta: "Consulta",
  equipo: "Equipo automático",
};

export const DESCRIPCION_ROL: Record<RolUsuario, string> = {
  admin: "Todo en su empresa: equipo, invitaciones, claves de equipos y parámetros",
  supervisor: "Catálogo, ubicaciones, ajustes de inventario y movimientos",
  operador: "Consulta y registra entradas, salidas y traslados",
  consulta: "Solo lectura del inventario, alertas e historial",
};
