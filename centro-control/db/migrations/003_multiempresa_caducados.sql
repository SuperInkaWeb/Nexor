-- =============================================================================
-- Migración 003: varias empresas, invitaciones por correo, FEFO y caducados
-- =============================================================================
-- * Cada empresa cliente tiene su propia bodega: zonas, ubicaciones, catálogo,
--   lotes, stock, historial, claves de equipos y parámetros.
-- * Las personas entran con Auth0 y pertenecen a una o varias empresas
--   (membresías), cada una con su rol. Se entra a una empresa por invitación
--   enviada a un correo; al iniciar sesión con ese correo verificado, la
--   invitación se acepta sola.
-- * Vencimientos por lote (días que faltan para vencer):
--     ≤ 90  alerta informativa
--     ≤ 30  FEFO: pasa al frente de la fila de despacho
--     ≤  7  CADUCADO: deja de estar disponible y debe ir al puesto de caducados
-- * Los datos que ya existían se asignan a la empresa «Avícola Demo S.A.S.».
-- =============================================================================

BEGIN;
SET LOCAL app.permitir_edicion_historial = 'on';

-- ---------------------------------------------------------------------------
-- Empresas, membresías e invitaciones
-- ---------------------------------------------------------------------------
CREATE TABLE empresas (
  id       int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slug     text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9-]*$'),
  nombre   text NOT NULL,
  nit      text,
  sector   text,
  color    text NOT NULL DEFAULT '#1668E3',
  activa   boolean NOT NULL DEFAULT true,
  creado   timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE usuarios ADD COLUMN es_superadmin boolean NOT NULL DEFAULT false;
ALTER TABLE usuarios ADD COLUMN empresa_activa_id int REFERENCES empresas(id) ON DELETE SET NULL;

CREATE TABLE membresias (
  usuario_id  int NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  empresa_id  int NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  rol         rol_usuario NOT NULL DEFAULT 'consulta',
  activo      boolean NOT NULL DEFAULT true,
  creado      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (usuario_id, empresa_id)
);
CREATE INDEX idx_membresias_empresa ON membresias (empresa_id);

