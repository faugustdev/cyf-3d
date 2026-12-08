-- =====================================================
-- CYF Custom - Tasa de cambio BCV
-- Migración: exchange_rates
-- =====================================================
--
-- Los precios de la web están en dólares, pero el cliente paga en bolívares.
-- La tasa del día vive aquí: una fila por día, y la web lee la más reciente
-- para cotizar los precios en bolívares.
--
-- La tabla NO guarda secretos: solo la tasa oficial del BCV, que es un dato
-- público. Lo que se guarda es el histórico, para poder mostrar de qué fecha
-- es la cotización que el cliente está viendo.

CREATE TABLE IF NOT EXISTS exchange_rates (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  currency_type  TEXT NOT NULL,
  rate_value     NUMERIC(14,4) NOT NULL CHECK (rate_value > 0),
  effective_date DATE NOT NULL,
  updated_by     UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at     TIMESTAMPTZ DEFAULT now(),
  updated_at     TIMESTAMPTZ DEFAULT now(),
  UNIQUE (currency_type, effective_date)
);

CREATE INDEX IF NOT EXISTS idx_exchange_rates_lookup
  ON exchange_rates (currency_type, effective_date DESC);

ALTER TABLE exchange_rates ENABLE ROW LEVEL SECURITY;

-- Todo el mundo lee la tasa: es un dato público del BCV.
DROP POLICY IF EXISTS "public_read_exchange_rates" ON exchange_rates;
CREATE POLICY "public_read_exchange_rates" ON exchange_rates
  FOR SELECT USING (true);

-- Solo los admins escriben. La clave anon nunca publica una tasa.
DROP POLICY IF EXISTS "admins_manage_exchange_rates" ON exchange_rates;
CREATE POLICY "admins_manage_exchange_rates" ON exchange_rates
  FOR ALL USING (get_user_role(auth.uid()) = 'admin')
  WITH CHECK (get_user_role(auth.uid()) = 'admin');
