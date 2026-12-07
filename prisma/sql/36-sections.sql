-- ============================================================
-- AL-BAYAAN — 36. Sections de l'établissement
--
-- L'école est scindée en sections : anglais, arabe, français, coran.
--
--   * une CLASSE appartient à 0, 1 ou plusieurs sections
--     (`class_sections`) → une classe « fusionnée » peut donc
--     accueillir des élèves de plusieurs sections ;
--   * un ÉLÈVE peut suivre plusieurs sections en même temps
--     (`student_sections`) ;
--   * un ENSEIGNANT peut être rattaché à plusieurs sections
--     (`teacher_sections`) : il voit alors tous les élèves de ces
--     sections, en plus de ses classes habituelles.
--
-- Aucun impact sur les données existantes : les tables sont
-- nouvelles et toutes les jointures sont optionnelles (un élève ou
-- une classe sans section reste visible dans « Sans section »).
--
-- Migration idempotente : peut être relancée sans risque.
-- ============================================================

-- ------------------------------------------------------------
-- 1. SECTIONS
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sections (
  id          TEXT PRIMARY KEY,
  code        TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  description TEXT,
  color       TEXT NOT NULL DEFAULT 'emerald',
  sort_order  INTEGER NOT NULL DEFAULT 0,
  is_active   BOOLEAN NOT NULL DEFAULT true,

  school_id   TEXT REFERENCES schools(id) ON DELETE SET NULL,

  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sections_active ON sections (is_active, sort_order);

-- Les quatre sections de l'école (renommables dans l'interface).
INSERT INTO sections (id, code, name, description, color, sort_order)
VALUES
  ('sec-english', 'english', 'Section anglaise',  'Élèves scolarisés uniquement en anglais.',              'blue',    1),
  ('sec-arabic',  'arabic',  'Section arabe',     'Élèves scolarisés en arabe.',                           'emerald', 2),
  ('sec-french',  'french',  'Section française', 'Élèves scolarisés en français.',                        'violet',  3),
  ('sec-quran',   'quran',   'Section coran',     'Apprentissage et lecture du Coran (cours du jour et dames).', 'amber',   4)
ON CONFLICT (code) DO NOTHING;

-- ------------------------------------------------------------
-- 2. CLASSE → SECTION(S)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS class_sections (
  id               TEXT PRIMARY KEY,

  class_id         TEXT NOT NULL REFERENCES classes(id)  ON DELETE CASCADE,
  section_id       TEXT NOT NULL REFERENCES sections(id) ON DELETE CASCADE,
  academic_year_id TEXT REFERENCES academic_years(id)    ON DELETE CASCADE,

  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT class_sections_unique UNIQUE (class_id, section_id)
);

CREATE INDEX IF NOT EXISTS idx_class_sections_class   ON class_sections (class_id);
CREATE INDEX IF NOT EXISTS idx_class_sections_section ON class_sections (section_id);

-- ------------------------------------------------------------
-- 3. ÉLÈVE → SECTION(S)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS student_sections (
  id               TEXT PRIMARY KEY,

  student_id       TEXT NOT NULL REFERENCES students(id)       ON DELETE CASCADE,
  section_id       TEXT NOT NULL REFERENCES sections(id)       ON DELETE CASCADE,
  academic_year_id TEXT REFERENCES academic_years(id)          ON DELETE CASCADE,

  status           TEXT NOT NULL DEFAULT 'active',
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT student_sections_status_check
    CHECK (status IN ('active', 'inactive'))
);

-- Un élève ne peut être inscrit qu'une fois à une section pour une
-- année donnée (COALESCE : `academic_year_id` peut être NULL).
CREATE UNIQUE INDEX IF NOT EXISTS idx_student_sections_unique
  ON student_sections (student_id, section_id, COALESCE(academic_year_id, 'none'));

CREATE INDEX IF NOT EXISTS idx_student_sections_student ON student_sections (student_id);
CREATE INDEX IF NOT EXISTS idx_student_sections_section ON student_sections (section_id);

-- ------------------------------------------------------------
-- 4. ENSEIGNANT → SECTION(S)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS teacher_sections (
  id               TEXT PRIMARY KEY,

  teacher_id       TEXT NOT NULL REFERENCES teacher_profiles(id) ON DELETE CASCADE,
  section_id       TEXT NOT NULL REFERENCES sections(id)         ON DELETE CASCADE,
  academic_year_id TEXT REFERENCES academic_years(id)            ON DELETE CASCADE,

  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_teacher_sections_unique
  ON teacher_sections (teacher_id, section_id, COALESCE(academic_year_id, 'none'));

CREATE INDEX IF NOT EXISTS idx_teacher_sections_teacher ON teacher_sections (teacher_id);
CREATE INDEX IF NOT EXISTS idx_teacher_sections_section ON teacher_sections (section_id);

-- ------------------------------------------------------------
-- 5. SÉCURITÉ (accès serveur uniquement, comme les autres tables)
-- ------------------------------------------------------------
ALTER TABLE IF EXISTS sections         ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS class_sections   ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS student_sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS teacher_sections ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.sections         FROM anon, authenticated;
REVOKE ALL ON public.class_sections   FROM anon, authenticated;
REVOKE ALL ON public.student_sections FROM anon, authenticated;
REVOKE ALL ON public.teacher_sections FROM anon, authenticated;

-- ✅ Migration 36 appliquée.
