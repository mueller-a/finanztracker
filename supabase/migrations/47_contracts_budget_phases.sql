-- ============================================================
-- Vertragsregister, Budget-Phasen und Fälligkeiten im Budget
-- Stand: 2026-12-23
--
-- Backup vorher: backup_20261223_custom_budget_items,
-- backup_20261223_insurance_entries, backup_20261223_user_module_settings.
--
-- Rein ergänzend: neue Tabellen und nullable Spalten. Bestehende Zeilen in
-- custom_budget_items werden nicht verändert.
--
-- Budgetmonat: beginnt mit dem Gehaltseingang (Standard: 25., bei Wochenende
-- oder Feiertag der Bankarbeitstag davor). Gehalt Ende Dezember = Budget Januar.
-- Die Zuordnung einer Fälligkeit zum Budgetmonat passiert im Frontend
-- (client/src/utils/budgetPeriods.js).
-- ============================================================

-- 1. Vertragsregister
CREATE TABLE IF NOT EXISTS public.contracts (
  id                      uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                 uuid          NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name                    text          NOT NULL,
  kind                    text          NOT NULL DEFAULT 'sonstiges'
                            CHECK (kind IN ('versicherung', 'mitgliedschaft', 'abo', 'sonstiges')),
  amount                  numeric(10,2) NOT NULL CHECK (amount >= 0),
  share_percent           integer       NOT NULL DEFAULT 100 CHECK (share_percent BETWEEN 0 AND 100),
  payment_interval        text          NOT NULL
                            CHECK (payment_interval IN ('monatlich', 'vierteljährlich', 'halbjährlich', 'jährlich')),
  due_day                 integer       NOT NULL CHECK (due_day BETWEEN 1 AND 31),
  due_month               integer       CHECK (due_month BETWEEN 1 AND 12),
  start_date              date,
  end_date                date,
  new_amount              numeric(10,2) CHECK (new_amount >= 0),
  new_amount_from         date,
  notice_period_months    integer       CHECK (notice_period_months >= 0),
  next_cancellation_date  date,
  budget_category         text          NOT NULL DEFAULT 'sonstiges',
  -- Bezeichnung eines bisher manuell gepflegten Budgetpostens, den dieser
  -- Vertrag ersetzt. "Vormonat kopieren" übernimmt Posten mit genau dieser
  -- Bezeichnung nicht mehr, sie kommen dann nur noch aus dem Register.
  replaces_label          text,
  note                    text          DEFAULT '',
  created_at              timestamptz   NOT NULL DEFAULT now(),
  updated_at              timestamptz   NOT NULL DEFAULT now(),
  CHECK (payment_interval = 'monatlich' OR due_month IS NOT NULL),
  CHECK (end_date IS NULL OR start_date IS NULL OR end_date >= start_date),
  CHECK ((new_amount IS NULL) = (new_amount_from IS NULL))
);

CREATE INDEX IF NOT EXISTS idx_contracts_user ON public.contracts (user_id);

-- 2. Phasen für die Prognose (z. B. Elternzeit)
CREATE TABLE IF NOT EXISTS public.budget_phases (
  id          uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid          NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  label       text          NOT NULL,
  start_date  date          NOT NULL,
  end_date    date,
  -- NULL = Wert aus dem letzten angelegten Budgetmonat übernehmen.
  -- savings ersetzt nur den Sparrate-Posten (budget_savings_label).
  income      numeric(10,2) CHECK (income >= 0),
  savings     numeric(10,2) CHECK (savings >= 0),
  note        text          DEFAULT '',
  created_at  timestamptz   NOT NULL DEFAULT now(),
  CHECK (end_date IS NULL OR end_date >= start_date)
);

CREATE INDEX IF NOT EXISTS idx_budget_phases_user ON public.budget_phases (user_id);

-- 3. Budgetposten: Fälligkeitsdatum für Posten aus dem Register
ALTER TABLE public.custom_budget_items
  ADD COLUMN IF NOT EXISTS due_date date;

COMMENT ON COLUMN public.custom_budget_items.due_date IS
  'Fälligkeit eines Vertragspostens (source = contract). NULL bei allen anderen Posten.';

-- Jede Fälligkeit eines Vertrags höchstens einmal pro Budgetmonat.
CREATE UNIQUE INDEX IF NOT EXISTS uq_budget_contract_due
  ON public.custom_budget_items (user_id, year, month, source_id, due_date)
  WHERE source = 'contract';

-- 4. Einstellungen: Gehaltstag, Puffer und Sparrate-Posten für die Prognose.
-- budget_savings_label: Bezeichnung des Budgetpostens, der als Sparrate gilt.
-- Nur dieser Posten wird durch Phasen ersetzt (z. B. 0 € in der Elternzeit);
-- andere Posten der Kategorie "sparen" (Policen, Urlaubskasse) laufen weiter.
ALTER TABLE public.user_module_settings
  ADD COLUMN IF NOT EXISTS budget_payday integer NOT NULL DEFAULT 25
    CHECK (budget_payday BETWEEN 1 AND 28),
  ADD COLUMN IF NOT EXISTS budget_buffer numeric(10,2) NOT NULL DEFAULT 500
    CHECK (budget_buffer >= 0),
  ADD COLUMN IF NOT EXISTS budget_savings_label text NOT NULL DEFAULT 'Sparen';

-- 5. user_id automatisch setzen (wie bei den anderen Tabellen)
DROP TRIGGER IF EXISTS trg_set_user_id_contracts ON public.contracts;
CREATE TRIGGER trg_set_user_id_contracts
  BEFORE INSERT ON public.contracts
  FOR EACH ROW EXECUTE FUNCTION public.set_user_id();

DROP TRIGGER IF EXISTS trg_set_user_id_budget_phases ON public.budget_phases;
CREATE TRIGGER trg_set_user_id_budget_phases
  BEFORE INSERT ON public.budget_phases
  FOR EACH ROW EXECUTE FUNCTION public.set_user_id();

-- 6. RLS: jede Person sieht nur ihre eigenen Zeilen
ALTER TABLE public.contracts     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.budget_phases ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS contracts_select ON public.contracts;
DROP POLICY IF EXISTS contracts_insert ON public.contracts;
DROP POLICY IF EXISTS contracts_update ON public.contracts;
DROP POLICY IF EXISTS contracts_delete ON public.contracts;
CREATE POLICY contracts_select ON public.contracts FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY contracts_insert ON public.contracts FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY contracts_update ON public.contracts FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY contracts_delete ON public.contracts FOR DELETE TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS budget_phases_select ON public.budget_phases;
DROP POLICY IF EXISTS budget_phases_insert ON public.budget_phases;
DROP POLICY IF EXISTS budget_phases_update ON public.budget_phases;
DROP POLICY IF EXISTS budget_phases_delete ON public.budget_phases;
CREATE POLICY budget_phases_select ON public.budget_phases FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY budget_phases_insert ON public.budget_phases FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY budget_phases_update ON public.budget_phases FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY budget_phases_delete ON public.budget_phases FOR DELETE TO authenticated USING (user_id = auth.uid());
