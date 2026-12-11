-- =============================================================================
-- Centro de Control de Bodega · Cadena de frío
-- Migración 001: esquema base de inventario
-- Motor: PostgreSQL 16+ (Neon)
-- =============================================================================
-- Convenciones
--   * Nombres en español, snake_case, tablas en plural.
--   * Las existencias SOLO cambian mediante la función registrar_movimiento(),
--     que escribe además el historial (tabla movimientos). Así el historial y el
--     stock nunca se desincronizan.
--   * Inventario ordenado FIFO (fecha de ingreso) y luego FEFO (vencimiento).
-- =============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- Tipos enumerados
-- ---------------------------------------------------------------------------
CREATE TYPE rol_usuario      AS ENUM ('admin', 'supervisor', 'operador', 'consulta');
CREATE TYPE tipo_zona        AS ENUM ('CONGELADO', 'REFRIGERADO', 'SECO', 'PROCESO', 'DESPACHO');
CREATE TYPE clase_temperatura AS ENUM ('CONGELADO', 'REFRIGERADO', 'SECO');
CREATE TYPE tipo_ubicacion   AS ENUM ('RACK', 'PISO', 'BUFFER', 'MUELLE');
CREATE TYPE unidad_medida    AS ENUM ('CANASTILLA', 'CAJA', 'UNIDAD', 'KG');
CREATE TYPE tipo_movimiento  AS ENUM ('ENTRADA', 'SALIDA', 'TRASLADO', 'AJUSTE');
CREATE TYPE tipo_actor       AS ENUM ('USUARIO', 'ROBOT', 'SISTEMA');

-- ---------------------------------------------------------------------------
-- Configuración general (parámetros editables sin desplegar código)
-- ---------------------------------------------------------------------------
CREATE TABLE configuracion (
  clave        text PRIMARY KEY,
  valor        text NOT NULL,
  descripcion  text NOT NULL,
  actualizado  timestamptz NOT NULL DEFAULT now()
);

INSERT INTO configuracion (clave, valor, descripcion) VALUES
  ('dias_alerta_vencimiento',     '90', 'Días antes del vencimiento en que un lote empieza a generar alerta (3 meses)'),
  ('dias_advertencia_vencimiento', '30', 'Días antes del vencimiento en que la alerta sube a advertencia');

