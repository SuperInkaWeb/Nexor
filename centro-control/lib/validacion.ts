import { z } from "zod";
import { ROLES } from "./permisos";

const texto = (max = 120) => z.string().trim().min(1, "Es obligatorio").max(max);
const textoOpcional = (max = 200) =>
  z.string().trim().max(max).optional().transform((v) => (v ? v : undefined));
const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Usa el formato AAAA-MM-DD");

export const CLASES = ["CONGELADO", "REFRIGERADO", "SECO"] as const;
export const UNIDADES = ["CANASTILLA", "CAJA", "UNIDAD", "KG"] as const;
export const TIPOS_MOVIMIENTO = ["ENTRADA", "SALIDA", "TRASLADO", "AJUSTE"] as const;
export const TIPOS_UBICACION = ["RACK", "PISO", "BUFFER", "MUELLE"] as const;
export const ESTADOS_STOCK = ["OK", "BAJO", "AGOTADO", "SOBRESTOCK"] as const;
export const SEVERIDADES = ["CRITICA", "ADVERTENCIA", "INFO"] as const;

export const paginacion = z.object({
  pagina: z.coerce.number().int().min(1).default(1),
  por_pagina: z.coerce.number().int().min(1).max(200).default(50),
});

// --- Movimientos -------------------------------------------------------------
// Se identifican productos, lotes y ubicaciones por su CÓDIGO, que es lo que
// leen los equipos (etiquetas, QR, RFID) y lo que entiende un operador.
export const movimientoNuevo = z
  .object({
    tipo: z.enum(TIPOS_MOVIMIENTO),
    sku: texto(40),
    lote: texto(60),
    cantidad: z.coerce.number().int().refine((n) => n !== 0, "No puede ser cero"),
    origen: textoOpcional(40),
    destino: textoOpcional(40),
    estiba: textoOpcional(60),
    motivo: textoOpcional(300),
    referencia: textoOpcional(80),
    dispositivo: textoOpcional(40),
    // Solo para ENTRADA de un lote nuevo (p. ej. desde la línea de empaque)
    fecha_produccion: fecha.optional(),
    fecha_vencimiento: fecha.optional(),
  })
  .superRefine((m, ctx) => {
    const falta = (campo: string, msg: string) => ctx.addIssue({ code: "custom", path: [campo], message: msg });
    if ((m.tipo === "ENTRADA" || m.tipo === "AJUSTE") && !m.destino) falta("destino", "Indica la ubicación");
    if (m.tipo === "SALIDA" && !m.origen) falta("origen", "Indica de dónde sale");
    if (m.tipo === "TRASLADO") {
      if (!m.origen) falta("origen", "Indica el origen");
      if (!m.destino) falta("destino", "Indica el destino");
    }
    if (m.tipo !== "AJUSTE" && m.cantidad < 0) falta("cantidad", "Debe ser positiva");
    if (m.tipo === "AJUSTE" && !m.motivo) falta("motivo", "Todo ajuste necesita un motivo");
  });
export type MovimientoNuevo = z.infer<typeof movimientoNuevo>;

export const filtrosMovimientos = paginacion.extend({
  tipo: z.enum(TIPOS_MOVIMIENTO).optional(),
  sku: z.string().trim().optional(),
  ubicacion: z.string().trim().optional(),
  dispositivo: z.string().trim().optional(),
  desde: fecha.optional(),
  hasta: fecha.optional(),
});

// --- Catálogo ----------------------------------------------------------------
// Vencimiento propio de un producto (opcional). Vacío = usa el de la empresa.
// La regla «caducado < FEFO ≤ alerta» se revisa en la base con los valores efectivos.
const umbralesProducto = {
  dias_alerta_vencimiento: z.coerce.number().int().min(1, "Mínimo 1 día").max(730, "Máximo 730 días").optional(),
  dias_fefo: z.coerce.number().int().min(1, "Mínimo 1 día").max(365, "Máximo 365 días").optional(),
  dias_caducado: z.coerce.number().int().min(0, "No puede ser negativo").max(180, "Máximo 180 días").optional(),
};