CREATE TABLE invitaciones (
  id            int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  empresa_id    int NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  email         text NOT NULL CHECK (email = lower(email) AND email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  rol           rol_usuario NOT NULL DEFAULT 'operador',
  token         text NOT NULL UNIQUE,
  invitado_por  int REFERENCES usuarios(id) ON DELETE SET NULL,
  creado        timestamptz NOT NULL DEFAULT now(),
  expira        timestamptz NOT NULL DEFAULT now() + interval '14 days',
  aceptada      timestamptz,
  aceptada_por  int REFERENCES usuarios(id) ON DELETE SET NULL,
  revocada      timestamptz
);
CREATE UNIQUE INDEX uq_invitacion_pendiente ON invitaciones (empresa_id, email)
  WHERE aceptada IS NULL AND revocada IS NULL;
CREATE INDEX idx_invitaciones_email ON invitaciones (email);

-- ---------------------------------------------------------------------------
-- Cada dato de bodega pertenece a una empresa
-- ---------------------------------------------------------------------------
ALTER TABLE zonas         ADD COLUMN empresa_id int REFERENCES empresas(id) ON DELETE CASCADE;
ALTER TABLE ubicaciones   ADD COLUMN empresa_id int REFERENCES empresas(id) ON DELETE CASCADE;
ALTER TABLE categorias    ADD COLUMN empresa_id int REFERENCES empresas(id) ON DELETE CASCADE;
ALTER TABLE productos     ADD COLUMN empresa_id int REFERENCES empresas(id) ON DELETE CASCADE;
ALTER TABLE api_keys      ADD COLUMN empresa_id int REFERENCES empresas(id) ON DELETE CASCADE;
ALTER TABLE movimientos   ADD COLUMN empresa_id int REFERENCES empresas(id) ON DELETE CASCADE;
ALTER TABLE auditoria     ADD COLUMN empresa_id int REFERENCES empresas(id) ON DELETE CASCADE;
ALTER TABLE configuracion ADD COLUMN empresa_id int REFERENCES empresas(id) ON DELETE CASCADE;

-- Parámetros: filas con empresa_id NULL son los valores por defecto de la
-- plataforma; cada empresa puede sobrescribirlos.
ALTER TABLE configuracion DROP CONSTRAINT configuracion_pkey;
CREATE UNIQUE INDEX uq_configuracion ON configuracion (coalesce(empresa_id, 0), clave);
DELETE FROM configuracion WHERE clave = 'dias_advertencia_vencimiento';
UPDATE configuracion
   SET descripcion = 'Días antes del vencimiento en que un lote empieza a generar alerta informativa (3 meses)'
 WHERE clave = 'dias_alerta_vencimiento';
INSERT INTO configuracion (clave, valor, descripcion) VALUES
  ('dias_fefo',     '30', 'Días antes del vencimiento en que el lote se despacha primero (FEFO)'),
  ('dias_caducado', '7',  'Días antes del vencimiento en que el lote se marca caducado y va al puesto de caducados');

CREATE FUNCTION parametro(p_empresa int, p_clave text, p_defecto int)
RETURNS int LANGUAGE sql STABLE AS $$
  SELECT coalesce(
    (SELECT valor::int FROM configuracion WHERE empresa_id = p_empresa AND clave = p_clave),
    (SELECT valor::int FROM configuracion WHERE empresa_id IS NULL   AND clave = p_clave),
    p_defecto)
$$;

-- ---------------------------------------------------------------------------
-- Plantilla de bodega estándar para una empresa nueva
--   REC  recepción y estación de inventario (6 buffers de 2 estibas)
--   CG   congelados, RF refrigerados, SC secos: 4 racks × 3 niveles × 5 posiciones
--   CAD  puesto de caducados (8 posiciones de 2 estibas)
--   DSP  despacho (4 muelles de 4 estibas)
-- ---------------------------------------------------------------------------
CREATE FUNCTION crear_bodega_estandar(p_empresa int) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM zonas WHERE empresa_id = p_empresa) THEN
    RAISE EXCEPTION 'DATOS_INVALIDOS|La empresa ya tiene zonas creadas';
  END IF;

  INSERT INTO zonas (empresa_id, codigo, nombre, tipo, temp_min, temp_max, color, orden) VALUES
    (p_empresa, 'REC', 'Recepción y estación de inventario', 'PROCESO',     2,    8, '#6B7C8F', 1),
    (p_empresa, 'CG',  'Congelados',                         'CONGELADO', -25,  -18, '#3D6BF5', 2),
    (p_empresa, 'RF',  'Refrigerados',                       'REFRIGERADO', 0,    4, '#0FA9A3', 3),
    (p_empresa, 'SC',  'Secos',                              'SECO',       15,   25, '#D99A2B', 4),
    (p_empresa, 'CAD', 'Puesto de caducados',                'CADUCADOS',   0,    4, '#DC4B3E', 5),
    (p_empresa, 'DSP', 'Despacho',                           'DESPACHO',    2,    8, '#8A5CD6', 6);

  INSERT INTO ubicaciones (empresa_id, zona_id, codigo, tipo, rack, nivel, posicion, capacidad_estibas)
  SELECT p_empresa, z.id,
         format('%s-R%s-N%s-P%s', z.codigo, lpad(r::text, 2, '0'), n, lpad(p::text, 2, '0')),
         'RACK', r, n, p, 1
  FROM zonas z
  CROSS JOIN generate_series(1, 4) r
  CROSS JOIN generate_series(1, 3) n
  CROSS JOIN generate_series(1, 5) p
  WHERE z.empresa_id = p_empresa AND z.codigo IN ('CG', 'RF', 'SC');

  INSERT INTO ubicaciones (empresa_id, zona_id, codigo, tipo, posicion, capacidad_estibas)
  SELECT p_empresa, z.id, format('REC-B%s', lpad(p::text, 2, '0')), 'BUFFER', p, 2
  FROM zonas z CROSS JOIN generate_series(1, 6) p WHERE z.empresa_id = p_empresa AND z.codigo = 'REC';

  INSERT INTO ubicaciones (empresa_id, zona_id, codigo, tipo, posicion, capacidad_estibas)
  SELECT p_empresa, z.id, format('CAD-P%s', lpad(p::text, 2, '0')), 'PISO', p, 2
  FROM zonas z CROSS JOIN generate_series(1, 8) p WHERE z.empresa_id = p_empresa AND z.codigo = 'CAD';

  INSERT INTO ubicaciones (empresa_id, zona_id, codigo, tipo, posicion, capacidad_estibas)
  SELECT p_empresa, z.id, format('DSP-M%s', p), 'MUELLE', p, 4
  FROM zonas z CROSS JOIN generate_series(1, 4) p WHERE z.empresa_id = p_empresa AND z.codigo = 'DSP';
