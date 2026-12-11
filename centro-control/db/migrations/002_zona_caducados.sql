-- =============================================================================
-- Migración 002: nuevo tipo de zona para el puesto de caducados.
-- Va en un archivo propio porque PostgreSQL no permite usar un valor nuevo de
-- un ENUM dentro de la misma transacción en la que se agrega.
-- =============================================================================
ALTER TYPE tipo_zona ADD VALUE IF NOT EXISTS 'CADUCADOS';
