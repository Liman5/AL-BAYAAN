-- ============================================================
-- AL-BAYAAN — 35. Cartes d'identité : nettoyage et nouveau format d'ID
--
-- (a) Les mentions du verso (« Academic Year: … ») sont désormais
--     dans l'image : la table de réglages n'est plus utilisée.
--     Les cartes n'affichent AUCUNE date d'expiration.
--
-- (b) Nouveau numéro d'ID : ALBYN-TCHR-001, ALBYN-TCHR-002, …
--     (3 chiffres, tirets) au lieu de ALBYN/TCHR/25/01.
--
-- Script re-exécutable (le second passage ne trouve plus rien à
-- convertir). À exécuter avec :
--   npm run db:sql prisma/sql/35-staff-card-cleanup.sql
-- ============================================================

DROP TABLE IF EXISTS staff_card_settings;

-- ------------------------------------------------------------
-- Conversion des numéros d'ID existants (ALBYN/TCHR/25/02 → ALBYN-TCHR-002)
-- ------------------------------------------------------------
UPDATE teacher_profiles
SET id_number = 'ALBYN-TCHR-' || lpad(substring(id_number from '([0-9]+)$'), 3, '0'),
    matricule = 'ALBYN-TCHR-' || lpad(substring(id_number from '([0-9]+)$'), 3, '0'),
    updated_at = now()
WHERE id_number ~ '^ALBYN/TCHR/[0-9]{2}/[0-9]+$';

NOTIFY pgrst, 'reload schema';

-- ✅ Migration 35 appliquée.