END;
$$;

-- ---------------------------------------------------------------------------
-- Datos existentes → empresa «Avícola Demo S.A.S.»
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_emp int;
  v_cad int;
BEGIN
  IF NOT (EXISTS (SELECT 1 FROM zonas) OR EXISTS (SELECT 1 FROM usuarios)) THEN
    RETURN; -- base nueva: no hay nada que migrar
  END IF;

  INSERT INTO empresas (slug, nombre, sector, color)
  VALUES ('avicola-demo', 'Avícola Demo S.A.S.', 'Avícola', '#1668E3')
  RETURNING id INTO v_emp;

  UPDATE zonas         SET empresa_id = v_emp;
  UPDATE ubicaciones   SET empresa_id = v_emp;
  UPDATE categorias    SET empresa_id = v_emp;
  UPDATE productos     SET empresa_id = v_emp;
  UPDATE api_keys      SET empresa_id = v_emp;
  UPDATE movimientos   SET empresa_id = v_emp;
  UPDATE auditoria     SET empresa_id = v_emp;

  -- Colores nuevos y puesto de caducados para la bodega existente
  UPDATE zonas SET color = CASE codigo
    WHEN 'REC' THEN '#6B7C8F' WHEN 'CG' THEN '#3D6BF5' WHEN 'RF' THEN '#0FA9A3'
    WHEN 'SC' THEN '#D99A2B' WHEN 'DSP' THEN '#8A5CD6' ELSE color END,
    orden = CASE codigo WHEN 'DSP' THEN 6 ELSE orden END
  WHERE empresa_id = v_emp;

  IF EXISTS (SELECT 1 FROM zonas WHERE empresa_id = v_emp) THEN
    INSERT INTO zonas (empresa_id, codigo, nombre, tipo, temp_min, temp_max, color, orden)
    VALUES (v_emp, 'CAD', 'Puesto de caducados', 'CADUCADOS', 0, 4, '#DC4B3E', 5)
    RETURNING id INTO v_cad;

    INSERT INTO ubicaciones (empresa_id, zona_id, codigo, tipo, posicion, capacidad_estibas)
    SELECT v_emp, v_cad, format('CAD-P%s', lpad(p::text, 2, '0')), 'PISO', p, 2
    FROM generate_series(1, 8) p;
  END IF;

  -- Cada usuario existente pasa a ser miembro con su rol; los admin quedan
  -- además como administradores de la plataforma.
  INSERT INTO membresias (usuario_id, empresa_id, rol, activo)
  SELECT id, v_emp, rol, activo FROM usuarios;
  UPDATE usuarios SET es_superadmin = true, empresa_activa_id = v_emp WHERE rol = 'admin';
  UPDATE usuarios SET empresa_activa_id = v_emp WHERE empresa_activa_id IS NULL;
END;
$$;

ALTER TABLE usuarios DROP COLUMN rol;

ALTER TABLE zonas       ALTER COLUMN empresa_id SET NOT NULL;
ALTER TABLE ubicaciones ALTER COLUMN empresa_id SET NOT NULL;
ALTER TABLE categorias  ALTER COLUMN empresa_id SET NOT NULL;
ALTER TABLE productos   ALTER COLUMN empresa_id SET NOT NULL;
ALTER TABLE api_keys    ALTER COLUMN empresa_id SET NOT NULL;
ALTER TABLE movimientos ALTER COLUMN empresa_id SET NOT NULL;

