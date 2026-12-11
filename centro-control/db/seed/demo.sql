-- =============================================================================
-- Datos de demostración · dos empresas clientes
--   1. Avícola Demo S.A.S.      bodega avícola completa con stock e historial
--   2. Lácteos Andinos S.A.S.   bodega estándar con pocos productos
-- Úsalo en desarrollo o para demos. NO lo cargues en producción.
-- Requiere las migraciones 001, 002 y 003 sobre una base vacía.
-- =============================================================================
BEGIN;
SET LOCAL app.permitir_edicion_historial = 'on';
SET LOCAL app.carga_historica = 'on';  -- el stock inicial representa ingresos pasados

INSERT INTO empresas (slug, nombre, nit, sector, color) VALUES
  ('avicola-demo',    'Avícola Demo S.A.S.',    '900.123.456-7', 'Avícola', '#1668E3'),
  ('lacteos-andinos', 'Lácteos Andinos S.A.S.', '901.765.432-1', 'Lácteos', '#0FA9A3');

DO $$ BEGIN PERFORM crear_bodega_estandar(id) FROM empresas; END $$;

-- Catálogo ---------------------------------------------------------------------
INSERT INTO categorias (empresa_id, nombre)
SELECT e.id, c.nombre
FROM empresas e
JOIN (VALUES
  ('avicola-demo', 'Pollo entero'), ('avicola-demo', 'Presas'), ('avicola-demo', 'Procesados'),
  ('avicola-demo', 'Insumos'), ('avicola-demo', 'Empaque'),
  ('lacteos-andinos', 'Leches'), ('lacteos-andinos', 'Quesos'), ('lacteos-andinos', 'Helados')
) AS c(empresa, nombre) ON c.empresa = e.slug;

INSERT INTO productos (empresa_id, sku, nombre, categoria_id, clase_temperatura, unidad, peso_unidad_kg, vida_util_dias, stock_minimo, stock_maximo)
SELECT e.id, v.sku, v.nombre, c.id, v.clase::clase_temperatura, v.unidad::unidad_medida, v.peso, v.vida, v.minimo, v.maximo
FROM (VALUES
  ('avicola-demo', 'CG-POL-ENT', 'Pollo entero congelado',     'Pollo entero', 'CONGELADO',   'CANASTILLA', 20.0, 365, 120, 600),
  ('avicola-demo', 'CG-ALA',     'Alas de pollo congeladas',   'Presas',       'CONGELADO',   'CANASTILLA', 18.0, 365,  80, 400),
  ('avicola-demo', 'CG-MUS',     'Muslos congelados',          'Presas',       'CONGELADO',   'CANASTILLA', 18.0, 365,  80, 400),
  ('avicola-demo', 'CG-NUG',     'Nuggets apanados',           'Procesados',   'CONGELADO',   'CAJA',        6.0, 270, 150, 700),
  ('avicola-demo', 'RF-POL-ENT', 'Pollo entero fresco',        'Pollo entero', 'REFRIGERADO', 'CANASTILLA', 20.0,  10, 100, 400),
  ('avicola-demo', 'RF-PEC',     'Pechuga fresca',             'Presas',       'REFRIGERADO', 'CANASTILLA', 15.0,   8, 100, 350),
  ('avicola-demo', 'RF-MOL',     'Carne molida de pollo',      'Procesados',   'REFRIGERADO', 'CAJA',        5.0,   6,  60, 250),
  ('avicola-demo', 'RF-SAL',     'Salchicha de pollo',         'Procesados',   'REFRIGERADO', 'CAJA',        4.0,  45,  80, 300),
  ('avicola-demo', 'SC-HAR',     'Harina para apanar',         'Insumos',      'SECO',        'UNIDAD',     25.0, 180,  40, 200),
  ('avicola-demo', 'SC-BOL',     'Bolsas de empaque al vacío', 'Empaque',      'SECO',        'CAJA',       10.0, 720,  30, 150),
  ('avicola-demo', 'SC-ETQ',     'Rollos de etiquetas',        'Empaque',      'SECO',        'CAJA',        3.0, 720,  20, 100),
  ('lacteos-andinos', 'RF-LEC-1L', 'Leche entera 1 L',         'Leches',       'REFRIGERADO', 'CANASTILLA', 12.0,  20,  80, 400),
  ('lacteos-andinos', 'RF-QSO-CAM','Queso campesino 500 g',    'Quesos',       'REFRIGERADO', 'CAJA',        6.0,  25,  40, 200),
  ('lacteos-andinos', 'CG-HEL-VAI','Helado de vainilla 1 L',   'Helados',      'CONGELADO',   'CAJA',        8.0, 365,  60, 300)
) AS v(empresa, sku, nombre, categoria, clase, unidad, peso, vida, minimo, maximo)
JOIN empresas e   ON e.slug = v.empresa
JOIN categorias c ON c.empresa_id = e.id AND c.nombre = v.categoria;

