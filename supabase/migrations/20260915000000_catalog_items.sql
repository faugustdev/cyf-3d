-- =====================================================
-- CYF Custom - Public catalog items
-- Migration: catalog_items
-- =====================================================
-- A catalog entry is a lightweight selling index over a design. It links to:
--   folder_id  → design_folders  (the public-collection gate already used by
--                 the Juntos a Seúl campaign page)
--   product_id → products        (the existing cart / checkout flow)
--   design_id  → saved_designs   (the existing applyDesign path, used by the
--                 3D configurator to load a design onto a model)
--
-- The row carries its own sale metadata (price, sizes, sort order) that does
-- not belong on saved_designs, whose concern is a layered 3D design.
--
-- artwork_url is NULLABLE on purpose: most designs only have a sales mockup,
-- not the flat printable PNG. A NULL artwork means "no 3D personalisation
-- available" and the UI hides that CTA rather than showing it broken.
-- =====================================================

CREATE TABLE IF NOT EXISTS catalog_items (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  folder_id    UUID REFERENCES design_folders(id) ON DELETE SET NULL,
  slug         TEXT NOT NULL UNIQUE,
  title        TEXT NOT NULL,
  artwork_url  TEXT,
  mockup_url   TEXT NOT NULL,
  product_id   UUID REFERENCES products(id) ON DELETE SET NULL,
  design_id    UUID REFERENCES saved_designs(id) ON DELETE SET NULL,
  price_cents  INTEGER,
  sizes        TEXT[],
  sort_order   INTEGER NOT NULL DEFAULT 0,
  is_public    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at   TIMESTAMPTZ DEFAULT now()
);

-- Public listings are read ordered by sort_order; the partial index keeps the
-- index small when most rows are private.
CREATE INDEX IF NOT EXISTS catalog_items_public_sort_idx
  ON catalog_items (sort_order, created_at DESC) WHERE is_public = TRUE;

ALTER TABLE catalog_items ENABLE ROW LEVEL SECURITY;

-- Anonymous visitors read only published items. Same shape as the existing
-- public_select_public_folders policy.
DROP POLICY IF EXISTS "public_select_catalog_items" ON catalog_items;
CREATE POLICY "public_select_catalog_items" ON catalog_items
  FOR SELECT USING (is_public = TRUE);

-- Writes are admin-only. The anon key can never publish or edit a row.
DROP POLICY IF EXISTS "admins_manage_catalog_items" ON catalog_items;
CREATE POLICY "admins_manage_catalog_items" ON catalog_items
  FOR ALL USING (get_user_role(auth.uid()) = 'admin')
  WITH CHECK (get_user_role(auth.uid()) = 'admin');