-- Los códigos ahora son únicos dentro de cada empresa
ALTER TABLE zonas       DROP CONSTRAINT zonas_codigo_key,       ADD CONSTRAINT uq_zonas_empresa_codigo UNIQUE (empresa_id, codigo),
                                                                ADD CONSTRAINT uq_zonas_empresa_id UNIQUE (empresa_id, id);
ALTER TABLE ubicaciones DROP CONSTRAINT ubicaciones_codigo_key, ADD CONSTRAINT uq_ubicaciones_empresa_codigo UNIQUE (empresa_id, codigo);
ALTER TABLE categorias  DROP CONSTRAINT categorias_nombre_key,  ADD CONSTRAINT uq_categorias_empresa_nombre UNIQUE (empresa_id, nombre),
                                                                ADD CONSTRAINT uq_categorias_empresa_id UNIQUE (empresa_id, id);
ALTER TABLE productos   DROP CONSTRAINT productos_sku_key,      ADD CONSTRAINT uq_productos_empresa_sku UNIQUE (empresa_id, sku);

-- Una ubicación solo puede estar en una zona de su misma empresa; igual para categorías
ALTER TABLE ubicaciones ADD CONSTRAINT fk_ubicacion_zona_empresa
  FOREIGN KEY (empresa_id, zona_id) REFERENCES zonas (empresa_id, id);
ALTER TABLE productos ADD CONSTRAINT fk_producto_categoria_empresa
  FOREIGN KEY (empresa_id, categoria_id) REFERENCES categorias (empresa_id, id);

CREATE INDEX idx_movimientos_empresa ON movimientos (empresa_id, creado DESC);
CREATE INDEX idx_productos_empresa   ON productos (empresa_id);
CREATE INDEX idx_ubicaciones_empresa ON ubicaciones (empresa_id);

-- =============================================================================
-- Reglas de negocio (se reemplazan las de 001)
-- =============================================================================
DROP VIEW v_alertas;
DROP VIEW v_ocupacion_zona;
DROP VIEW v_stock_producto;
DROP VIEW v_existencias;
DROP FUNCTION registrar_movimiento(tipo_movimiento, int, int, int, int, text, text, text, tipo_actor, int, int, text);
DROP FUNCTION _ajustar_existencia(int, int, text, int);
DROP FUNCTION zona_compatible(clase_temperatura, tipo_zona);

-- Proceso, despacho y caducados son zonas de paso: aceptan cualquier clase.
CREATE FUNCTION zona_compatible(p_clase clase_temperatura, p_zona tipo_zona)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT p_zona::text IN ('PROCESO', 'DESPACHO', 'CADUCADOS') OR p_zona::text = p_clase::text
$$;

-- Estado de un lote según los días que le faltan para vencer
CREATE FUNCTION estado_lote(p_empresa int, p_vencimiento date)
RETURNS text LANGUAGE sql STABLE AS $$
  SELECT CASE
    WHEN p_vencimiento - current_date <= parametro(p_empresa, 'dias_caducado', 7) THEN 'CADUCADO'
    WHEN p_vencimiento - current_date <= parametro(p_empresa, 'dias_fefo', 30)    THEN 'FEFO'
    ELSE 'VIGENTE'
  END
$$;

CREATE FUNCTION texto_vencimiento(p_vencimiento date)
RETURNS text LANGUAGE sql STABLE AS $$
  SELECT CASE
    WHEN p_vencimiento < current_date - 1 THEN format('venció hace %s días', current_date - p_vencimiento)
    WHEN p_vencimiento = current_date - 1 THEN 'venció ayer'
    WHEN p_vencimiento = current_date     THEN 'vence hoy'
    WHEN p_vencimiento = current_date + 1 THEN 'vence mañana'
    ELSE format('vence en %s días (%s)', p_vencimiento - current_date, to_char(p_vencimiento, 'DD/MM/YYYY'))
  END
$$;

