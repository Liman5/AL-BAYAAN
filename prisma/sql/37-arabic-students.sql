-- ============================================================
-- AL-BAYAAN — 37. Noms arabes des élèves + champs d'import
--
-- Objectif : stocker pour chaque élève
--   * son prénom / nom en ARABE (affichage de droite à gauche) ;
--   * son prénom / nom PHONÉTIQUE latin (colonnes `users.first_name`
--     et `last_name` existantes : listes, recherche, cartes) ;
--   * sa remarque d'import (`students.notes`) ;
--   * son numéro de liste d'origine (`students.list_number`) ;
--   * une clé d'import stable (`students.import_key`) qui garantit
--     que l'import est REJOUABLE et sans doublon.
--
-- Le matricule reste facultatif (`DROP NOT NULL`) : l'import de la
-- section arabe ne génère ni matricule, ni QR, ni carte (étape
-- suivante). PostgreSQL autorise plusieurs NULL dans une colonne
-- UNIQUE, donc aucune contrainte à supprimer.
--
-- Migration idempotente.
-- ============================================================

-- 1. Noms arabes (sur le compte, comme les noms phonétiques)
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS first_name_ar TEXT;

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS last_name_ar TEXT;

CREATE INDEX IF NOT EXISTS idx_users_name_ar
  ON users (first_name_ar, last_name_ar);

-- 2. Champs d'import côté élève
ALTER TABLE students
  ADD COLUMN IF NOT EXISTS notes TEXT;

ALTER TABLE students
  ADD COLUMN IF NOT EXISTS list_number INTEGER;

ALTER TABLE students
  ADD COLUMN IF NOT EXISTS import_key TEXT;

-- Clé d'idempotence : « classe + nom complet arabe »
-- (partielle : les élèves créés à la main n'en ont pas).
CREATE UNIQUE INDEX IF NOT EXISTS idx_students_import_key
  ON students (import_key)
  WHERE import_key IS NOT NULL;

-- 3. Matricule facultatif (sera généré à l'étape « cartes / QR »)
ALTER TABLE students
  ALTER COLUMN matricule DROP NOT NULL;

-- ✅ Migration 37 appliquée.
