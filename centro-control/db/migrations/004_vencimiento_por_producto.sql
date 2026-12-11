-- =============================================================================
-- 004 · Vencimiento configurable por producto
-- =============================================================================
-- Cada producto puede tener sus propios días de alerta, FEFO y caducado.
-- Si un valor queda vacío (NULL), el producto usa el de su empresa (Ajustes)
-- y, si la empresa tampoco lo tiene, el general: 90 / 30 / 7.
--
--   productos.dias_alerta_vencimiento  alerta informativa
--   productos.dias_fefo                 pasa a despacho prioritario (FEFO)
--   productos.dias_caducado             se marca caducado y va al puesto de caducados

ALTER TABLE productos
  ADD COLUMN dias_alerta_vencimiento int CHECK (dias_alerta_vencimiento BETWEEN 1 AND 730),
  ADD COLUMN dias_fefo               int CHECK (dias_fefo BETWEEN 1 AND 365),
  ADD COLUMN dias_caducado           int CHECK (dias_caducado BETWEEN 0 AND 180);

COMMENT ON COLUMN productos.dias_alerta_vencimiento IS 'Días de alerta propios del producto; NULL = usa el de la empresa';
COMMENT ON COLUMN productos.dias_fefo               IS 'Días FEFO propios del producto; NULL = usa el de la empresa';
COMMENT ON COLUMN productos.dias_caducado           IS 'Días de caducado propios del producto; NULL = usa el de la empresa';

-- Umbral efectivo de un producto: el suyo o, si no tiene, el de su empresa
CREATE FUNCTION umbral_producto(p_producto int, p_clave text, p_defecto int)
RETURNS int LANGUAGE sql STABLE AS $$
  SELECT coalesce(
    CASE p_clave
      WHEN 'dias_alerta_vencimiento' THEN p.dias_alerta_vencimiento
      WHEN 'dias_fefo'               THEN p.dias_fefo
      WHEN 'dias_caducado'           THEN p.dias_caducado
    END,
    parametro(p.empresa_id, p_clave, p_defecto))
  FROM productos p WHERE p.id = p_producto
$$;

-- Estado de un lote según los umbrales de SU producto
CREATE FUNCTION estado_lote_producto(p_producto int, p_vencimiento date)
RETURNS text LANGUAGE sql STABLE AS $$
  SELECT CASE
    WHEN p_vencimiento - current_date <= umbral_producto(p_producto, 'dias_caducado', 7) THEN 'CADUCADO'
    WHEN p_vencimiento - current_date <= umbral_producto(p_producto, 'dias_fefo', 30)    THEN 'FEFO'
    ELSE 'VIGENTE'
  END
$$;

-- Los umbrales efectivos deben cumplir: caducado < FEFO ≤ alerta
CREATE FUNCTION _validar_umbrales_producto() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_alerta int := coalesce(NEW.dias_alerta_vencimiento, parametro(NEW.empresa_id, 'dias_alerta_vencimiento', 90));
  v_fefo   int := coalesce(NEW.dias_fefo,               parametro(NEW.empresa_id, 'dias_fefo', 30));
  v_cad    int := coalesce(NEW.dias_caducado,           parametro(NEW.empresa_id, 'dias_caducado', 7));
BEGIN
  IF NOT (v_cad < v_fefo AND v_fefo <= v_alerta) THEN
    RAISE EXCEPTION 'UMBRALES_INVALIDOS|Para % debe cumplirse caducado < FEFO ≤ alerta (quedaría % < % ≤ %)',
      NEW.sku, v_cad, v_fefo, v_alerta;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_umbrales_producto
  BEFORE INSERT OR UPDATE OF dias_alerta_vencimiento, dias_fefo, dias_caducado ON productos
  FOR EACH ROW EXECUTE FUNCTION _validar_umbrales_producto();

-- =============================================================================
-- Vistas y registro de movimientos con el umbral del producto
-- =============================================================================
-- v_existencias agrega al final «dias_alerta» (umbral efectivo del producto).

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
  umbral_producto(b.producto_id, 'dias_alerta_vencimiento', 90) AS dias_alerta
FROM base b;

CREATE OR REPLACE VIEW v_alertas AS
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
WHERE ve.dias_para_vencer <= ve.dias_alerta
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

-- Registro de movimientos: un lote caducado (según su producto) solo va a caducados
CREATE OR REPLACE FUNCTION registrar_movimiento(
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
  v_producto     int;
BEGIN
  SELECT p.clase_temperatura, l.fecha_vencimiento, p.id INTO v_clase, v_vencimiento, v_producto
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

    IF estado_lote_producto(v_producto, v_vencimiento) = 'CADUCADO'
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