CREATE FUNCTION _ajustar_existencia(
  p_empresa int, p_lote_id int, p_ubicacion_id int, p_estiba text, p_delta int
) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  v_actual     int;
  v_capacidad  int;
  v_estibas    int;
  v_activa     boolean;
BEGIN
  SELECT capacidad_estibas, activo INTO v_capacidad, v_activa
  FROM ubicaciones WHERE id = p_ubicacion_id AND empresa_id = p_empresa FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'UBICACION_NO_EXISTE|La ubicación % no existe', p_ubicacion_id;
  END IF;

  SELECT cantidad INTO v_actual
  FROM existencias
  WHERE lote_id = p_lote_id AND ubicacion_id = p_ubicacion_id AND estiba_codigo = p_estiba
  FOR UPDATE;
  v_actual := coalesce(v_actual, 0);

  IF v_actual + p_delta < 0 THEN
    RAISE EXCEPTION 'STOCK_INSUFICIENTE|Hay % unidades del lote en la ubicación y se pidieron %', v_actual, -p_delta;
  END IF;

  IF p_delta > 0 AND v_actual = 0 THEN
    IF NOT v_activa THEN
      RAISE EXCEPTION 'UBICACION_INACTIVA|La ubicación está fuera de servicio';
    END IF;
    SELECT count(DISTINCT estiba_codigo) INTO v_estibas
    FROM existencias WHERE ubicacion_id = p_ubicacion_id AND estiba_codigo <> p_estiba;
    IF v_estibas >= v_capacidad THEN
      RAISE EXCEPTION 'UBICACION_LLENA|La ubicación ya tiene % de % estibas', v_estibas, v_capacidad;
    END IF;
  END IF;

  IF v_actual + p_delta = 0 THEN
    DELETE FROM existencias
    WHERE lote_id = p_lote_id AND ubicacion_id = p_ubicacion_id AND estiba_codigo = p_estiba;
  ELSIF v_actual = 0 THEN
    INSERT INTO existencias (lote_id, ubicacion_id, estiba_codigo, cantidad)
    VALUES (p_lote_id, p_ubicacion_id, p_estiba, p_delta);
  ELSE
    UPDATE existencias SET cantidad = cantidad + p_delta, actualizado = now()
    WHERE lote_id = p_lote_id AND ubicacion_id = p_ubicacion_id AND estiba_codigo = p_estiba;
  END IF;
END;
$$;

-- Punto único de entrada para cambiar el inventario de una empresa.
-- Además de las reglas de 001, un lote CADUCADO solo puede moverse al puesto
-- de caducados (o a recepción para revisión); nunca a almacenamiento ni a despacho.
-- Una carga histórica controlada puede omitir esa regla con:
--   SET LOCAL app.carga_historica = 'on';
CREATE FUNCTION registrar_movimiento(
  p_empresa_id   int,
  p_tipo         tipo_movimiento,
  p_lote_id      int,
  p_origen_id    int,
  p_destino_id   int,
  p_cantidad     int,
  p_estiba       text,
  p_motivo       text,
  p_referencia   text,
  p_actor_tipo   tipo_actor,
  p_usuario_id   int,
  p_api_key_id   int,
  p_dispositivo  text
) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE
  v_clase        clase_temperatura;
  v_vencimiento  date;
  v_zona         tipo_zona;
  v_estiba       text := coalesce(trim(p_estiba), '');
  v_id           bigint;