export const productoNuevo = z
  .object({
    sku: texto(40).transform((s) => s.toUpperCase()),
    nombre: texto(120),
    categoria_id: z.coerce.number().int().positive().optional(),
    clase_temperatura: z.enum(CLASES),
    unidad: z.enum(UNIDADES).default("CANASTILLA"),
    peso_unidad_kg: z.coerce.number().min(0).max(2000).default(0),
    vida_util_dias: z.coerce.number().int().positive().optional(),
    stock_minimo: z.coerce.number().int().min(0).default(0),
    stock_maximo: z.coerce.number().int().min(0).optional(),
    cliente_id: z.coerce.number().int().positive().optional(),
    ...umbralesProducto,
  })
  .refine((p) => p.stock_maximo === undefined || p.stock_maximo >= p.stock_minimo, {
    path: ["stock_maximo"],
    message: "Debe ser mayor o igual al mínimo",
  });

export const productoEdicion = z
  .object({
    nombre: texto(120),
    categoria_id: z.coerce.number().int().positive().nullable(),
    peso_unidad_kg: z.coerce.number().min(0).max(2000),
    vida_util_dias: z.coerce.number().int().positive().nullable(),
    stock_minimo: z.coerce.number().int().min(0),
    stock_maximo: z.coerce.number().int().min(0).nullable(),
    activo: z.boolean(),
    cliente_id: z.coerce.number().int().positive().nullable(),
    dias_alerta_vencimiento: umbralesProducto.dias_alerta_vencimiento.nullable(),
    dias_fefo: umbralesProducto.dias_fefo.nullable(),
    dias_caducado: umbralesProducto.dias_caducado.nullable(),
  })
  .partial()
  .refine((o) => Object.keys(o).length > 0, "No hay cambios");

export const filtrosStock = z.object({
  q: z.string().trim().optional(),
  cliente: z.coerce.number().int().positive().optional(),
  clase: z.enum(CLASES).optional(),
  estado: z.enum(ESTADOS_STOCK).optional(),
});

export const filtrosExistencias = z.object({
  sku: z.string().trim().optional(),
  cliente: z.coerce.number().int().positive().optional(),
  zona: z.string().trim().optional(),
  ubicacion: z.string().trim().optional(),
  lote: z.string().trim().optional(),
});

export const loteNuevo = z.object({
  sku: texto(40),
  codigo: texto(60),
  fecha_produccion: fecha,
  fecha_vencimiento: fecha.optional(),
});

// --- Ubicaciones -------------------------------------------------------------
export const ubicacionNueva = z.object({
  zona: texto(10),
  codigo: texto(40).transform((s) => s.toUpperCase()),
  tipo: z.enum(TIPOS_UBICACION).default("RACK"),
  rack: z.coerce.number().int().positive().optional(),
  nivel: z.coerce.number().int().min(1).max(3).optional(),
  posicion: z.coerce.number().int().positive().optional(),
  capacidad_estibas: z.coerce.number().int().positive().default(1),
});

export const ubicacionEdicion = z
  .object({
    capacidad_estibas: z.coerce.number().int().positive(),
    activo: z.boolean(),
  })
  .partial()
  .refine((o) => Object.keys(o).length > 0, "No hay cambios");

// --- Administración ----------------------------------------------------------
export const miembroEdicion = z
  .object({ rol: z.enum(ROLES), activo: z.boolean() })
  .partial()
  .refine((o) => Object.keys(o).length > 0, "No hay cambios");

const correo = z.string().trim().toLowerCase().email("Escribe un correo válido").max(200);

export const invitacionNueva = z.object({
  email: correo,
  rol: z.enum(ROLES).default("operador"),
});

export const empresaNueva = z.object({
  nombre: texto(120),
  nit: textoOpcional(30),
  sector: textoOpcional(60),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Color en formato #RRGGBB").optional(),
  bodega_estandar: z.boolean().default(true),
  email_admin: correo.optional(),
});

/** Registro de la empresa propia de quien entra por primera vez (como en PyxisBot). */
export const registroBodega = z.object({
  nombre: z.string().trim().min(2, "Escribe el nombre de la empresa").max(120),
  nit: textoOpcional(30),
  sector: textoOpcional(60),
});

