-- ============================================================
-- AL-BAYAAN — 32. Cartes d'identité du personnel
--
-- Ajoute au profil enseignant les champs nécessaires au module
-- « Cartes d'identité » (recto/verso CR80) importés depuis
-- cartes-al-bayaan/teachers.json :
--   * numéro d'ID du personnel (clé unique de l'import)
--   * date de naissance, sexe (déjà présent), profession, adresse
--   * rôle carte (enseignant / directeur)
--   * photo (URL servie par la plateforme)
--
-- La photo est placée dans une fenêtre FIXE (en pourcentages de la
-- carte, voir `.card-photo` dans app/globals.css) : aucune géométrie
-- de photo n'est donc stockée en base.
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

-- Nettoyage : la fenêtre photo est désormais fixe (pourcentages de la
-- carte). La colonne photo_box n'est plus utilisée ; on la supprime si
-- une version précédente de cette migration l'a créée.
ALTER TABLE teacher_profiles DROP COLUMN IF EXISTS photo_box;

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
