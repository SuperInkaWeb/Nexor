-- Pruebas de reglas de negocio. Ejecutar sobre una base con migraciones + demo:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/pruebas/reglas_negocio.sql
-- Todo corre dentro de una transacción que se revierte al final.
BEGIN;

CREATE FUNCTION pg_temp.espera_error(p_sql text, p_codigo text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  RAISE EXCEPTION 'FALLO: se esperaba el error % y no ocurrió', p_codigo;
EXCEPTION WHEN raise_exception THEN
  IF SQLERRM NOT LIKE p_codigo || '|%' THEN
    RAISE EXCEPTION 'FALLO: se esperaba %, llegó: %', p_codigo, SQLERRM;
  END IF;
  RAISE NOTICE 'ok  %', p_codigo;
END;
$$;

CREATE FUNCTION pg_temp.emp(p_slug text) RETURNS int LANGUAGE sql AS $$ SELECT id FROM empresas WHERE slug = p_slug $$;
CREATE FUNCTION pg_temp.ubic(p_slug text, p_codigo text) RETURNS int LANGUAGE sql AS $$
  SELECT u.id FROM ubicaciones u JOIN empresas e ON e.id = u.empresa_id WHERE e.slug = p_slug AND u.codigo = p_codigo $$;
CREATE FUNCTION pg_temp.lote(p_slug text, p_sku text) RETURNS int LANGUAGE sql AS $$
  SELECT l.id FROM lotes l JOIN productos p ON p.id = l.producto_id JOIN empresas e ON e.id = p.empresa_id
  WHERE e.slug = p_slug AND p.sku = p_sku ORDER BY l.fecha_vencimiento DESC LIMIT 1 $$;

DO $$
DECLARE
  v_emp      int := pg_temp.emp('avicola-demo');
  v_lote_cg  int := pg_temp.lote('avicola-demo', 'CG-ALA');
  v_rack_cg  int := pg_temp.ubic('avicola-demo', 'CG-R04-N3-P05');
  v_buffer   int := pg_temp.ubic('avicola-demo', 'REC-B06');
  v_antes    int;
  v_movs     bigint;
BEGIN
  SELECT cantidad INTO v_antes FROM v_stock_producto WHERE empresa_id = v_emp AND sku = 'CG-ALA';
  SELECT count(*) INTO v_movs FROM movimientos;
  PERFORM registrar_movimiento(v_emp, 'ENTRADA', v_lote_cg, NULL, v_rack_cg, 10, 'EST-T1', NULL, NULL, 'USUARIO', NULL, NULL, NULL);
  ASSERT (SELECT cantidad FROM v_stock_producto WHERE empresa_id = v_emp AND sku = 'CG-ALA') = v_antes + 10, 'la entrada no sumó stock';
  ASSERT (SELECT count(*) FROM movimientos) = v_movs + 1, 'la entrada no quedó en el historial';
  RAISE NOTICE 'ok  entrada suma stock e historial';

  PERFORM registrar_movimiento(v_emp, 'TRASLADO', v_lote_cg, v_rack_cg, v_buffer, 10, 'EST-T1', NULL, NULL, 'ROBOT', NULL, NULL, 'AMR-01');
  ASSERT NOT EXISTS (SELECT 1 FROM existencias WHERE ubicacion_id = v_rack_cg), 'origen no quedó vacío';
  RAISE NOTICE 'ok  traslado mueve estiba y libera origen';
END;
$$;

-- Cadena de frío
SELECT pg_temp.espera_error($q$
  SELECT registrar_movimiento(pg_temp.emp('avicola-demo'), 'ENTRADA', pg_temp.lote('avicola-demo', 'CG-ALA'),
    NULL, pg_temp.ubic('avicola-demo', 'RF-R04-N3-P05'), 5, 'EST-T2', NULL, NULL, 'USUARIO', NULL, NULL, NULL)
$q$, 'ZONA_INCOMPATIBLE');

-- Validaciones de cantidad y capacidad
SELECT pg_temp.espera_error($q$
  SELECT registrar_movimiento(p.empresa_id, 'SALIDA', e.lote_id, NULL, NULL, 1, '', NULL, NULL, 'USUARIO', NULL, NULL, NULL)
  FROM existencias e JOIN lotes l ON l.id = e.lote_id JOIN productos p ON p.id = l.producto_id LIMIT 1
$q$, 'DATOS_INVALIDOS');

SELECT pg_temp.espera_error($q$
  SELECT registrar_movimiento(p.empresa_id, 'SALIDA', e.lote_id, e.ubicacion_id, NULL, e.cantidad + 1, e.estiba_codigo, NULL, NULL, 'USUARIO', NULL, NULL, NULL)
  FROM existencias e JOIN lotes l ON l.id = e.lote_id JOIN productos p ON p.id = l.producto_id LIMIT 1
$q$, 'STOCK_INSUFICIENTE');

SELECT pg_temp.espera_error($q$
  SELECT registrar_movimiento(ve.empresa_id, 'ENTRADA', ve.lote_id, NULL, ve.ubicacion_id, 5, 'OTRA-ESTIBA', NULL, NULL, 'USUARIO', NULL, NULL, NULL)
  FROM v_existencias ve JOIN ubicaciones u ON u.id = ve.ubicacion_id
  WHERE u.tipo = 'RACK' AND ve.estado_lote = 'VIGENTE' LIMIT 1
$q$, 'UBICACION_LLENA');

SELECT pg_temp.espera_error($q$
  SELECT registrar_movimiento(p.empresa_id, 'AJUSTE', e.lote_id, NULL, e.ubicacion_id, -1, e.estiba_codigo, '  ', NULL, 'USUARIO', NULL, NULL, NULL)
  FROM existencias e JOIN lotes l ON l.id = e.lote_id JOIN productos p ON p.id = l.producto_id LIMIT 1
$q$, 'DATOS_INVALIDOS');

-- Historial inmutable
SELECT pg_temp.espera_error($q$ UPDATE movimientos SET cantidad = 999 $q$, 'HISTORIAL_INMUTABLE');
SELECT pg_temp.espera_error($q$ DELETE FROM movimientos $q$, 'HISTORIAL_INMUTABLE');

-- Aislamiento entre empresas: un lote de la avícola no existe para Lácteos
SELECT pg_temp.espera_error($q$
  SELECT registrar_movimiento(pg_temp.emp('lacteos-andinos'), 'ENTRADA', pg_temp.lote('avicola-demo', 'CG-ALA'),
    NULL, pg_temp.ubic('lacteos-andinos', 'CG-R04-N3-P05'), 5, 'X', NULL, NULL, 'USUARIO', NULL, NULL, NULL)
$q$, 'LOTE_NO_EXISTE');
SELECT pg_temp.espera_error($q$
  SELECT registrar_movimiento(pg_temp.emp('avicola-demo'), 'ENTRADA', pg_temp.lote('avicola-demo', 'CG-ALA'),
    NULL, pg_temp.ubic('lacteos-andinos', 'CG-R04-N3-P05'), 5, 'X', NULL, NULL, 'USUARIO', NULL, NULL, NULL)
$q$, 'UBICACION_NO_EXISTE');

-- Vencimientos: FEFO, caducados y alerta de 3 meses
DO $$
DECLARE
  v_emp int := pg_temp.emp('avicola-demo');
BEGIN
  -- FEFO: un lote a ≤ 30 días va primero en la fila de despacho aunque haya entrado después
  ASSERT (SELECT estado_lote FROM v_existencias WHERE empresa_id = v_emp AND sku = 'RF-SAL' AND orden_despacho = 1) = 'FEFO',
    'el lote FEFO de RF-SAL no quedó primero';
  ASSERT EXISTS (SELECT 1 FROM v_alertas WHERE empresa_id = v_emp AND tipo = 'FEFO' AND severidad = 'ADVERTENCIA'), 'falta alerta FEFO';
  RAISE NOTICE 'ok  FEFO a 30 días encabeza el despacho';

  -- Caducado: ≤ 7 días no cuenta como disponible y genera alerta crítica
  ASSERT (SELECT cantidad_caducada FROM v_stock_producto WHERE empresa_id = v_emp AND sku = 'RF-PEC') > 0, 'RF-PEC sin caducados';
  ASSERT (SELECT estado FROM v_stock_producto WHERE empresa_id = v_emp AND sku = 'RF-PEC') = 'AGOTADO', 'caducados cuentan como disponibles';
  ASSERT EXISTS (SELECT 1 FROM v_alertas WHERE empresa_id = v_emp AND tipo = 'CADUCADO' AND severidad = 'CRITICA'), 'falta alerta CADUCADO';
  ASSERT NOT EXISTS (SELECT 1 FROM v_existencias WHERE estado_lote = 'CADUCADO' AND orden_despacho IS NOT NULL), 'un caducado tiene orden de despacho';
  RAISE NOTICE 'ok  caducados a 7 días fuera del stock disponible';

  -- Alerta informativa de 3 meses
  ASSERT EXISTS (SELECT 1 FROM v_alertas WHERE empresa_id = v_emp AND tipo = 'POR_VENCER' AND severidad = 'INFO' AND sku = 'CG-ALA'), 'falta alerta a 75 días';
  ASSERT NOT EXISTS (SELECT 1 FROM v_alertas WHERE empresa_id = v_emp AND tipo = 'POR_VENCER' AND sku = 'CG-POL-ENT'), 'un lote a 1 año no debe alertar';
  RAISE NOTICE 'ok  alerta de vencimiento a 3 meses';

  -- Traslado al puesto de caducados
  ASSERT trasladar_caducados(v_emp, 'SISTEMA', NULL, NULL, NULL) > 0, 'no trasladó caducados';
  ASSERT NOT EXISTS (SELECT 1 FROM v_existencias WHERE empresa_id = v_emp AND estado_lote = 'CADUCADO' AND NOT en_caducados), 'quedaron caducados fuera del puesto';
  ASSERT NOT EXISTS (SELECT 1 FROM v_alertas WHERE empresa_id = v_emp AND tipo = 'CADUCADO' AND severidad = 'CRITICA'), 'siguen alertas críticas de caducados';
  RAISE NOTICE 'ok  caducados trasladados al puesto de caducados';
END;
$$;

-- Un caducado no puede volver a almacenamiento ni a despacho
SELECT pg_temp.espera_error($q$
  SELECT registrar_movimiento(ve.empresa_id, 'TRASLADO', ve.lote_id, ve.ubicacion_id, pg_temp.ubic('avicola-demo', 'DSP-M1'),
    ve.cantidad, ve.estiba_codigo, NULL, NULL, 'USUARIO', NULL, NULL, NULL)
  FROM v_existencias ve WHERE ve.en_caducados LIMIT 1
$q$, 'LOTE_CADUCADO');

-- Vencimiento por producto: cada producto puede tener sus propios umbrales
DO $$
DECLARE
  v_emp int := pg_temp.emp('avicola-demo');
  v_ala int := (SELECT id FROM productos WHERE empresa_id = v_emp AND sku = 'CG-ALA');
BEGIN
  -- Con los umbrales de la empresa (90/30/7), el lote de CG-ALA a 75 días es VIGENTE con alerta informativa
  ASSERT (SELECT bool_and(estado_lote = 'VIGENTE') FROM v_existencias WHERE producto_id = v_ala AND dias_para_vencer = 75),
    'CG-ALA a 75 días debería estar vigente';

  -- Umbrales propios: FEFO a 80 días → el mismo lote pasa a FEFO
  UPDATE productos SET dias_alerta_vencimiento = 120, dias_fefo = 80 WHERE id = v_ala;
  ASSERT (SELECT bool_and(estado_lote = 'FEFO') FROM v_existencias WHERE producto_id = v_ala AND dias_para_vencer = 75),
    'con FEFO propio de 80 días, el lote a 75 días debe ser FEFO';
  ASSERT EXISTS (SELECT 1 FROM v_alertas WHERE empresa_id = v_emp AND sku = 'CG-ALA' AND tipo = 'FEFO'), 'falta alerta FEFO propia de CG-ALA';
  -- Otro producto de la empresa sigue con 30 días
  ASSERT umbral_producto((SELECT id FROM productos WHERE empresa_id = v_emp AND sku = 'RF-SAL'), 'dias_fefo', 30) = 30,
    'RF-SAL debería seguir con el FEFO de la empresa';

  -- Caducado propio de 76 días → el lote queda caducado y fuera del disponible
  UPDATE productos SET dias_caducado = 76 WHERE id = v_ala;
  ASSERT (SELECT bool_and(estado_lote = 'CADUCADO') FROM v_existencias WHERE producto_id = v_ala AND dias_para_vencer = 75),
    'con caducado propio de 76 días, el lote a 75 días debe estar caducado';

  -- Volver a vacío → usa de nuevo los de la empresa
  UPDATE productos SET dias_alerta_vencimiento = NULL, dias_fefo = NULL, dias_caducado = NULL WHERE id = v_ala;
  ASSERT umbral_producto(v_ala, 'dias_fefo', 30) = 30, 'al vaciarlo debe volver al FEFO de la empresa';
  RAISE NOTICE 'ok  vencimiento configurable por producto';
END;
$$;

-- Los umbrales propios deben respetar caducado < FEFO ≤ alerta
SELECT pg_temp.espera_error($q$
  UPDATE productos SET dias_caducado = 40 WHERE sku = 'CG-ALA' AND empresa_id = pg_temp.emp('avicola-demo')
$q$, 'UMBRALES_INVALIDOS');

-- Clientes: cada bodega tiene los suyos y un producto no puede ser de un cliente de otra bodega
DO $$
DECLARE
  v_avi int := pg_temp.emp('avicola-demo');
  v_lac int := pg_temp.emp('lacteos-andinos');
  v_cliente_lac int := (SELECT id FROM clientes WHERE empresa_id = v_lac ORDER BY id LIMIT 1);
BEGIN
  BEGIN
    UPDATE productos SET cliente_id = v_cliente_lac WHERE empresa_id = v_avi AND sku = 'CG-ALA';
    RAISE EXCEPTION 'FALLO: se asignó un cliente de otra bodega';
  EXCEPTION WHEN foreign_key_violation THEN
    RAISE NOTICE 'ok  un producto no puede ser de un cliente de otra bodega';
  END;
  ASSERT (SELECT count(*) FROM v_stock_producto WHERE empresa_id = v_avi AND cliente IS NOT NULL) > 0, 'v_stock_producto debe traer el cliente';
  ASSERT NOT EXISTS (SELECT 1 FROM v_existencias ve JOIN clientes c ON c.id = ve.cliente_id WHERE c.empresa_id <> ve.empresa_id),
    'ninguna existencia puede mostrar un cliente de otra bodega';
  RAISE NOTICE 'ok  clientes por bodega';
END;
$$;

ROLLBACK;
