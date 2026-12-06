-- ============================================================
-- AL-BAYAAN — 34. Réglages des cartes d'identité (textes du verso)
--
-- Les mentions « Academic Year: 2026–2027 » et
-- « Expires on: September 30, 2027 » ont été retirées de l'image du
-- verso. Elles sont désormais rendues à partir de ces réglages,
-- modifiables par l'administration : plus besoin de refaire l'image
-- chaque année.
--
-- Script re-exécutable.
-- À exécuter avec : npm run db:sql prisma/sql/34-staff-card-settings.sql
-- ============================================================

CREATE TABLE IF NOT EXISTS staff_card_settings (
  id                  TEXT PRIMARY KEY,
  academic_year_label TEXT,        -- libellé imprimé, ex. « 2026–2027 »
  expires_on          DATE,        -- date imprimée, ex. 2027-09-30
  id_year_suffix      TEXT,        -- série des numéros : « 25 » pour ALBYN/TCHR/25/xx
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'staff_card_settings_suffix_check'
  ) THEN
    ALTER TABLE staff_card_settings
      ADD CONSTRAINT staff_card_settings_suffix_check
      CHECK (id_year_suffix IS NULL OR id_year_suffix ~ '^[0-9]{2}$');
  END IF;
END
$$;

-- Ligne unique (réglages globaux de l'établissement).
INSERT INTO staff_card_settings (id) VALUES ('global')
ON CONFLICT (id) DO NOTHING;

-- Sécurité : table réservée au serveur (clé service_role).
ALTER TABLE IF EXISTS staff_card_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.staff_card_settings FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.staff_card_settings TO service_role;

NOTIFY pgrst, 'reload schema';

-- ✅ Migration 34 appliquée.