BEGIN
  SELECT p.clase_temperatura, l.fecha_vencimiento INTO v_clase, v_vencimiento
  FROM lotes l JOIN productos p ON p.id = l.producto_id
  WHERE l.id = p_lote_id AND p.empresa_id = p_empresa_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'LOTE_NO_EXISTE|El lote % no existe', p_lote_id;
  END IF;

  IF p_cantidad IS NULL OR p_cantidad = 0 THEN
    RAISE EXCEPTION 'CANTIDAD_INVALIDA|La cantidad no puede ser cero';
  END IF;
  IF p_tipo <> 'AJUSTE' AND p_cantidad < 0 THEN
    RAISE EXCEPTION 'CANTIDAD_INVALIDA|La cantidad debe ser positiva para %', p_tipo;
  END IF;

  IF p_tipo IN ('ENTRADA', 'AJUSTE') AND (p_destino_id IS NULL OR p_origen_id IS NOT NULL) THEN
    RAISE EXCEPTION 'DATOS_INVALIDOS|% requiere solo ubicación de destino', p_tipo;
  ELSIF p_tipo = 'SALIDA' AND (p_origen_id IS NULL OR p_destino_id IS NOT NULL) THEN
    RAISE EXCEPTION 'DATOS_INVALIDOS|SALIDA requiere solo ubicación de origen';
  ELSIF p_tipo = 'TRASLADO' AND (p_origen_id IS NULL OR p_destino_id IS NULL) THEN
    RAISE EXCEPTION 'DATOS_INVALIDOS|TRASLADO requiere origen y destino';
  ELSIF p_tipo = 'TRASLADO' AND p_origen_id = p_destino_id THEN
    RAISE EXCEPTION 'DATOS_INVALIDOS|El origen y el destino son la misma ubicación';
  END IF;

  IF p_tipo = 'AJUSTE' AND coalesce(trim(p_motivo), '') = '' THEN
    RAISE EXCEPTION 'DATOS_INVALIDOS|Todo ajuste necesita un motivo';
  END IF;

  IF p_destino_id IS NOT NULL AND (p_tipo <> 'AJUSTE' OR p_cantidad > 0) THEN
    SELECT z.tipo INTO v_zona
    FROM ubicaciones u JOIN zonas z ON z.id = u.zona_id
    WHERE u.id = p_destino_id AND u.empresa_id = p_empresa_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'UBICACION_NO_EXISTE|La ubicación % no existe', p_destino_id;
    END IF;

    IF NOT zona_compatible(v_clase, v_zona) THEN
      RAISE EXCEPTION 'ZONA_INCOMPATIBLE|Un producto % no puede almacenarse en zona %', v_clase, v_zona;
    END IF;

    IF estado_lote(p_empresa_id, v_vencimiento) = 'CADUCADO'
       AND v_zona::text NOT IN ('CADUCADOS', 'PROCESO')
       AND coalesce(current_setting('app.carga_historica', true), '') <> 'on' THEN
      RAISE EXCEPTION 'LOTE_CADUCADO|El lote % y solo puede ir al puesto de caducados',
        texto_vencimiento(v_vencimiento);
    END IF;
  END IF;

  IF p_tipo = 'ENTRADA' THEN
    PERFORM _ajustar_existencia(p_empresa_id, p_lote_id, p_destino_id, v_estiba, p_cantidad);
  ELSIF p_tipo = 'SALIDA' THEN
    PERFORM _ajustar_existencia(p_empresa_id, p_lote_id, p_origen_id, v_estiba, -p_cantidad);
  ELSIF p_tipo = 'TRASLADO' THEN
    PERFORM _ajustar_existencia(p_empresa_id, p_lote_id, p_origen_id, v_estiba, -p_cantidad);
    PERFORM _ajustar_existencia(p_empresa_id, p_lote_id, p_destino_id, v_estiba, p_cantidad);
  ELSE
    PERFORM _ajustar_existencia(p_empresa_id, p_lote_id, p_destino_id, v_estiba, p_cantidad);
  END IF;

  INSERT INTO movimientos (
    empresa_id, tipo, lote_id, ubicacion_origen_id, ubicacion_destino_id, estiba_codigo, cantidad,
    motivo, referencia, actor_tipo, usuario_id, api_key_id, dispositivo
  ) VALUES (
    p_empresa_id, p_tipo, p_lote_id, p_origen_id, p_destino_id, v_estiba, p_cantidad,
    nullif(trim(p_motivo), ''), nullif(trim(p_referencia), ''),
    p_actor_tipo, p_usuario_id, p_api_key_id, nullif(trim(p_dispositivo), '')
  ) RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

-- =============================================================================
-- Vistas
-- =============================================================================

