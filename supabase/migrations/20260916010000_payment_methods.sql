-- =====================================================
-- CYF Custom - Métodos de pago como datos
-- Migración: payment_methods
-- =====================================================
-- Los métodos de pago dejan de estar hardcodeados en el checkout y pasan a ser
-- filas de configuración editables por un admin.
--
-- `instructions` guarda los datos concretos del método (banco, teléfono, RIF,
-- titular), copiados de `company_info` al sembrar. La tabla no guarda ni
-- secretos: solo texto visible para el cliente.
-- =====================================================

CREATE TABLE IF NOT EXISTS payment_methods (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug         TEXT NOT NULL UNIQUE,
  name         TEXT NOT NULL,
  instructions TEXT,
  sort_order   INTEGER NOT NULL DEFAULT 0,
  is_active    BOOLEAN NOT NULL DEFAULT TRUE,
  created_at   TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE payment_methods ENABLE ROW LEVEL SECURITY;

-- Los visitantes anónimos leen solo los métodos activos.
DROP POLICY IF EXISTS "public_select_payment_methods" ON payment_methods;
CREATE POLICY "public_select_payment_methods" ON payment_methods
  FOR SELECT USING (is_active = TRUE);

-- Las escrituras son solo de admin. La clave anon nunca publica ni edita una fila.
DROP POLICY IF EXISTS "admins_manage_payment_methods" ON payment_methods;
CREATE POLICY "admins_manage_payment_methods" ON payment_methods
  FOR ALL USING (get_user_role(auth.uid()) = 'admin')
  WITH CHECK (get_user_role(auth.uid()) = 'admin');
