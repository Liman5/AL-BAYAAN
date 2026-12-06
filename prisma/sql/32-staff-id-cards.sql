-- ============================================================
-- AL-BAYAAN — 32. Cartes d'identité du personnel
--
-- Ajoute au profil enseignant les champs nécessaires au module
-- « Cartes d'identité » (recto/verso CR80) importés depuis
-- cartes-al-bayaan/teachers.json :
--   * numéro d'ID du personnel (clé unique de l'import)
--   * date de naissance, sexe (déjà présent), profession, adresse
--   * rôle carte (enseignant / directeur)
--   * photo (URL servie par la plateforme) + cadre de la photo
--     (photo_box, en points du design d'origine)
--
-- Script re-exécutable (IF NOT EXISTS / DROP CONSTRAINT IF EXISTS).
-- À exécuter avec : npm run db:sql prisma/sql/32-staff-id-cards.sql
-- ============================================================

-- ------------------------------------------------------------
-- 1. COLONNES DE LA CARTE D'IDENTITÉ
-- ------------------------------------------------------------
ALTER TABLE teacher_profiles ADD COLUMN IF NOT EXISTS id_number TEXT;
ALTER TABLE teacher_profiles ADD COLUMN IF NOT EXISTS date_of_birth DATE;
ALTER TABLE teacher_profiles ADD COLUMN IF NOT EXISTS profession TEXT;
ALTER TABLE teacher_profiles ADD COLUMN IF NOT EXISTS address TEXT;
ALTER TABLE teacher_profiles ADD COLUMN IF NOT EXISTS staff_role TEXT NOT NULL DEFAULT 'teacher';
ALTER TABLE teacher_profiles ADD COLUMN IF NOT EXISTS photo_url TEXT;
ALTER TABLE teacher_profiles ADD COLUMN IF NOT EXISTS photo_box JSONB;

-- ------------------------------------------------------------
-- 2. CONTRAINTES
-- ------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'teacher_profiles_staff_role_check'
  ) THEN
    ALTER TABLE teacher_profiles
      ADD CONSTRAINT teacher_profiles_staff_role_check
      CHECK (staff_role IN ('teacher', 'headmaster'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'teacher_profiles_photo_box_check'
  ) THEN
    ALTER TABLE teacher_profiles
      ADD CONSTRAINT teacher_profiles_photo_box_check
      CHECK (photo_box IS NULL OR jsonb_typeof(photo_box) = 'array');
  END IF;
END
$$;

-- Clé unique de l'import : un seul profil par numéro d'ID.
-- Index partiel : les profils sans carte (id_number NULL) restent autorisés.
CREATE UNIQUE INDEX IF NOT EXISTS uq_teacher_profiles_id_number
  ON teacher_profiles (id_number)
  WHERE id_number IS NOT NULL;

-- ------------------------------------------------------------
-- 3. DROITS (lecture/écriture déjà couvertes par les GRANT
--    au niveau table ; on s'assure simplement de leur présence)
-- ------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE, DELETE ON public.teacher_profiles TO service_role;

-- L'enseignant peut modifier son propre profil (politiques RLS
-- déjà créées par 10-rls-policies.sql : teacher_update_own).
NOTIFY pgrst, 'reload schema';

-- ✅ Migration 32 appliquée.
