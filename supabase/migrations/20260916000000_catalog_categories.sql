-- =====================================================
-- CYF Custom - Categorías del catálogo público
-- Migración: catalog_categories
-- =====================================================
-- Una categoría es una ranura de la taxonomía cerrada del catálogo
-- (regalos, santa, renos, arbol, nacimiento, angeles, estrellas, invierno,
-- familia, tipografia, animales, otros). Cada diseño pertenece a exactamente
-- una categoría; los matices se resuelven con `tags` (text[]), no con una
-- segunda categoría.
--
-- `catalog_items.category_id` es nullable y `ON DELETE SET NULL`: borrar una
-- categoría nunca borra designs, solo los deja sin clasificar.
--
-- El índice es parcial porque las consultas del catálogo filtran siempre por
-- `is_public = TRUE`: así el índice solo cubre las filas visibles.
-- =====================================================

CREATE TABLE IF NOT EXISTS catalog_categories (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug       TEXT NOT NULL UNIQUE,
  name       TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active  BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE catalog_items
  ADD COLUMN IF NOT EXISTS category_id UUID REFERENCES catalog_categories(id) ON DELETE SET NULL;

-- `tags` (text[]) recoge los matices de un design: la taxonomia es cerrada y
-- admite una sola categoria, asi que "renos con bufanda" es la categoria
-- `renos` mas el matiz `bufanda`. Es opcional: NULL significa "sin matices".
ALTER TABLE catalog_items
  ADD COLUMN IF NOT EXISTS tags TEXT[];

CREATE INDEX IF NOT EXISTS catalog_items_category_sort_idx
  ON catalog_items (category_id, sort_order) WHERE is_public = TRUE;

ALTER TABLE catalog_categories ENABLE ROW LEVEL SECURITY;

-- Los visitantes anónimos leen solo las categorías activas.
DROP POLICY IF EXISTS "public_select_catalog_categories" ON catalog_categories;
CREATE POLICY "public_select_catalog_categories" ON catalog_categories
  FOR SELECT USING (is_active = TRUE);

-- Las escrituras son solo de admin. La clave anon nunca publica ni edita una fila.
DROP POLICY IF EXISTS "admins_manage_catalog_categories" ON catalog_categories;
CREATE POLICY "admins_manage_catalog_categories" ON catalog_categories
  FOR ALL USING (get_user_role(auth.uid()) = 'admin')
  WITH CHECK (get_user_role(auth.uid()) = 'admin');
