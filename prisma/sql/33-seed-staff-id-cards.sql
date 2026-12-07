-- ============================================================
-- AL-BAYAAN — 33. Import du personnel (cartes d’identité)
--
-- Fichier GÉNÉRÉ par scripts/generate-staff-seed-sql.cjs
-- à partir de data/staff-cards/teachers.json (12 personnes).
--
-- À exécuter APRÈS prisma/sql/32-staff-id-cards.sql.
-- Rejouable : la clé unique est le numéro d’ID (`id_number`).
-- Les informations restent modifiables dans l’administration.
-- ============================================================

-- Photos : copier les fichiers dans data/staff-photos/ (déjà fait).
-- Polices et fonds : public/fonts et public/staff-cards/templates.

BEGIN;
-- ABDOULFATAOU MOUMOUNI SEYBOU (ALBYN-TCHR-002)
INSERT INTO users (id, email, password_hash, first_name, last_name, status, phone, avatar_url, school_id, created_at, updated_at)
VALUES (
  'user-albyn-tchr-002', 'albyn-tchr-002@albayan.local', 'imported-no-login',
  'ABDOULFATAOU', 'MOUMOUNI SEYBOU', 'active',
  '+228 93 56 51 46', '/api/staff-cards/photo/ALBYN-TCHR-25-02.jpeg',
  (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1), now(), now()
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO teacher_profiles (
  id, matricule, hire_date, status, subjects, specializations, notes, user_id, school_id,
  id_number, gender, date_of_birth, profession, address, staff_role, photo_url
) VALUES (
  'tp-albyn-tchr-002', 'ALBYN-TCHR-002', now(), 'active', '{}', '{}',
  'Importé depuis cartes-al-bayaan — informations à vérifier par l’administration.',
  'user-albyn-tchr-002', (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1),
  'ALBYN-TCHR-002', 'M', DATE '2000-01-01',
  'Arabic Teacher', 'Togo\Lome\ Ablogamé',
  'teacher', '/api/staff-cards/photo/ALBYN-TCHR-25-02.jpeg'
)
ON CONFLICT (id) DO UPDATE SET
  id_number = EXCLUDED.id_number,
  gender = COALESCE(teacher_profiles.gender, EXCLUDED.gender),
  date_of_birth = COALESCE(teacher_profiles.date_of_birth, EXCLUDED.date_of_birth),
  profession = COALESCE(teacher_profiles.profession, EXCLUDED.profession),
  address = COALESCE(teacher_profiles.address, EXCLUDED.address),
  photo_url = COALESCE(teacher_profiles.photo_url, EXCLUDED.photo_url),
  staff_role = COALESCE(NULLIF(teacher_profiles.staff_role, ''), EXCLUDED.staff_role),
  updated_at = now();

-- SEIDOU LIMAN (ALBYN-TCHR-001)
INSERT INTO users (id, email, password_hash, first_name, last_name, status, phone, avatar_url, school_id, created_at, updated_at)
VALUES (
  'user-albyn-tchr-001', 'albyn-tchr-001@albayan.local', 'imported-no-login',
  'SEIDOU', 'LIMAN', 'active',
  '+228 71 78 36 23', '/api/staff-cards/photo/ALBYN-TCHR-25-01.jpeg',
  (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1), now(), now()
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO teacher_profiles (
  id, matricule, hire_date, status, subjects, specializations, notes, user_id, school_id,
  id_number, gender, date_of_birth, profession, address, staff_role, photo_url
) VALUES (
  'tp-albyn-tchr-001', 'ALBYN-TCHR-001', now(), 'active', '{}', '{}',
  'Importé depuis cartes-al-bayaan — informations à vérifier par l’administration.',
  'user-albyn-tchr-001', (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1),
  'ALBYN-TCHR-001', 'M', DATE '2002-12-28',
  'Headmaster', 'Togo\ Adetikopé',
  'headmaster', '/api/staff-cards/photo/ALBYN-TCHR-25-01.jpeg'
)
ON CONFLICT (id) DO UPDATE SET
  id_number = EXCLUDED.id_number,
  gender = COALESCE(teacher_profiles.gender, EXCLUDED.gender),
  date_of_birth = COALESCE(teacher_profiles.date_of_birth, EXCLUDED.date_of_birth),
  profession = COALESCE(teacher_profiles.profession, EXCLUDED.profession),
  address = COALESCE(teacher_profiles.address, EXCLUDED.address),
  photo_url = COALESCE(teacher_profiles.photo_url, EXCLUDED.photo_url),
  staff_role = COALESCE(NULLIF(teacher_profiles.staff_role, ''), EXCLUDED.staff_role),
  updated_at = now();

-- TCHEDRE KAMALOU N'DINE (ALBYN-TCHR-003)
INSERT INTO users (id, email, password_hash, first_name, last_name, status, phone, avatar_url, school_id, created_at, updated_at)
VALUES (
  'user-albyn-tchr-003', 'albyn-tchr-003@albayan.local', 'imported-no-login',
  'TCHEDRE', 'KAMALOU N''DINE', 'active',
  '+228 92 91 57 86', '/api/staff-cards/photo/ALBYN-TCHR-25-03.jpeg',
  (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1), now(), now()
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO teacher_profiles (
  id, matricule, hire_date, status, subjects, specializations, notes, user_id, school_id,
  id_number, gender, date_of_birth, profession, address, staff_role, photo_url
) VALUES (
  'tp-albyn-tchr-003', 'ALBYN-TCHR-003', now(), 'active', '{}', '{}',
  'Importé depuis cartes-al-bayaan — informations à vérifier par l’administration.',
  'user-albyn-tchr-003', (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1),
  'ALBYN-TCHR-003', 'M', DATE '1995-12-23',
  'Arabic/French  Teacher', 'Attiégou',
  'teacher', '/api/staff-cards/photo/ALBYN-TCHR-25-03.jpeg'
)
ON CONFLICT (id) DO UPDATE SET
  id_number = EXCLUDED.id_number,
  gender = COALESCE(teacher_profiles.gender, EXCLUDED.gender),
  date_of_birth = COALESCE(teacher_profiles.date_of_birth, EXCLUDED.date_of_birth),
  profession = COALESCE(teacher_profiles.profession, EXCLUDED.profession),
  address = COALESCE(teacher_profiles.address, EXCLUDED.address),
  photo_url = COALESCE(teacher_profiles.photo_url, EXCLUDED.photo_url),
  staff_role = COALESCE(NULLIF(teacher_profiles.staff_role, ''), EXCLUDED.staff_role),
  updated_at = now();

-- HAMZA BINKAGNI (ALBYN-TCHR-004)
INSERT INTO users (id, email, password_hash, first_name, last_name, status, phone, avatar_url, school_id, created_at, updated_at)
VALUES (
  'user-albyn-tchr-004', 'albyn-tchr-004@albayan.local', 'imported-no-login',
  'HAMZA', 'BINKAGNI', 'active',
  '+228 93 99 32 20', '/api/staff-cards/photo/ALBYN-TCHR-25-04.jpeg',
  (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1), now(), now()
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO teacher_profiles (
  id, matricule, hire_date, status, subjects, specializations, notes, user_id, school_id,
  id_number, gender, date_of_birth, profession, address, staff_role, photo_url
) VALUES (
  'tp-albyn-tchr-004', 'ALBYN-TCHR-004', now(), 'active', '{}', '{}',
  'Importé depuis cartes-al-bayaan — informations à vérifier par l’administration.',
  'user-albyn-tchr-004', (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1),
  'ALBYN-TCHR-004', 'M', DATE '1992-11-23',
  'Arabic Teacher', 'Kodjoviakopé',
  'teacher', '/api/staff-cards/photo/ALBYN-TCHR-25-04.jpeg'
)
ON CONFLICT (id) DO UPDATE SET
  id_number = EXCLUDED.id_number,
  gender = COALESCE(teacher_profiles.gender, EXCLUDED.gender),
  date_of_birth = COALESCE(teacher_profiles.date_of_birth, EXCLUDED.date_of_birth),
  profession = COALESCE(teacher_profiles.profession, EXCLUDED.profession),
  address = COALESCE(teacher_profiles.address, EXCLUDED.address),
  photo_url = COALESCE(teacher_profiles.photo_url, EXCLUDED.photo_url),
  staff_role = COALESCE(NULLIF(teacher_profiles.staff_role, ''), EXCLUDED.staff_role),
  updated_at = now();

-- ISSA SADOU (ALBYN-TCHR-005)
INSERT INTO users (id, email, password_hash, first_name, last_name, status, phone, avatar_url, school_id, created_at, updated_at)
VALUES (
  'user-albyn-tchr-005', 'albyn-tchr-005@albayan.local', 'imported-no-login',
  'ISSA', 'SADOU', 'active',
  '+228 70 39 31 01', '/api/staff-cards/photo/ALBYN-TCHR-25-05.jpeg',
  (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1), now(), now()
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO teacher_profiles (
  id, matricule, hire_date, status, subjects, specializations, notes, user_id, school_id,
  id_number, gender, date_of_birth, profession, address, staff_role, photo_url
) VALUES (
  'tp-albyn-tchr-005', 'ALBYN-TCHR-005', now(), 'active', '{}', '{}',
  'Importé depuis cartes-al-bayaan — informations à vérifier par l’administration.',
  'user-albyn-tchr-005', (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1),
  'ALBYN-TCHR-005', 'M', DATE '2001-05-25',
  'Arabic Teacher', 'Aflaou-Duta',
  'teacher', '/api/staff-cards/photo/ALBYN-TCHR-25-05.jpeg'
)
ON CONFLICT (id) DO UPDATE SET
  id_number = EXCLUDED.id_number,
  gender = COALESCE(teacher_profiles.gender, EXCLUDED.gender),
  date_of_birth = COALESCE(teacher_profiles.date_of_birth, EXCLUDED.date_of_birth),
  profession = COALESCE(teacher_profiles.profession, EXCLUDED.profession),
  address = COALESCE(teacher_profiles.address, EXCLUDED.address),
  photo_url = COALESCE(teacher_profiles.photo_url, EXCLUDED.photo_url),
  staff_role = COALESCE(NULLIF(teacher_profiles.staff_role, ''), EXCLUDED.staff_role),
  updated_at = now();

-- ATOPANI BETTA (ALBYN-TCHR-006)
INSERT INTO users (id, email, password_hash, first_name, last_name, status, phone, avatar_url, school_id, created_at, updated_at)
VALUES (
  'user-albyn-tchr-006', 'albyn-tchr-006@albayan.local', 'imported-no-login',
  'ATOPANI', 'BETTA', 'active',
  '0592638178', '/api/staff-cards/photo/ALBYN-TCHR-25-06.jpeg',
  (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1), now(), now()
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO teacher_profiles (
  id, matricule, hire_date, status, subjects, specializations, notes, user_id, school_id,
  id_number, gender, date_of_birth, profession, address, staff_role, photo_url
) VALUES (
  'tp-albyn-tchr-006', 'ALBYN-TCHR-006', now(), 'active', '{}', '{}',
  'Importé depuis cartes-al-bayaan — informations à vérifier par l’administration.',
  'user-albyn-tchr-006', (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1),
  'ALBYN-TCHR-006', 'F', DATE '2000-10-20',
  'English eacher', 'Demadikofe',
  'teacher', '/api/staff-cards/photo/ALBYN-TCHR-25-06.jpeg'
)
ON CONFLICT (id) DO UPDATE SET
  id_number = EXCLUDED.id_number,
  gender = COALESCE(teacher_profiles.gender, EXCLUDED.gender),
  date_of_birth = COALESCE(teacher_profiles.date_of_birth, EXCLUDED.date_of_birth),
  profession = COALESCE(teacher_profiles.profession, EXCLUDED.profession),
  address = COALESCE(teacher_profiles.address, EXCLUDED.address),
  photo_url = COALESCE(teacher_profiles.photo_url, EXCLUDED.photo_url),
  staff_role = COALESCE(NULLIF(teacher_profiles.staff_role, ''), EXCLUDED.staff_role),
  updated_at = now();

-- IBRAHIM AMEDENUDI (ALBYN-TCHR-007)
INSERT INTO users (id, email, password_hash, first_name, last_name, status, phone, avatar_url, school_id, created_at, updated_at)
VALUES (
  'user-albyn-tchr-007', 'albyn-tchr-007@albayan.local', 'imported-no-login',
  'IBRAHIM', 'AMEDENUDI', 'active',
  '+233245773844', '/api/staff-cards/photo/ALBYN-TCHR-25-07.jpeg',
  (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1), now(), now()
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO teacher_profiles (
  id, matricule, hire_date, status, subjects, specializations, notes, user_id, school_id,
  id_number, gender, date_of_birth, profession, address, staff_role, photo_url
) VALUES (
  'tp-albyn-tchr-007', 'ALBYN-TCHR-007', now(), 'active', '{}', '{}',
  'Importé depuis cartes-al-bayaan — informations à vérifier par l’administration.',
  'user-albyn-tchr-007', (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1),
  'ALBYN-TCHR-007', 'M', DATE '1998-10-08',
  'English Teacher', 'Aflao - Beat 9',
  'teacher', '/api/staff-cards/photo/ALBYN-TCHR-25-07.jpeg'
)
ON CONFLICT (id) DO UPDATE SET
  id_number = EXCLUDED.id_number,
  gender = COALESCE(teacher_profiles.gender, EXCLUDED.gender),
  date_of_birth = COALESCE(teacher_profiles.date_of_birth, EXCLUDED.date_of_birth),
  profession = COALESCE(teacher_profiles.profession, EXCLUDED.profession),
  address = COALESCE(teacher_profiles.address, EXCLUDED.address),
  photo_url = COALESCE(teacher_profiles.photo_url, EXCLUDED.photo_url),
  staff_role = COALESCE(NULLIF(teacher_profiles.staff_role, ''), EXCLUDED.staff_role),
  updated_at = now();

-- RUKAYA ABDULHAMID (ALBYN-TCHR-008)
INSERT INTO users (id, email, password_hash, first_name, last_name, status, phone, avatar_url, school_id, created_at, updated_at)
VALUES (
  'user-albyn-tchr-008', 'albyn-tchr-008@albayan.local', 'imported-no-login',
  'RUKAYA', 'ABDULHAMID', 'active',
  '+228 90 75 67 96', '/api/staff-cards/photo/ALBYN-TCHR-25-08.jpeg',
  (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1), now(), now()
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO teacher_profiles (
  id, matricule, hire_date, status, subjects, specializations, notes, user_id, school_id,
  id_number, gender, date_of_birth, profession, address, staff_role, photo_url
) VALUES (
  'tp-albyn-tchr-008', 'ALBYN-TCHR-008', now(), 'active', '{}', '{}',
  'Importé depuis cartes-al-bayaan — informations à vérifier par l’administration.',
  'user-albyn-tchr-008', (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1),
  'ALBYN-TCHR-008', 'F', DATE '1992-01-01',
  'Arabic Teacher', 'Aflao-Duta',
  'teacher', '/api/staff-cards/photo/ALBYN-TCHR-25-08.jpeg'
)
ON CONFLICT (id) DO UPDATE SET
  id_number = EXCLUDED.id_number,
  gender = COALESCE(teacher_profiles.gender, EXCLUDED.gender),
  date_of_birth = COALESCE(teacher_profiles.date_of_birth, EXCLUDED.date_of_birth),
  profession = COALESCE(teacher_profiles.profession, EXCLUDED.profession),
  address = COALESCE(teacher_profiles.address, EXCLUDED.address),
  photo_url = COALESCE(teacher_profiles.photo_url, EXCLUDED.photo_url),
  staff_role = COALESCE(NULLIF(teacher_profiles.staff_role, ''), EXCLUDED.staff_role),
  updated_at = now();

-- SIGGINI MAWUENA VICTOIRE (ALBYN-TCHR-009)
INSERT INTO users (id, email, password_hash, first_name, last_name, status, phone, avatar_url, school_id, created_at, updated_at)
VALUES (
  'user-albyn-tchr-009', 'albyn-tchr-009@albayan.local', 'imported-no-login',
  'SIGGINI', 'MAWUENA VICTOIRE', 'active',
  '+228 91 33 83 01', '/api/staff-cards/photo/ALBYN-TCHR-25-09.jpeg',
  (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1), now(), now()
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO teacher_profiles (
  id, matricule, hire_date, status, subjects, specializations, notes, user_id, school_id,
  id_number, gender, date_of_birth, profession, address, staff_role, photo_url
) VALUES (
  'tp-albyn-tchr-009', 'ALBYN-TCHR-009', now(), 'active', '{}', '{}',
  'Importé depuis cartes-al-bayaan — informations à vérifier par l’administration.',
  'user-albyn-tchr-009', (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1),
  'ALBYN-TCHR-009', 'F', DATE '1992-12-31',
  'French Teacher', 'Togo\Akato',
  'teacher', '/api/staff-cards/photo/ALBYN-TCHR-25-09.jpeg'
)
ON CONFLICT (id) DO UPDATE SET
  id_number = EXCLUDED.id_number,
  gender = COALESCE(teacher_profiles.gender, EXCLUDED.gender),
  date_of_birth = COALESCE(teacher_profiles.date_of_birth, EXCLUDED.date_of_birth),
  profession = COALESCE(teacher_profiles.profession, EXCLUDED.profession),
  address = COALESCE(teacher_profiles.address, EXCLUDED.address),
  photo_url = COALESCE(teacher_profiles.photo_url, EXCLUDED.photo_url),
  staff_role = COALESCE(NULLIF(teacher_profiles.staff_role, ''), EXCLUDED.staff_role),
  updated_at = now();

-- ALHASSAN MOHAMMED (ALBYN-TCHR-010)
INSERT INTO users (id, email, password_hash, first_name, last_name, status, phone, avatar_url, school_id, created_at, updated_at)
VALUES (
  'user-albyn-tchr-010', 'albyn-tchr-010@albayan.local', 'imported-no-login',
  'ALHASSAN', 'MOHAMMED', 'active',
  '0540363057', '/api/staff-cards/photo/ALBYN-TCHR-25-10.png',
  (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1), now(), now()
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO teacher_profiles (
  id, matricule, hire_date, status, subjects, specializations, notes, user_id, school_id,
  id_number, gender, date_of_birth, profession, address, staff_role, photo_url
) VALUES (
  'tp-albyn-tchr-010', 'ALBYN-TCHR-010', now(), 'active', '{}', '{}',
  'Importé depuis cartes-al-bayaan — informations à vérifier par l’administration.',
  'user-albyn-tchr-010', (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1),
  'ALBYN-TCHR-010', 'M', DATE '1994-01-01',
  'English Teacher', 'Aflao-Ziorme',
  'teacher', '/api/staff-cards/photo/ALBYN-TCHR-25-10.png'
)
ON CONFLICT (id) DO UPDATE SET
  id_number = EXCLUDED.id_number,
  gender = COALESCE(teacher_profiles.gender, EXCLUDED.gender),
  date_of_birth = COALESCE(teacher_profiles.date_of_birth, EXCLUDED.date_of_birth),
  profession = COALESCE(teacher_profiles.profession, EXCLUDED.profession),
  address = COALESCE(teacher_profiles.address, EXCLUDED.address),
  photo_url = COALESCE(teacher_profiles.photo_url, EXCLUDED.photo_url),
  staff_role = COALESCE(NULLIF(teacher_profiles.staff_role, ''), EXCLUDED.staff_role),
  updated_at = now();

-- K.EMMANUEL DEGBE (ALBYN-TCHR-011)
INSERT INTO users (id, email, password_hash, first_name, last_name, status, phone, avatar_url, school_id, created_at, updated_at)
VALUES (
  'user-albyn-tchr-011', 'albyn-tchr-011@albayan.local', 'imported-no-login',
  'K.EMMANUEL', 'DEGBE', 'active',
  '+228 71 57 14 40', '/api/staff-cards/photo/ALBYN-TCHR-25-11.jpeg',
  (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1), now(), now()
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO teacher_profiles (
  id, matricule, hire_date, status, subjects, specializations, notes, user_id, school_id,
  id_number, gender, date_of_birth, profession, address, staff_role, photo_url
) VALUES (
  'tp-albyn-tchr-011', 'ALBYN-TCHR-011', now(), 'active', '{}', '{}',
  'Importé depuis cartes-al-bayaan — informations à vérifier par l’administration.',
  'user-albyn-tchr-011', (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1),
  'ALBYN-TCHR-011', 'M', DATE '1994-03-18',
  'French Teacher', 'Djagblé',
  'teacher', '/api/staff-cards/photo/ALBYN-TCHR-25-11.jpeg'
)
ON CONFLICT (id) DO UPDATE SET
  id_number = EXCLUDED.id_number,
  gender = COALESCE(teacher_profiles.gender, EXCLUDED.gender),
  date_of_birth = COALESCE(teacher_profiles.date_of_birth, EXCLUDED.date_of_birth),
  profession = COALESCE(teacher_profiles.profession, EXCLUDED.profession),
  address = COALESCE(teacher_profiles.address, EXCLUDED.address),
  photo_url = COALESCE(teacher_profiles.photo_url, EXCLUDED.photo_url),
  staff_role = COALESCE(NULLIF(teacher_profiles.staff_role, ''), EXCLUDED.staff_role),
  updated_at = now();

-- KOMLAN DEGBE (ALBYN-TCHR-012)
INSERT INTO users (id, email, password_hash, first_name, last_name, status, phone, avatar_url, school_id, created_at, updated_at)
VALUES (
  'user-albyn-tchr-012', 'albyn-tchr-012@albayan.local', 'imported-no-login',
  'KOMLAN', 'DEGBE', 'active',
  '+228 91 03 34 04', '/api/staff-cards/photo/ALBYN-TCHR-25-12.jpeg',
  (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1), now(), now()
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO teacher_profiles (
  id, matricule, hire_date, status, subjects, specializations, notes, user_id, school_id,
  id_number, gender, date_of_birth, profession, address, staff_role, photo_url
) VALUES (
  'tp-albyn-tchr-012', 'ALBYN-TCHR-012', now(), 'active', '{}', '{}',
  'Importé depuis cartes-al-bayaan — informations à vérifier par l’administration.',
  'user-albyn-tchr-012', (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1),
  'ALBYN-TCHR-012', 'M', DATE '1994-08-07',
  'French Teacher', 'Adidogomé',
  'teacher', '/api/staff-cards/photo/ALBYN-TCHR-25-12.jpeg'
)
ON CONFLICT (id) DO UPDATE SET
  id_number = EXCLUDED.id_number,
  gender = COALESCE(teacher_profiles.gender, EXCLUDED.gender),
  date_of_birth = COALESCE(teacher_profiles.date_of_birth, EXCLUDED.date_of_birth),
  profession = COALESCE(teacher_profiles.profession, EXCLUDED.profession),
  address = COALESCE(teacher_profiles.address, EXCLUDED.address),
  photo_url = COALESCE(teacher_profiles.photo_url, EXCLUDED.photo_url),
  staff_role = COALESCE(NULLIF(teacher_profiles.staff_role, ''), EXCLUDED.staff_role),
  updated_at = now();
COMMIT;

-- ✅ 12 profils importés / mis à jour.
