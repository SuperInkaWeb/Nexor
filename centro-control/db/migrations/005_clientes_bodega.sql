-- =============================================================================
-- 005 · Clientes de la bodega (dueños de la mercancía)
-- =============================================================================
-- Cada empresa del sistema es una BODEGA (un dueño, un espacio cerrado que se
-- registra solo). Dentro de cada bodega, los CLIENTES son las empresas dueñas
-- de los productos que se almacenan, por ejemplo una bodega de lácteos que
-- recibe productos de varias marcas. Dos bodegas nunca comparten clientes,
-- productos ni datos: todo lleva empresa_id y las llaves foráneas compuestas
-- impiden asignar un cliente de otra bodega.

CREATE TABLE clientes (
  id          serial PRIMARY KEY,
  empresa_id  int NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  nombre      text NOT NULL CHECK (length(trim(nombre)) BETWEEN 2 AND 120),
  nit         text,
  contacto    text,
  telefono    text,
  email       text,
  activo      boolean NOT NULL DEFAULT true,
  creado      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (empresa_id, id)
);
CREATE UNIQUE INDEX clientes_nombre_unico ON clientes (empresa_id, lower(nombre));
COMMENT ON TABLE clientes IS 'Empresas dueñas de la mercancía que guarda cada bodega';

ALTER TABLE productos ADD COLUMN cliente_id int;
ALTER TABLE productos
  ADD CONSTRAINT productos_cliente_misma_bodega
  FOREIGN KEY (empresa_id, cliente_id) REFERENCES clientes (empresa_id, id);
CREATE INDEX productos_cliente ON productos (cliente_id);
COMMENT ON COLUMN productos.cliente_id IS 'Cliente dueño del producto (de la misma bodega); NULL = de la bodega';

-- Las vistas agregan al final cliente_id y cliente

CREATE OR REPLACE VIEW v_existencias AS
WITH base AS (
  SELECT
    e.id,
    p.empresa_id,
    p.id                 AS producto_id,
    p.sku,
    p.nombre             AS producto,
    p.clase_temperatura,
    p.unidad,
    p.cliente_id,
    cl.nombre            AS cliente,
    l.id                 AS lote_id,
    l.codigo             AS lote,
    l.fecha_vencimiento  AS vence,
    (l.fecha_vencimiento - current_date) AS dias_para_vencer,
    estado_lote_producto(p.id, l.fecha_vencimiento) AS estado_lote,
    u.id                 AS ubicacion_id,
    u.codigo             AS ubicacion,
    u.rack, u.nivel, u.posicion,
    z.id                 AS zona_id,
    z.codigo             AS zona_codigo,
    z.nombre             AS zona,
    z.tipo               AS zona_tipo,
    (z.tipo::text = 'CADUCADOS') AS en_caducados,
    e.estiba_codigo,
    e.cantidad,
    (e.cantidad * p.peso_unidad_kg)::float8 AS peso_kg,
    e.fecha_ingreso
  FROM existencias e
  JOIN lotes l       ON l.id = e.lote_id
  JOIN productos p   ON p.id = l.producto_id
  LEFT JOIN clientes cl ON cl.id = p.cliente_id
  JOIN ubicaciones u ON u.id = e.ubicacion_id
  JOIN zonas z       ON z.id = u.zona_id
)
SELECT
  b.id, b.empresa_id, b.producto_id, b.sku, b.producto, b.clase_temperatura, b.unidad,
  b.lote_id, b.lote, b.vence::text AS fecha_vencimiento, b.dias_para_vencer, b.estado_lote,
  b.ubicacion_id, b.ubicacion, b.rack, b.nivel, b.posicion,
  b.zona_id, b.zona_codigo, b.zona, b.zona_tipo, b.en_caducados,
  b.estiba_codigo, b.cantidad, b.peso_kg, b.fecha_ingreso,
  CASE WHEN b.estado_lote = 'CADUCADO' THEN NULL ELSE
    (row_number() OVER (
      PARTITION BY b.producto_id, (b.estado_lote = 'CADUCADO')
      ORDER BY (b.estado_lote = 'FEFO') DESC,
               CASE WHEN b.estado_lote = 'FEFO' THEN b.vence END,
               b.fecha_ingreso, b.vence, b.id
    ))::int
  END AS orden_despacho,
  umbral_producto(b.producto_id, 'dias_alerta_vencimiento', 90) AS dias_alerta,
  b.cliente_id,
  b.cliente
FROM base b;

CREATE OR REPLACE VIEW v_stock_producto AS
SELECT
  p.id                 AS producto_id,
  p.empresa_id,
  p.sku,
  p.nombre             AS producto,
  c.nombre             AS categoria,
  p.clase_temperatura,
  p.unidad,
  p.stock_minimo,
  p.stock_maximo,
  coalesce(sum(ve.cantidad) FILTER (WHERE ve.estado_lote <> 'CADUCADO'), 0)::int  AS cantidad,
  coalesce(sum(ve.cantidad) FILTER (WHERE ve.estado_lote = 'CADUCADO'), 0)::int   AS cantidad_caducada,
  coalesce(sum(ve.cantidad) FILTER (WHERE ve.estado_lote = 'FEFO'), 0)::int       AS cantidad_fefo,
  coalesce(sum(ve.peso_kg)  FILTER (WHERE ve.estado_lote <> 'CADUCADO'), 0)::float8 AS peso_kg,
  count(DISTINCT nullif(ve.estiba_codigo, '')) FILTER (WHERE ve.estado_lote <> 'CADUCADO')::int AS estibas,
  count(DISTINCT ve.ubicacion_id) FILTER (WHERE ve.estado_lote <> 'CADUCADO')::int AS ubicaciones,
  min(ve.fecha_vencimiento) FILTER (WHERE ve.estado_lote <> 'CADUCADO')            AS proximo_vencimiento,
  CASE
    WHEN coalesce(sum(ve.cantidad) FILTER (WHERE ve.estado_lote <> 'CADUCADO'), 0) = 0 THEN 'AGOTADO'
    WHEN coalesce(sum(ve.cantidad) FILTER (WHERE ve.estado_lote <> 'CADUCADO'), 0) < p.stock_minimo THEN 'BAJO'
    WHEN p.stock_maximo IS NOT NULL
         AND sum(ve.cantidad) FILTER (WHERE ve.estado_lote <> 'CADUCADO') > p.stock_maximo THEN 'SOBRESTOCK'
    ELSE 'OK'
  END AS estado,
  p.cliente_id,
  cl.nombre            AS cliente
FROM productos p
LEFT JOIN categorias c    ON c.id = p.categoria_id
LEFT JOIN clientes cl     ON cl.id = p.cliente_id
LEFT JOIN v_existencias ve ON ve.producto_id = p.id
WHERE p.activo
GROUP BY p.id, c.nombre, cl.nombre;
