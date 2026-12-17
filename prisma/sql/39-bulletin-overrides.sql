-- ============================================================
-- AL-BAYAAN — 39. Contrôle administrateur du bulletin
--
-- Permet à l'administration de choisir, sur le bulletin :
--   * l'appréciation de chaque matière :
--       'auto'   → calculée par le bulletin à partir de la note (défaut)
--       'custom' → texte libre saisi par l'admin (colonne appreciation)
--       'blank'  → case laissée vide (appréciation écrite à la main / au bic)
--   * la distinction du conseil des professeurs (colonne distinction) :
--       NULL    → calculée automatiquement d'après la moyenne
--       'none'  → aucune distinction
--       'hon'   → Tableau d'honneur
--       'enc'   → Encouragements
--       'fel'   → Félicitations
--   * l'appréciation de la moyenne générale :
--       general_appreciation_mode : 'auto' (défaut) | 'custom' | 'blank'
--       general_appreciation      : texte si 'custom'
--
-- Migration idempotente (ADD COLUMN IF NOT EXISTS) : aucune donnée
-- existante n'est modifiée. À exécuter une seule fois dans
-- Supabase → SQL Editor.
-- ============================================================

ALTER TABLE IF EXISTS bulletin_grades
  ADD COLUMN IF NOT EXISTS appreciation_mode TEXT NOT NULL DEFAULT 'auto';

ALTER TABLE IF EXISTS bulletin_summaries
  ADD COLUMN IF NOT EXISTS distinction TEXT;

ALTER TABLE IF EXISTS bulletin_summaries
  ADD COLUMN IF NOT EXISTS general_appreciation_mode TEXT NOT NULL DEFAULT 'auto';

ALTER TABLE IF EXISTS bulletin_summaries
  ADD COLUMN IF NOT EXISTS general_appreciation TEXT;

-- ✅ Migration 39 appliquée.
