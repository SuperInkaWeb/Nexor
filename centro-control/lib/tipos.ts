// Tipos de las filas que devuelven las vistas y tablas.

export type ClaseTemperatura = "CONGELADO" | "REFRIGERADO" | "SECO";
export type TipoZona = ClaseTemperatura | "PROCESO" | "DESPACHO" | "CADUCADOS";
export type EstadoStock = "OK" | "BAJO" | "AGOTADO" | "SOBRESTOCK";
export type EstadoLote = "VIGENTE" | "FEFO" | "CADUCADO";
export type Severidad = "CRITICA" | "ADVERTENCIA" | "INFO";
export type TipoMovimiento = "ENTRADA" | "SALIDA" | "TRASLADO" | "AJUSTE";

export type StockProducto = {
  producto_id: number;
  sku: string;
  producto: string;
  categoria: string | null;
  clase_temperatura: ClaseTemperatura;
  unidad: string;
  stock_minimo: number;
  stock_maximo: number | null;
  cantidad: number;
  cantidad_caducada: number;
  cantidad_fefo: number;
  peso_kg: number;
  estibas: number;
  ubicaciones: number;
  proximo_vencimiento: string | null;
  estado: EstadoStock;
  /** Cliente dueño del producto (null = de la bodega) */
  cliente_id: number | null;
  cliente: string | null;
};

export type Existencia = {
  id: number;
  producto_id: number;
  sku: string;
  producto: string;
  clase_temperatura: ClaseTemperatura;
  unidad: string;
  lote_id: number;
  lote: string;
  fecha_vencimiento: string;
  dias_para_vencer: number;
  estado_lote: EstadoLote;
  en_caducados: boolean;
  ubicacion_id: number;
  ubicacion: string;
  rack: number | null;
  nivel: number | null;
  posicion: number | null;
  zona_id: number;
  zona_codigo: string;
  zona: string;
  zona_tipo: TipoZona;
  estiba_codigo: string;
  cantidad: number;
  peso_kg: number;
  fecha_ingreso: string;
  /** null para lotes caducados: no se despachan */
  orden_despacho: number | null;
  cliente_id: number | null;
  cliente: string | null;
};

export type OcupacionZona = {
  zona_id: number;
  codigo: string;
  nombre: string;
  tipo: TipoZona;
  color: string;
  temp_min: number | null;
  temp_max: number | null;
  orden: number;
  ubicaciones: number;
  ocupadas: number;
  unidades: number;
  porcentaje: number;
};

export type Alerta = {
  id: string;
  severidad: Severidad;
  tipo: "AGOTADO" | "STOCK_BAJO" | "SOBRESTOCK" | "POR_VENCER" | "FEFO" | "CADUCADO" | "ZONA_INCOMPATIBLE";
  titulo: string;
  detalle: string;
  sku: string;
  producto_id: number | null;
  lote_id: number | null;
  ubicacion_id: number | null;
};

export type Movimiento = {
  id: string;
  tipo: TipoMovimiento;
  creado: string;
  sku: string;
  producto: string;
  lote: string;
  origen: string | null;
  destino: string | null;
  estiba_codigo: string;
  cantidad: number;
  motivo: string | null;
  referencia: string | null;
  actor_tipo: "USUARIO" | "ROBOT" | "SISTEMA";
  actor: string | null;
  dispositivo: string | null;
};

export type CeldaMapa = {
  ubicacion_id: number;
  codigo: string;
  tipo: string;
  rack: number | null;
  nivel: number | null;
  posicion: number | null;
  activo: boolean;
  capacidad_estibas: number;
  estibas: number;
  cantidad: number;
  contenido: string | null;
  vence_pronto: boolean;
  caducado: boolean;
};