-- Existencias con estado del lote y orden de despacho:
--   1) lotes FEFO (≤ 30 días) primero, por fecha de vencimiento
--   2) el resto en FIFO (fecha de ingreso)
--   Los caducados no tienen orden: no se despachan.
CREATE VIEW v_existencias AS
WITH base AS (
  SELECT
    e.id,
    p.empresa_id,
    p.id                 AS producto_id,
    p.sku,
    p.nombre             AS producto,
    p.clase_temperatura,
    p.unidad,
    l.id                 AS lote_id,
    l.codigo             AS lote,
    l.fecha_vencimiento  AS vence,
    (l.fecha_vencimiento - current_date) AS dias_para_vencer,
    estado_lote(p.empresa_id, l.fecha_vencimiento) AS estado_lote,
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
  END AS orden_despacho
FROM base b;

-- Stock por producto. «cantidad» es lo disponible (sin caducados).
CREATE VIEW v_stock_producto AS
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
  END AS estado
FROM productos p
LEFT JOIN categorias c    ON c.id = p.categoria_id
LEFT JOIN v_existencias ve ON ve.producto_id = p.id
WHERE p.activo
GROUP BY p.id, c.nombre;

CREATE VIEW v_ocupacion_zona AS
SELECT
  z.id AS zona_id, z.empresa_id, z.codigo, z.nombre, z.tipo, z.color,
  z.temp_min::float8, z.temp_max::float8, z.orden,
  count(u.id)::int AS ubicaciones,
  count(u.id) FILTER (WHERE oc.ubicacion_id IS NOT NULL)::int AS ocupadas,
  coalesce(sum(oc.cantidad), 0)::int AS unidades,
  CASE WHEN count(u.id) = 0 THEN 0
       ELSE round(100.0 * count(u.id) FILTER (WHERE oc.ubicacion_id IS NOT NULL) / count(u.id), 1)::float8
  END AS porcentaje
FROM zonas z
LEFT JOIN ubicaciones u ON u.zona_id = z.id AND u.activo
LEFT JOIN (SELECT ubicacion_id, sum(cantidad) AS cantidad FROM existencias GROUP BY ubicacion_id) oc
       ON oc.ubicacion_id = u.id
GROUP BY z.id;

-- Alertas calculadas en vivo
CREATE VIEW v_alertas AS
-- Stock disponible agotado o bajo el mínimo
SELECT
  'stock:' || s.producto_id AS id, s.empresa_id,
  CASE WHEN s.estado = 'AGOTADO' THEN 'CRITICA' ELSE 'ADVERTENCIA' END AS severidad,
  CASE WHEN s.estado = 'AGOTADO' THEN 'AGOTADO' ELSE 'STOCK_BAJO' END   AS tipo,
  s.sku || ' · ' || s.producto AS titulo,
  format('Disponibles %s; el mínimo es %s', s.cantidad, s.stock_minimo) AS detalle,
  s.sku, s.producto_id, NULL::int AS lote_id, NULL::int AS ubicacion_id
FROM v_stock_producto s
WHERE s.estado IN ('AGOTADO', 'BAJO') AND s.stock_minimo > 0

UNION ALL
SELECT
  'sobrestock:' || s.producto_id, s.empresa_id, 'INFO', 'SOBRESTOCK',
  s.sku || ' · ' || s.producto,
  format('Hay %s; el máximo es %s', s.cantidad, s.stock_maximo),
  s.sku, s.producto_id, NULL, NULL
FROM v_stock_producto s
WHERE s.estado = 'SOBRESTOCK'

UNION ALL
-- Vencimientos por lote
SELECT
  'lote:' || ve.lote_id, ve.empresa_id,
  CASE
    WHEN ve.estado_lote = 'CADUCADO' AND bool_or(NOT ve.en_caducados) THEN 'CRITICA'
    WHEN ve.estado_lote = 'CADUCADO' THEN 'INFO'
    WHEN ve.estado_lote = 'FEFO'     THEN 'ADVERTENCIA'
    ELSE 'INFO'
  END,
  CASE ve.estado_lote WHEN 'CADUCADO' THEN 'CADUCADO' WHEN 'FEFO' THEN 'FEFO' ELSE 'POR_VENCER' END,
  ve.sku || ' · lote ' || ve.lote,
  CASE
    WHEN ve.estado_lote = 'CADUCADO' AND bool_or(NOT ve.en_caducados)
      THEN format('Caducado: %s. Trasladar %s unidades al puesto de caducados',
                  texto_vencimiento(ve.fecha_vencimiento::date),
                  sum(ve.cantidad) FILTER (WHERE NOT ve.en_caducados))
    WHEN ve.estado_lote = 'CADUCADO'
      THEN format('En puesto de caducados (%s unidades): pendiente de disposición final', sum(ve.cantidad))
    WHEN ve.estado_lote = 'FEFO'
      THEN format('Despacho prioritario (FEFO): %s; %s unidades',
                  texto_vencimiento(ve.fecha_vencimiento::date), sum(ve.cantidad))
    ELSE format('Por vencer: %s; %s unidades en bodega',
                texto_vencimiento(ve.fecha_vencimiento::date), sum(ve.cantidad))
  END,
  ve.sku, ve.producto_id, ve.lote_id, NULL
FROM v_existencias ve
WHERE ve.dias_para_vencer <= parametro(ve.empresa_id, 'dias_alerta_vencimiento', 90)
GROUP BY ve.empresa_id, ve.lote_id, ve.lote, ve.sku, ve.producto_id, ve.estado_lote, ve.fecha_vencimiento

UNION ALL
-- Ruptura de cadena de frío
SELECT
  'zona:' || ve.id, ve.empresa_id, 'CRITICA', 'ZONA_INCOMPATIBLE',
  ve.sku || ' en ' || ve.ubicacion,
  format('Producto %s guardado en zona %s', lower(ve.clase_temperatura::text), lower(ve.zona_tipo::text)),
  ve.sku, ve.producto_id, ve.lote_id, ve.ubicacion_id
FROM v_existencias ve
WHERE NOT zona_compatible(ve.clase_temperatura, ve.zona_tipo);

-- =============================================================================
-- Traslado de caducados al puesto de caducados
-- =============================================================================
-- Registra un TRASLADO por cada estiba caducada que siga fuera del puesto de
-- caducados, usando la primera posición libre. Devuelve cuántas estibas movió.
-- Lo usa el botón «Trasladar al puesto de caducados» cuando el traslado físico
-- ya se hizo (o lo confirma el AGV).
CREATE FUNCTION trasladar_caducados(
  p_empresa_id int, p_actor_tipo tipo_actor, p_usuario_id int, p_api_key_id int, p_dispositivo text
) RETURNS int LANGUAGE plpgsql AS $$
DECLARE
  r       record;
  v_dest  int;
  v_n     int := 0;
BEGIN
  FOR r IN
    SELECT lote_id, ubicacion_id, estiba_codigo, cantidad
    FROM v_existencias
    WHERE empresa_id = p_empresa_id AND estado_lote = 'CADUCADO' AND NOT en_caducados
    ORDER BY fecha_vencimiento, ubicacion
  LOOP
    SELECT u.id INTO v_dest
    FROM ubicaciones u JOIN zonas z ON z.id = u.zona_id
    WHERE u.empresa_id = p_empresa_id AND z.tipo::text = 'CADUCADOS' AND u.activo
      AND (SELECT count(DISTINCT x.estiba_codigo) FROM existencias x
           WHERE x.ubicacion_id = u.id AND x.estiba_codigo <> r.estiba_codigo) < u.capacidad_estibas
    ORDER BY u.codigo
    LIMIT 1;

    IF v_dest IS NULL THEN
      RAISE EXCEPTION 'CADUCADOS_LLENO|El puesto de caducados no tiene espacio libre';
    END IF;

    PERFORM registrar_movimiento(
      p_empresa_id, 'TRASLADO', r.lote_id, r.ubicacion_id, v_dest, r.cantidad, r.estiba_codigo,
      'Caducado: traslado al puesto de caducados', NULL,
      p_actor_tipo, p_usuario_id, p_api_key_id, p_dispositivo);
    v_n := v_n + 1;
  END LOOP;
  RETURN v_n;
END;
$$;

COMMIT;