-- Lotes: producción escalonada en las últimas semanas
INSERT INTO lotes (producto_id, codigo, fecha_produccion, fecha_vencimiento)
SELECT p.id,
       format('L%s-%s', to_char(current_date - d, 'YYMMDD'), p.id),
       current_date - d,
       current_date - d + p.vida_util_dias
FROM productos p
CROSS JOIN (VALUES (2), (5), (9)) AS t(d);

-- Existencias iniciales vía la función oficial (genera el historial) --------
DO $$
DECLARE
  r       record;
  v_ubic  int;
  v_n     int := 0;
  v_mov   bigint;
BEGIN
  FOR r IN
    SELECT l.id AS lote_id, p.empresa_id, p.sku, p.clase_temperatura, l.fecha_produccion,
           CASE p.sku
             WHEN 'CG-POL-ENT' THEN 64  WHEN 'CG-ALA' THEN 40  WHEN 'CG-MUS' THEN 18
             WHEN 'CG-NUG'     THEN 110 WHEN 'RF-POL-ENT' THEN 45 WHEN 'RF-PEC' THEN 30
             WHEN 'RF-MOL'     THEN 0   WHEN 'RF-SAL' THEN 50  WHEN 'SC-HAR' THEN 28
             WHEN 'SC-BOL'     THEN 22  WHEN 'SC-ETQ' THEN 9
             WHEN 'RF-LEC-1L'  THEN 60  WHEN 'RF-QSO-CAM' THEN 25 ELSE 40
           END AS cantidad
    FROM lotes l JOIN productos p ON p.id = l.producto_id
    ORDER BY l.fecha_produccion, p.id
  LOOP
    CONTINUE WHEN r.cantidad = 0;
    v_n := v_n + 1;

    SELECT u.id INTO v_ubic
    FROM ubicaciones u JOIN zonas z ON z.id = u.zona_id
    WHERE u.empresa_id = r.empresa_id AND z.tipo::text = r.clase_temperatura::text
      AND NOT EXISTS (SELECT 1 FROM existencias e WHERE e.ubicacion_id = u.id)
    ORDER BY u.rack, u.nivel, u.posicion
    LIMIT 1;

    v_mov := registrar_movimiento(
      r.empresa_id, 'ENTRADA', r.lote_id, NULL, v_ubic, r.cantidad,
      format('EST-%s', lpad(v_n::text, 5, '0')), NULL, 'OP-' || to_char(r.fecha_produccion, 'YYMMDD'),
      'ROBOT', NULL, NULL,
      CASE r.clase_temperatura WHEN 'CONGELADO' THEN 'AGV-CG-01'
                               WHEN 'REFRIGERADO' THEN 'AGV-RF-01' ELSE 'AGV-SC-01' END
    );

    UPDATE existencias
       SET fecha_ingreso = (r.fecha_produccion + time '05:30' + (v_n * interval '7 minutes')) AT TIME ZONE 'America/Bogota'
     WHERE lote_id = r.lote_id AND ubicacion_id = v_ubic;
    UPDATE movimientos
       SET creado = (r.fecha_produccion + time '05:30' + (v_n * interval '7 minutes')) AT TIME ZONE 'America/Bogota'
     WHERE id = v_mov;
  END LOOP;
END;
$$;

-- Movimientos del día en la avícola: despacho a muelle y ajuste por conteo
DO $$
DECLARE
  v_emp int := (SELECT id FROM empresas WHERE slug = 'avicola-demo');
  v_ex  record;
  v_mov bigint;
