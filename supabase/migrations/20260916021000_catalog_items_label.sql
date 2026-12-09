-- =====================================================
-- CYF Custom - Etiqueta del catálogo
-- Migración: catalog_items.label
-- =====================================================
--
-- La etiqueta de un diseño es el nombre de la carpeta de R2 donde vive su
-- imagen: `catalog/<catálogo>/<etiqueta>/<archivo>`. El estudio sube las
-- imágenes a mano, ya ordenadas en esas carpetas, y la web lee las etiquetas
-- de ahí: nadie las escribe a mano en el código.
--
-- La columna guarda el nombre de la carpeta (p. ej. `santa-claus`). Es lo que
-- la web muestra como etiqueta del diseño y por lo que se puede filtrar.

ALTER TABLE catalog_items
  ADD COLUMN IF NOT EXISTS label TEXT;

COMMENT ON COLUMN catalog_items.label IS
  'Etiqueta del diseño: el nombre de su carpeta en R2 (catalog/<catálogo>/<etiqueta>/).';

CREATE INDEX IF NOT EXISTS idx_catalog_items_label
  ON catalog_items (label)
  WHERE label IS NOT NULL;
