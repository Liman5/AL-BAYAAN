-- ============================================================
-- AL-BAYAAN — 38. Bulletins officiels (1er semestre, modèle AL-BAYAAN)
--
-- Le bulletin officiel (data/bulletins/bulletin-modele.html) calcule
-- lui-même M.Clas, la note /20, les notes coefficientées, le total, la
-- moyenne générale, les appréciations et les distinctions.
--
-- La plateforme fournit uniquement :
--   * les notes brutes par matière : 3 interrogations, devoir, composition
--     → table `bulletin_grades` ;
--   * les informations de vie scolaire du bulletin (retards, absences,
--     sanctions, observations, travail, conduite, assiduité, lieu et date
--     d'édition) → table `bulletin_summaries`.
--
-- Les rangs (par matière et général) et les statistiques de la classe
-- (moyenne de classe, plus forte et plus faible moyenne) sont calculés
-- à la volée par l'API à partir des notes de tous les élèves.
--
-- Tables NOUVELLES : aucune donnée existante n'est modifiée
-- (`reports` / `report_lines` et `student_grades` restent en place).
-- Migration idempotente : peut être relancée sans risque.
-- ============================================================

-- ------------------------------------------------------------
-- 1. NOTES BRUTES DU BULLETIN (une ligne par élève + matière + période)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS bulletin_grades (
  id               TEXT PRIMARY KEY,

  student_id       TEXT NOT NULL REFERENCES students(id)        ON DELETE CASCADE,
  class_id         TEXT NOT NULL REFERENCES classes(id)         ON DELETE CASCADE,
  academic_year_id TEXT NOT NULL REFERENCES academic_years(id)  ON DELETE CASCADE,

  -- Période du bulletin : 'semestre1' (Bulletin du 1er semestre), 'semestre2'…
  period           TEXT NOT NULL DEFAULT 'semestre1',

  -- Identifiant de la matière du modèle : fr, ang, hg, ecm, math, pct,
  -- svt, eps, des, mus, ln, men
  subject_id       TEXT NOT NULL,

  inter1           FLOAT,   -- Interrogation 1 (/20)
  inter2           FLOAT,   -- Interrogation 2 (/20)
  inter3           FLOAT,   -- Interrogation 3 (/20)
  dev              FLOAT,   -- Devoir (/20)
  compo            FLOAT,   -- Composition (/20)

  professeur       TEXT,    -- Nom imprimé dans la colonne « Professeur »
  appreciation     TEXT,    -- Appréciation manuelle (sinon calculée par le bulletin)

  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT bulletin_grades_unique
    UNIQUE (student_id, class_id, academic_year_id, period, subject_id)
);

CREATE INDEX IF NOT EXISTS idx_bulletin_grades_class
  ON bulletin_grades (class_id, academic_year_id, period);

-- ------------------------------------------------------------
-- 2. VIE SCOLAIRE DU BULLETIN (une ligne par élève + période)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS bulletin_summaries (
  id               TEXT PRIMARY KEY,

  student_id       TEXT NOT NULL REFERENCES students(id)        ON DELETE CASCADE,
  class_id         TEXT NOT NULL REFERENCES classes(id)         ON DELETE CASCADE,
  academic_year_id TEXT NOT NULL REFERENCES academic_years(id)  ON DELETE CASCADE,
  period           TEXT NOT NULL DEFAULT 'semestre1',

  retards          INTEGER,
  absences         FLOAT,
  sanctions        TEXT,
  observations     TEXT,
  travail          TEXT,    -- Appréciation du chef d'établissement
  conduite         TEXT,
  assiduite        TEXT,
  lieu_edition     TEXT,    -- « Fait à … »
  date_edition     TEXT,    -- « le … » (texte libre, ex. 17/12/2026)

  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT bulletin_summaries_unique
    UNIQUE (student_id, class_id, academic_year_id, period)
);

CREATE INDEX IF NOT EXISTS idx_bulletin_summaries_class
  ON bulletin_summaries (class_id, academic_year_id, period);

-- ------------------------------------------------------------
-- 3. SÉCURITÉ (accès serveur uniquement, comme les autres tables)
-- ------------------------------------------------------------
ALTER TABLE IF EXISTS bulletin_grades    ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS bulletin_summaries ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.bulletin_grades    FROM anon, authenticated;
REVOKE ALL ON public.bulletin_summaries FROM anon, authenticated;

-- ✅ Migration 38 appliquée.