-- ---------------------------------------------------------------------------
-- Usuarios (identidad en Auth0; el rol vive aquí)
-- ---------------------------------------------------------------------------
CREATE TABLE usuarios (
  id             int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  auth0_sub      text NOT NULL UNIQUE,
  email          text NOT NULL,
  nombre         text NOT NULL,
  rol            rol_usuario NOT NULL DEFAULT 'consulta',
  activo         boolean NOT NULL DEFAULT true,
  creado         timestamptz NOT NULL DEFAULT now(),
  ultimo_acceso  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_usuarios_email ON usuarios (lower(email));

-- ---------------------------------------------------------------------------
-- Claves de API para equipos (AMR, AGV, brazo clasificador, estación)
-- Se guarda solo el hash SHA-256; la clave completa se muestra una única vez.
-- ---------------------------------------------------------------------------
CREATE TABLE api_keys (
  id           int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nombre       text NOT NULL,
  dispositivo  text NOT NULL,                -- p. ej. AMR-01, AGV-CG-01, BRAZO-01
  prefijo      text NOT NULL,                -- primeros caracteres, para identificarla
  hash         text NOT NULL UNIQUE,
  activo       boolean NOT NULL DEFAULT true,
  creado_por   int REFERENCES usuarios(id),
  creado       timestamptz NOT NULL DEFAULT now(),
  ultimo_uso   timestamptz
);

-- ---------------------------------------------------------------------------
-- Estructura física de la bodega
-- ---------------------------------------------------------------------------
CREATE TABLE zonas (
  id         int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  codigo     text NOT NULL UNIQUE,           -- CG, RF, SC, REC, DSP
  nombre     text NOT NULL,
  tipo       tipo_zona NOT NULL,
  temp_min   numeric(5,1),                   -- °C
  temp_max   numeric(5,1),
  color      text NOT NULL DEFAULT '#5B6B7A',
  orden      int NOT NULL DEFAULT 0,
  CHECK (temp_min IS NULL OR temp_max IS NULL OR temp_min <= temp_max)
);

CREATE TABLE ubicaciones (
  id                 int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  zona_id            int NOT NULL REFERENCES zonas(id),
  codigo             text NOT NULL UNIQUE,   -- CG-R01-N2-P03
  tipo               tipo_ubicacion NOT NULL DEFAULT 'RACK',
  rack               int,                    -- número de estantería
  nivel              int CHECK (nivel BETWEEN 1 AND 3),  -- estantes de 220 cm, 3 niveles
  posicion           int,
  capacidad_estibas  int NOT NULL DEFAULT 1 CHECK (capacidad_estibas > 0),
  activo             boolean NOT NULL DEFAULT true
);
CREATE INDEX idx_ubicaciones_zona ON ubicaciones (zona_id);

-- ---------------------------------------------------------------------------
-- Catálogo
-- ---------------------------------------------------------------------------
CREATE TABLE categorias (
  id      int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nombre  text NOT NULL UNIQUE
);

CREATE TABLE productos (
  id                 int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  sku                text NOT NULL UNIQUE,
  nombre             text NOT NULL,
  categoria_id       int REFERENCES categorias(id),
  clase_temperatura  clase_temperatura NOT NULL,
  unidad             unidad_medida NOT NULL DEFAULT 'CANASTILLA',
  peso_unidad_kg     numeric(10,3) NOT NULL DEFAULT 0 CHECK (peso_unidad_kg >= 0),
  vida_util_dias     int CHECK (vida_util_dias > 0),
  stock_minimo       int NOT NULL DEFAULT 0 CHECK (stock_minimo >= 0),
  stock_maximo       int CHECK (stock_maximo IS NULL OR stock_maximo >= stock_minimo),
  activo             boolean NOT NULL DEFAULT true,
  creado             timestamptz NOT NULL DEFAULT now(),
  actualizado        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE lotes (
  id                 int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  producto_id        int NOT NULL REFERENCES productos(id),
  codigo             text NOT NULL,
  fecha_produccion   date NOT NULL,
  fecha_vencimiento  date NOT NULL,
  creado             timestamptz NOT NULL DEFAULT now(),
  UNIQUE (producto_id, codigo),
  CHECK (fecha_vencimiento >= fecha_produccion)
);
CREATE INDEX idx_lotes_vencimiento ON lotes (fecha_vencimiento);

-- ---------------------------------------------------------------------------
-- Existencias: cuánto hay de cada lote, en qué ubicación y en qué estiba
-- ---------------------------------------------------------------------------
CREATE TABLE existencias (
  id              int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  lote_id         int NOT NULL REFERENCES lotes(id),
  ubicacion_id    int NOT NULL REFERENCES ubicaciones(id),
  estiba_codigo   text NOT NULL DEFAULT '',  -- código de la estiba / LPN
  cantidad        int NOT NULL CHECK (cantidad > 0),
  fecha_ingreso   timestamptz NOT NULL DEFAULT now(),   -- base del orden FIFO
  actualizado     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (lote_id, ubicacion_id, estiba_codigo)
);
CREATE INDEX idx_existencias_ubicacion ON existencias (ubicacion_id);

-- ---------------------------------------------------------------------------
-- Historial de movimientos (libro mayor, solo inserción)
-- ---------------------------------------------------------------------------
CREATE TABLE movimientos (
  id                    bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tipo                  tipo_movimiento NOT NULL,
  lote_id               int NOT NULL REFERENCES lotes(id),
  ubicacion_origen_id   int REFERENCES ubicaciones(id),
  ubicacion_destino_id  int REFERENCES ubicaciones(id),
  estiba_codigo         text NOT NULL DEFAULT '',
  cantidad              int NOT NULL CHECK (cantidad <> 0),
  motivo                text,
  referencia            text,                -- orden de producción, despacho, etc.
  actor_tipo            tipo_actor NOT NULL,
  usuario_id            int REFERENCES usuarios(id),
  api_key_id            int REFERENCES api_keys(id),
  dispositivo           text,
  creado                timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_movimientos_creado ON movimientos (creado DESC);
CREATE INDEX idx_movimientos_lote   ON movimientos (lote_id);

-- El historial es inmutable. Solo una carga de datos controlada puede
-- desactivarlo, con: SET LOCAL app.permitir_edicion_historial = 'on';
CREATE FUNCTION _proteger_historial() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('app.permitir_edicion_historial', true) = 'on' THEN
    RETURN coalesce(NEW, OLD);
  END IF;
  RAISE EXCEPTION 'HISTORIAL_INMUTABLE|El historial de movimientos no se puede modificar ni borrar';
END;
$$;

CREATE TRIGGER trg_movimientos_inmutables
  BEFORE UPDATE OR DELETE ON movimientos
  FOR EACH ROW EXECUTE FUNCTION _proteger_historial();

-- ---------------------------------------------------------------------------
-- Auditoría de cambios administrativos (roles, catálogo, claves)
-- ---------------------------------------------------------------------------
CREATE TABLE auditoria (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  usuario_id  int REFERENCES usuarios(id),
  accion      text NOT NULL,                 -- p. ej. usuario.rol_cambiado
  entidad     text NOT NULL,
  entidad_id  text,
  datos       jsonb NOT NULL DEFAULT '{}',
  creado      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_auditoria_creado ON auditoria (creado DESC);

-- =============================================================================
-- Reglas de negocio
-- =============================================================================

-- ¿Puede un producto de cierta clase guardarse en una zona?
-- Zonas de proceso y despacho aceptan todo (tránsito); las de almacenamiento
-- solo aceptan su misma clase de temperatura.
CREATE FUNCTION zona_compatible(p_clase clase_temperatura, p_zona tipo_zona)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT p_zona IN ('PROCESO', 'DESPACHO') OR p_zona::text = p_clase::text
$$;

-- Suma (o resta) cantidad en una existencia, validando capacidad y stock.
CREATE FUNCTION _ajustar_existencia(
  p_lote_id int, p_ubicacion_id int, p_estiba text, p_delta int
) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  v_actual     int;
  v_capacidad  int;
  v_estibas    int;
  v_activa     boolean;
BEGIN
  SELECT capacidad_estibas, activo INTO v_capacidad, v_activa
  FROM ubicaciones WHERE id = p_ubicacion_id FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'UBICACION_NO_EXISTE|La ubicación % no existe', p_ubicacion_id;
  END IF;

  SELECT cantidad INTO v_actual
  FROM existencias
  WHERE lote_id = p_lote_id AND ubicacion_id = p_ubicacion_id AND estiba_codigo = p_estiba
  FOR UPDATE;

  v_actual := coalesce(v_actual, 0);

  IF v_actual + p_delta < 0 THEN
    RAISE EXCEPTION 'STOCK_INSUFICIENTE|Hay % unidades del lote en la ubicación y se pidieron %',
      v_actual, -p_delta;
  END IF;

  IF p_delta > 0 AND v_actual = 0 THEN
    IF NOT v_activa THEN
      RAISE EXCEPTION 'UBICACION_INACTIVA|La ubicación está fuera de servicio';
    END IF;
    -- Nueva estiba en la ubicación: revisar capacidad
    SELECT count(DISTINCT estiba_codigo) INTO v_estibas
    FROM existencias
    WHERE ubicacion_id = p_ubicacion_id AND estiba_codigo <> p_estiba;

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

-- Punto único de entrada para cambiar el inventario.
-- Devuelve el id del movimiento registrado.
--   ENTRADA  : destino obligatorio, cantidad > 0
--   SALIDA   : origen obligatorio,  cantidad > 0
--   TRASLADO : origen y destino,    cantidad > 0 (la estiba conserva su código)
--   AJUSTE   : destino = ubicación ajustada, cantidad con signo, motivo obligatorio
CREATE FUNCTION registrar_movimiento(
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
  v_clase   clase_temperatura;
  v_zona    tipo_zona;
  v_estiba  text := coalesce(trim(p_estiba), '');
  v_id      bigint;
BEGIN
  SELECT p.clase_temperatura INTO v_clase
  FROM lotes l JOIN productos p ON p.id = l.producto_id
  WHERE l.id = p_lote_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'LOTE_NO_EXISTE|El lote % no existe', p_lote_id;
  END IF;

  IF p_cantidad IS NULL OR p_cantidad = 0 THEN
    RAISE EXCEPTION 'CANTIDAD_INVALIDA|La cantidad no puede ser cero';
  END IF;

  IF p_tipo <> 'AJUSTE' AND p_cantidad < 0 THEN
    RAISE EXCEPTION 'CANTIDAD_INVALIDA|La cantidad debe ser positiva para %', p_tipo;
  END IF;

  -- Validación de campos según el tipo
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

  -- Cadena de frío: el destino debe aceptar la clase de temperatura del producto
  IF p_destino_id IS NOT NULL AND (p_tipo <> 'AJUSTE' OR p_cantidad > 0) THEN
    SELECT z.tipo INTO v_zona
    FROM ubicaciones u JOIN zonas z ON z.id = u.zona_id
    WHERE u.id = p_destino_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'UBICACION_NO_EXISTE|La ubicación % no existe', p_destino_id;
    END IF;

    IF NOT zona_compatible(v_clase, v_zona) THEN
      RAISE EXCEPTION 'ZONA_INCOMPATIBLE|Un producto % no puede almacenarse en zona %', v_clase, v_zona;
    END IF;
  END IF;

  -- Aplicar
  IF p_tipo = 'ENTRADA' THEN
    PERFORM _ajustar_existencia(p_lote_id, p_destino_id, v_estiba, p_cantidad);
  ELSIF p_tipo = 'SALIDA' THEN
    PERFORM _ajustar_existencia(p_lote_id, p_origen_id, v_estiba, -p_cantidad);
  ELSIF p_tipo = 'TRASLADO' THEN
    PERFORM _ajustar_existencia(p_lote_id, p_origen_id, v_estiba, -p_cantidad);
    PERFORM _ajustar_existencia(p_lote_id, p_destino_id, v_estiba, p_cantidad);
  ELSE -- AJUSTE
    PERFORM _ajustar_existencia(p_lote_id, p_destino_id, v_estiba, p_cantidad);
  END IF;

  INSERT INTO movimientos (
    tipo, lote_id, ubicacion_origen_id, ubicacion_destino_id, estiba_codigo, cantidad,
    motivo, referencia, actor_tipo, usuario_id, api_key_id, dispositivo
  ) VALUES (
    p_tipo, p_lote_id, p_origen_id, p_destino_id, v_estiba, p_cantidad,
    nullif(trim(p_motivo), ''), nullif(trim(p_referencia), ''),
    p_actor_tipo, p_usuario_id, p_api_key_id, nullif(trim(p_dispositivo), '')
  ) RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

-- =============================================================================
-- Vistas de lectura (las consume la API y el tablero)
-- =============================================================================

-- Detalle de existencias con orden FIFO → FEFO por producto
CREATE VIEW v_existencias AS
SELECT
  e.id,
  p.id                 AS producto_id,
  p.sku,
  p.nombre             AS producto,
  p.clase_temperatura,
  p.unidad,
  l.id                 AS lote_id,
  l.codigo             AS lote,
  l.fecha_vencimiento::text AS fecha_vencimiento,
  (l.fecha_vencimiento - current_date) AS dias_para_vencer,
  u.id                 AS ubicacion_id,
  u.codigo             AS ubicacion,
  u.rack, u.nivel, u.posicion,
  z.id                 AS zona_id,
  z.codigo             AS zona_codigo,
  z.nombre             AS zona,
  z.tipo               AS zona_tipo,
  e.estiba_codigo,
  e.cantidad,
  (e.cantidad * p.peso_unidad_kg)::float8 AS peso_kg,
  e.fecha_ingreso,
  row_number() OVER (
    PARTITION BY p.id ORDER BY e.fecha_ingreso, l.fecha_vencimiento, e.id
  )::int AS orden_despacho
FROM existencias e
JOIN lotes l       ON l.id = e.lote_id
JOIN productos p   ON p.id = l.producto_id
JOIN ubicaciones u ON u.id = e.ubicacion_id
JOIN zonas z       ON z.id = u.zona_id;

-- Stock consolidado por producto con su estado frente a mínimos/máximos
CREATE VIEW v_stock_producto AS
SELECT
  p.id                 AS producto_id,
  p.sku,
  p.nombre             AS producto,
  c.nombre             AS categoria,
  p.clase_temperatura,
  p.unidad,
  p.stock_minimo,
  p.stock_maximo,
  coalesce(sum(e.cantidad), 0)::int                         AS cantidad,
  coalesce(sum(e.cantidad * p.peso_unidad_kg), 0)::float8   AS peso_kg,
  count(DISTINCT nullif(e.estiba_codigo, ''))::int          AS estibas,
  count(DISTINCT e.ubicacion_id)::int                       AS ubicaciones,
  (min(l.fecha_vencimiento) FILTER (WHERE e.id IS NOT NULL))::text AS proximo_vencimiento,
  CASE
    WHEN coalesce(sum(e.cantidad), 0) = 0 THEN 'AGOTADO'
    WHEN coalesce(sum(e.cantidad), 0) < p.stock_minimo THEN 'BAJO'
    WHEN p.stock_maximo IS NOT NULL AND sum(e.cantidad) > p.stock_maximo THEN 'SOBRESTOCK'
    ELSE 'OK'
  END AS estado
FROM productos p
LEFT JOIN categorias c  ON c.id = p.categoria_id
LEFT JOIN lotes l       ON l.producto_id = p.id
LEFT JOIN existencias e ON e.lote_id = l.id
WHERE p.activo
GROUP BY p.id, c.nombre;

-- Ocupación por zona
CREATE VIEW v_ocupacion_zona AS
SELECT
  z.id AS zona_id, z.codigo, z.nombre, z.tipo, z.color, z.temp_min::float8, z.temp_max::float8, z.orden,
  count(u.id)::int AS ubicaciones,
  count(u.id) FILTER (WHERE oc.ubicacion_id IS NOT NULL)::int AS ocupadas,
  coalesce(sum(oc.cantidad), 0)::int AS unidades,
  CASE WHEN count(u.id) = 0 THEN 0
       ELSE round(100.0 * count(u.id) FILTER (WHERE oc.ubicacion_id IS NOT NULL) / count(u.id), 1)::float8
  END AS porcentaje
FROM zonas z
LEFT JOIN ubicaciones u ON u.zona_id = z.id AND u.activo
LEFT JOIN (
  SELECT ubicacion_id, sum(cantidad) AS cantidad FROM existencias GROUP BY ubicacion_id
) oc ON oc.ubicacion_id = u.id
GROUP BY z.id;

-- Alertas calculadas en vivo (siempre coherentes con el stock)
CREATE VIEW v_alertas AS
WITH params AS (
  SELECT
    coalesce((SELECT valor::int FROM configuracion WHERE clave = 'dias_alerta_vencimiento'), 90)      AS dias_alerta,
    coalesce((SELECT valor::int FROM configuracion WHERE clave = 'dias_advertencia_vencimiento'), 30) AS dias_advertencia
)
-- Stock agotado o bajo el mínimo
SELECT
  'stock:' || s.producto_id                         AS id,
  CASE WHEN s.estado = 'AGOTADO' THEN 'CRITICA' ELSE 'ADVERTENCIA' END AS severidad,
  CASE WHEN s.estado = 'AGOTADO' THEN 'AGOTADO' ELSE 'STOCK_BAJO' END   AS tipo,
  s.sku || ' · ' || s.producto                      AS titulo,
  format('Quedan %s; el mínimo es %s', s.cantidad, s.stock_minimo) AS detalle,
  s.sku, s.producto_id, NULL::int AS lote_id, NULL::int AS ubicacion_id
FROM v_stock_producto s
WHERE s.estado IN ('AGOTADO', 'BAJO') AND s.stock_minimo > 0

UNION ALL
-- Sobrestock
SELECT
  'sobrestock:' || s.producto_id, 'INFO', 'SOBRESTOCK',
  s.sku || ' · ' || s.producto,
  format('Hay %s; el máximo es %s', s.cantidad, s.stock_maximo),
  s.sku, s.producto_id, NULL, NULL
FROM v_stock_producto s
WHERE s.estado = 'SOBRESTOCK'

UNION ALL
-- Lotes con existencias que vencen en los próximos 3 meses o ya vencieron.
--   vencido                 → CRITICA
--   faltan ≤ 30 días        → ADVERTENCIA
--   faltan 31 a 90 días     → INFO (planificar su despacho)
SELECT
  'vence:' || l.id,
  CASE WHEN l.fecha_vencimiento < current_date THEN 'CRITICA'
       WHEN l.fecha_vencimiento <= current_date + params.dias_advertencia THEN 'ADVERTENCIA'
       ELSE 'INFO' END,
  CASE WHEN l.fecha_vencimiento < current_date THEN 'VENCIDO' ELSE 'POR_VENCER' END,
  p.sku || ' · lote ' || l.codigo,
  CASE WHEN l.fecha_vencimiento < current_date
       THEN format('Venció el %s; %s unidades en bodega', to_char(l.fecha_vencimiento, 'DD/MM/YYYY'), sum(e.cantidad))
       WHEN l.fecha_vencimiento = current_date
       THEN format('Vence hoy; %s unidades en bodega', sum(e.cantidad))
       WHEN l.fecha_vencimiento = current_date + 1
       THEN format('Vence mañana; %s unidades en bodega', sum(e.cantidad))
       ELSE format('Vence en %s días (%s); %s unidades en bodega',
                   l.fecha_vencimiento - current_date, to_char(l.fecha_vencimiento, 'DD/MM/YYYY'), sum(e.cantidad))
  END,
  p.sku, p.id, l.id, NULL
FROM lotes l
JOIN productos p   ON p.id = l.producto_id
JOIN existencias e ON e.lote_id = l.id
CROSS JOIN params
WHERE l.fecha_vencimiento <= current_date + params.dias_alerta
GROUP BY l.id, p.id, params.dias_advertencia

UNION ALL
-- Ruptura de cadena de frío: mercancía en una zona que no le corresponde
SELECT
  'zona:' || ve.id, 'CRITICA', 'ZONA_INCOMPATIBLE',
  ve.sku || ' en ' || ve.ubicacion,
  format('Producto %s guardado en zona %s', lower(ve.clase_temperatura::text), lower(ve.zona_tipo::text)),
  ve.sku, ve.producto_id, ve.lote_id, ve.ubicacion_id
FROM v_existencias ve
WHERE NOT zona_compatible(ve.clase_temperatura, ve.zona_tipo);

COMMIT;