export const empresaEdicion = z
  .object({
    nombre: texto(120),
    nit: z.string().trim().max(30).nullable(),
    sector: z.string().trim().max(60).nullable(),
    activa: z.boolean(),
  })
  .partial()
  .refine((o) => Object.keys(o).length > 0, "No hay cambios");

export const cambioEmpresa = z.object({ empresa_id: z.coerce.number().int().positive() });

export const configuracionEdicion = z
  .object({
    dias_alerta_vencimiento: z.coerce.number().int().min(1).max(730),
    dias_fefo: z.coerce.number().int().min(1).max(365),
    dias_caducado: z.coerce.number().int().min(0).max(180),
  })
  .refine((c) => c.dias_caducado < c.dias_fefo && c.dias_fefo <= c.dias_alerta_vencimiento, {
    message: "Debe cumplirse: caducado < FEFO ≤ alerta",
    path: ["dias_fefo"],
  });

export const apiKeyNueva = z.object({
  nombre: texto(80),
  dispositivo: texto(40).transform((s) => s.toUpperCase()),
});

export const sugerenciaDespacho = z.object({
  sku: texto(40),
  cantidad: z.coerce.number().int().positive(),
});

// --- Clientes de la bodega (dueños de la mercancía) ----------------------------
export const clienteNuevo = z.object({
  nombre: z.string().trim().min(2, "Escribe el nombre del cliente").max(120),
  nit: textoOpcional(30),
  contacto: textoOpcional(120),
  telefono: textoOpcional(40),
  email: z.string().trim().email("Correo no válido").max(160).optional().or(z.literal("").transform(() => undefined)),
});

export const clienteEdicion = z
  .object({
    nombre: z.string().trim().min(2).max(120),
    nit: z.string().trim().max(30).nullable(),
    contacto: z.string().trim().max(120).nullable(),
    telefono: z.string().trim().max(40).nullable(),
    email: z.string().trim().email("Correo no válido").max(160).nullable(),
    activo: z.boolean(),
  })
  .partial()
  .refine((o) => Object.keys(o).length > 0, "No hay cambios");

// Camiones de recepción programados (simulador y asistente)
const FASES_CAMION = ["PROGRAMADO", "EN_PATIO", "LLEGANDO", "ATRACADO", "DESCARGANDO", "DESCARGADO", "LIBERADO", "COMPLETO", "RECHAZADO", "INTERRUMPIDO"] as const;
const camionProgramado = z
  .object({
    id: z.string().regex(/^[A-Za-z0-9-]{3,40}$/, "Código de camión no válido"),
    fecha,
    hora: z.string().regex(/^\d{2}:\d{2}$/, "Usa el formato HH:MM"),
    placa: z.string().trim().max(20).default(""),
    proveedor: z.string().trim().max(120).default(""),
    fase: z.enum(FASES_CAMION).default("PROGRAMADO"),
    mezcla: z.object({ CG: z.number().int().min(0).max(99), RF: z.number().int().min(0).max(99), SC: z.number().int().min(0).max(99) }),
    productos: z
      .array(
        z.object({
          sku: z.string().trim().min(1, "Elige el producto").max(40),
          producto: z.string().trim().max(160).default(""),
          estibas: z.number().int("Estibas enteras").min(1, "Al menos 1 estiba").max(99),
          unidades: z.number().int().min(1).max(10000).optional(),
          lote: z.string().trim().max(40).optional(),
          vence: fecha.optional(),
        }),
      )
      .max(60, "Máximo 60 productos por camión")
      .optional(),
  })
  .passthrough()
  .refine((c) => !c.productos?.length || c.productos.reduce((s, l) => s + l.estibas, 0) === c.mezcla.CG + c.mezcla.RF + c.mezcla.SC, {
    message: "Las estibas por zona no coinciden con los productos",
    path: ["mezcla"],
  });

export const camionesGuardar = z.object({
  camiones: z.array(camionProgramado).max(200),
});
