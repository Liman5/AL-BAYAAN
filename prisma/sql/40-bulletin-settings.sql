-- ============================================================
-- AL-BAYAAN — 40. Configuration globale du bulletin
--
-- Section « Configuration du bulletin » de l'administration :
-- l'admin règle UNE SEULE FOIS, pour tous les bulletins d'une
-- classe + année + période :
--   * default_appreciation_mode : mode par défaut des appréciations
--     de matières : 'auto' (remplies par le système) | 'blank'
--     (laissées vides pour écriture manuscrite) | 'custom' ;
--   * subject_appreciation_modes : surcharge par matière
--     (JSON { "fr": "auto", "math": "blank", … }) ;
--   * subject_appreciations : texte par matière pour le mode 'custom' ;
--   * default_distinction : NULL/'auto' = calculée d'après la moyenne,
--     'none' | 'hon' | 'enc' | 'fel' ;
--   * general_appreciation_mode ('auto' | 'custom' | 'blank') et
--     general_appreciation (texte) pour la moyenne générale ;
--   * lieu_edition / date_edition : valeurs par défaut « Fait à … / le … ».
--
-- Les réglages individuels (par élève, table bulletin_grades /
-- bulletin_summaries) deviennent HÉRITABLES : NULL = suivre la
-- configuration ; 'auto' = forcer le calcul automatique ; sinon la
-- valeur imposée. Les lignes existantes 'auto' sont converties en NULL.
--
-- Migration idempotente. À exécuter dans Supabase → SQL Editor.
-- ============================================================

CREATE TABLE IF NOT EXISTS bulletin_settings (
  id                         TEXT PRIMARY KEY,
  class_id                   TEXT NOT NULL REFERENCES classes(id)        ON DELETE CASCADE,
  academic_year_id           TEXT NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
  period                     TEXT NOT NULL DEFAULT 'semestre1',

  default_appreciation_mode  TEXT NOT NULL DEFAULT 'auto',
  subject_appreciation_modes JSONB NOT NULL DEFAULT '{}'::jsonb,
  subject_appreciations      JSONB NOT NULL DEFAULT '{}'::jsonb,
  default_distinction        TEXT,
  general_appreciation_mode  TEXT NOT NULL DEFAULT 'auto',
  general_appreciation       TEXT,
  lieu_edition               TEXT,
  date_edition               TEXT,

  created_at                 TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at                 TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT bulletin_settings_unique
    UNIQUE (class_id, academic_year_id, period)
);

ALTER TABLE IF EXISTS bulletin_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.bulletin_settings FROM anon, authenticated;

-- Surcharges par élève héritables de la configuration (NULL = suivre la config).
ALTER TABLE IF EXISTS bulletin_grades
  ALTER COLUMN appreciation_mode DROP NOT NULL;
ALTER TABLE IF EXISTS bulletin_grades
  ALTER COLUMN appreciation_mode DROP DEFAULT;
UPDATE bulletin_grades SET appreciation_mode = NULL WHERE appreciation_mode = 'auto';

ALTER TABLE IF EXISTS bulletin_summaries
  ALTER COLUMN general_appreciation_mode DROP NOT NULL;
ALTER TABLE IF EXISTS bulletin_summaries
  ALTER COLUMN general_appreciation_mode DROP DEFAULT;
UPDATE bulletin_summaries SET general_appreciation_mode = NULL
  WHERE general_appreciation_mode = 'auto';

-- ✅ Migration 40 appliquée.