BEGIN
  SELECT * INTO v_ex FROM v_existencias WHERE empresa_id = v_emp AND sku = 'CG-POL-ENT' ORDER BY orden_despacho LIMIT 1;
  v_mov := registrar_movimiento(v_emp, 'TRASLADO', v_ex.lote_id, v_ex.ubicacion_id,
    (SELECT id FROM ubicaciones WHERE empresa_id = v_emp AND codigo = 'DSP-M2'), 20, v_ex.estiba_codigo,
    NULL, 'DESP-1042', 'ROBOT', NULL, NULL, 'AMR-01');
  UPDATE movimientos SET creado = (current_date + time '06:40') AT TIME ZONE 'America/Bogota' WHERE id = v_mov;

  v_mov := registrar_movimiento(v_emp, 'SALIDA', v_ex.lote_id,
    (SELECT id FROM ubicaciones WHERE empresa_id = v_emp AND codigo = 'DSP-M2'), NULL, 20, v_ex.estiba_codigo,
    NULL, 'DESP-1042', 'SISTEMA', NULL, NULL, NULL);
  UPDATE movimientos SET creado = (current_date + time '07:05') AT TIME ZONE 'America/Bogota' WHERE id = v_mov;

  SELECT * INTO v_ex FROM v_existencias WHERE empresa_id = v_emp AND sku = 'RF-SAL' ORDER BY orden_despacho LIMIT 1;
  v_mov := registrar_movimiento(v_emp, 'AJUSTE', v_ex.lote_id, NULL, v_ex.ubicacion_id, -2, v_ex.estiba_codigo,
    'Conteo cíclico: 2 cajas con empaque roto', NULL, 'SISTEMA', NULL, NULL, NULL);
  UPDATE movimientos SET creado = (current_date + time '07:20') AT TIME ZONE 'America/Bogota' WHERE id = v_mov;
END;
$$;

-- Casos para ver cada regla de vencimiento en la avícola:
--   pechuga a 2 días (caducado), salchicha a 20 días (FEFO), alas a 75 días (alerta de 3 meses)
UPDATE lotes SET fecha_vencimiento = current_date + 2
WHERE producto_id = (SELECT p.id FROM productos p JOIN empresas e ON e.id = p.empresa_id WHERE e.slug = 'avicola-demo' AND p.sku = 'RF-PEC')
  AND fecha_produccion = current_date - 9;
UPDATE lotes SET fecha_vencimiento = current_date + 20
WHERE producto_id = (SELECT p.id FROM productos p JOIN empresas e ON e.id = p.empresa_id WHERE e.slug = 'avicola-demo' AND p.sku = 'RF-SAL')
  AND fecha_produccion = current_date - 9;
UPDATE lotes SET fecha_vencimiento = current_date + 75
WHERE producto_id = (SELECT p.id FROM productos p JOIN empresas e ON e.id = p.empresa_id WHERE e.slug = 'avicola-demo' AND p.sku = 'CG-ALA')
  AND fecha_produccion = current_date - 9;

-- Clientes (dueños de la mercancía) de las bodegas de demostración
INSERT INTO clientes (empresa_id, nombre, nit, contacto)
SELECT e.id, c.nombre, c.nit, c.contacto
FROM empresas e
JOIN (VALUES
  ('avicola-demo',    'Granja El Roble S.A.S.',     '900111222-1', 'Laura Gómez'),
  ('avicola-demo',    'Procesados La Sabana Ltda.', '900333444-2', 'Andrés Pardo'),
  ('lacteos-andinos', 'Lechería La Pradera',        '900555666-3', 'Marta Ruiz'),
  ('lacteos-andinos', 'Helados Nevado Azul',        '900777888-4', 'Julián Mora')
) AS c(slug, nombre, nit, contacto) ON c.slug = e.slug
ON CONFLICT DO NOTHING;

UPDATE productos p SET cliente_id = cl.id
FROM empresas e, clientes cl, (VALUES
  ('avicola-demo', 'CG-ALA', 'Granja El Roble S.A.S.'),
  ('avicola-demo', 'CG-MUS', 'Granja El Roble S.A.S.'),
  ('avicola-demo', 'CG-POL-ENT', 'Granja El Roble S.A.S.'),
  ('avicola-demo', 'RF-POL-ENT', 'Granja El Roble S.A.S.'),
  ('avicola-demo', 'RF-PEC', 'Granja El Roble S.A.S.'),
  ('avicola-demo', 'CG-NUG', 'Procesados La Sabana Ltda.'),
  ('avicola-demo', 'RF-MOL', 'Procesados La Sabana Ltda.'),
  ('avicola-demo', 'RF-SAL', 'Procesados La Sabana Ltda.'),
  ('lacteos-andinos', 'RF-LEC-1L', 'Lechería La Pradera'),
  ('lacteos-andinos', 'RF-QSO-CAM', 'Lechería La Pradera'),
  ('lacteos-andinos', 'CG-HEL-VAI', 'Helados Nevado Azul')
) AS a(slug, sku, cliente)
WHERE e.slug = a.slug AND p.empresa_id = e.id AND p.sku = a.sku
  AND cl.empresa_id = e.id AND cl.nombre = a.cliente AND p.cliente_id IS NULL;

COMMIT;
