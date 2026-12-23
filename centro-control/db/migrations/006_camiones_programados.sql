-- 006 · Camiones de recepción programados, guardados en la base de datos.
-- Antes vivían solo en el navegador de quien los programaba (localStorage), así
-- que ni otras personas ni el asistente con IA podían verlos.
-- Cada bodega (empresa) tiene los suyos; el detalle completo del camión (aviso de
-- estibas, lecturas, avance) va en `datos` y las columnas sirven para consultar.

CREATE TABLE camiones (
  empresa_id      int         NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  id              text        NOT NULL CHECK (id ~ '^[A-Za-z0-9-]{3,40}$'),
  fecha           date        NOT NULL,
  hora            time        NOT NULL,
  placa           text        NOT NULL DEFAULT '' CHECK (length(placa) <= 20),
  proveedor       text        NOT NULL DEFAULT '' CHECK (length(proveedor) <= 120),
  fase            text        NOT NULL DEFAULT 'PROGRAMADO',
  estibas         int         NOT NULL DEFAULT 0 CHECK (estibas BETWEEN 0 AND 200),
  mezcla          jsonb       NOT NULL DEFAULT '{}'::jsonb,
  datos           jsonb       NOT NULL,
  actualizado     timestamptz NOT NULL DEFAULT now(),
  actualizado_por text,
  PRIMARY KEY (empresa_id, id)
);

CREATE INDEX camiones_por_fecha ON camiones (empresa_id, fecha, hora);
