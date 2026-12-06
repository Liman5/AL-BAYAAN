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
-- ABDOULFATAOU MOUMOUNI SEYBOU (ALBYN/TCHR/25/02)
INSERT INTO users (id, email, password_hash, first_name, last_name, status, phone, avatar_url, school_id, created_at, updated_at)
VALUES (
  'user-albyn-tchr-25-02', 'albyn-tchr-25-02@albayan.local', 'imported-no-login',
  'ABDOULFATAOU', 'MOUMOUNI SEYBOU', 'active',
  '+228 93 56 51 46', '/api/staff-cards/photo/ALBYN-TCHR-25-02.jpeg',
  (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1), now(), now()
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO teacher_profiles (
  id, matricule, hire_date, status, subjects, specializations, notes, user_id, school_id,
  id_number, gender, date_of_birth, profession, address, staff_role, photo_url, photo_box
) VALUES (
  'tp-albyn-tchr-25-02', 'ALBYN/TCHR/25/02', now(), 'active', '{}', '{}',
  'Importé depuis cartes-al-bayaan — informations à vérifier par l’administration.',
  'user-albyn-tchr-25-02', (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1),
  'ALBYN/TCHR/25/02', 'M', DATE '2000-01-01',
  'Arabic Teacher', 'Togo\Lome\ Ablogamé',
  'teacher', '/api/staff-cards/photo/ALBYN-TCHR-25-02.jpeg', '[156.1,52.6,76.7,98.7]'::jsonb
)
ON CONFLICT (id) DO UPDATE SET
  id_number = EXCLUDED.id_number,
  gender = COALESCE(teacher_profiles.gender, EXCLUDED.gender),
  date_of_birth = COALESCE(teacher_profiles.date_of_birth, EXCLUDED.date_of_birth),
  profession = COALESCE(teacher_profiles.profession, EXCLUDED.profession),
  address = COALESCE(teacher_profiles.address, EXCLUDED.address),
  photo_url = COALESCE(teacher_profiles.photo_url, EXCLUDED.photo_url),
  photo_box = COALESCE(teacher_profiles.photo_box, EXCLUDED.photo_box),
  staff_role = COALESCE(NULLIF(teacher_profiles.staff_role, ''), EXCLUDED.staff_role),
  updated_at = now();

-- SEIDOU LIMAN (ALBYN/TCHR/25/01)
INSERT INTO users (id, email, password_hash, first_name, last_name, status, phone, avatar_url, school_id, created_at, updated_at)
VALUES (
  'user-albyn-tchr-25-01', 'albyn-tchr-25-01@albayan.local', 'imported-no-login',
  'SEIDOU', 'LIMAN', 'active',
  '+228 71 78 36 23', '/api/staff-cards/photo/ALBYN-TCHR-25-01.jpeg',
  (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1), now(), now()
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO teacher_profiles (
  id, matricule, hire_date, status, subjects, specializations, notes, user_id, school_id,
  id_number, gender, date_of_birth, profession, address, staff_role, photo_url, photo_box
) VALUES (
  'tp-albyn-tchr-25-01', 'ALBYN/TCHR/25/01', now(), 'active', '{}', '{}',
  'Importé depuis cartes-al-bayaan — informations à vérifier par l’administration.',
  'user-albyn-tchr-25-01', (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1),
  'ALBYN/TCHR/25/01', 'M', DATE '2002-12-28',
  'Headmaster', 'Togo\ Adetikopé',
  'headmaster', '/api/staff-cards/photo/ALBYN-TCHR-25-01.jpeg', '[156.3,52.1,68.3,85.6]'::jsonb
)
ON CONFLICT (id) DO UPDATE SET
  id_number = EXCLUDED.id_number,
  gender = COALESCE(teacher_profiles.gender, EXCLUDED.gender),
  date_of_birth = COALESCE(teacher_profiles.date_of_birth, EXCLUDED.date_of_birth),
  profession = COALESCE(teacher_profiles.profession, EXCLUDED.profession),
  address = COALESCE(teacher_profiles.address, EXCLUDED.address),
  photo_url = COALESCE(teacher_profiles.photo_url, EXCLUDED.photo_url),
  photo_box = COALESCE(teacher_profiles.photo_box, EXCLUDED.photo_box),
  staff_role = COALESCE(NULLIF(teacher_profiles.staff_role, ''), EXCLUDED.staff_role),
  updated_at = now();

-- TCHEDRE KAMALOU N'DINE (ALBYN/TCHR/25/03)
INSERT INTO users (id, email, password_hash, first_name, last_name, status, phone, avatar_url, school_id, created_at, updated_at)
VALUES (
  'user-albyn-tchr-25-03', 'albyn-tchr-25-03@albayan.local', 'imported-no-login',
  'TCHEDRE', 'KAMALOU N''DINE', 'active',
  '+228 92 91 57 86', '/api/staff-cards/photo/ALBYN-TCHR-25-03.jpeg',
  (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1), now(), now()
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO teacher_profiles (
  id, matricule, hire_date, status, subjects, specializations, notes, user_id, school_id,
  id_number, gender, date_of_birth, profession, address, staff_role, photo_url, photo_box
) VALUES (
  'tp-albyn-tchr-25-03', 'ALBYN/TCHR/25/03', now(), 'active', '{}', '{}',
  'Importé depuis cartes-al-bayaan — informations à vérifier par l’administration.',
  'user-albyn-tchr-25-03', (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1),
  'ALBYN/TCHR/25/03', 'M', DATE '1995-12-23',
  'Arabic/French  Teacher', 'Attiégou',
  'teacher', '/api/staff-cards/photo/ALBYN-TCHR-25-03.jpeg', '[152.9,53.8,71.7,87.2]'::jsonb
)
ON CONFLICT (id) DO UPDATE SET
  id_number = EXCLUDED.id_number,
  gender = COALESCE(teacher_profiles.gender, EXCLUDED.gender),
  date_of_birth = COALESCE(teacher_profiles.date_of_birth, EXCLUDED.date_of_birth),
  profession = COALESCE(teacher_profiles.profession, EXCLUDED.profession),
  address = COALESCE(teacher_profiles.address, EXCLUDED.address),
  photo_url = COALESCE(teacher_profiles.photo_url, EXCLUDED.photo_url),
  photo_box = COALESCE(teacher_profiles.photo_box, EXCLUDED.photo_box),
  staff_role = COALESCE(NULLIF(teacher_profiles.staff_role, ''), EXCLUDED.staff_role),
  updated_at = now();

-- HAMZA BINKAGNI (ALBYN/TCHR/25/04)
INSERT INTO users (id, email, password_hash, first_name, last_name, status, phone, avatar_url, school_id, created_at, updated_at)
VALUES (
  'user-albyn-tchr-25-04', 'albyn-tchr-25-04@albayan.local', 'imported-no-login',
  'HAMZA', 'BINKAGNI', 'active',
  '+228 93 99 32 20', '/api/staff-cards/photo/ALBYN-TCHR-25-04.jpeg',
  (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1), now(), now()
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO teacher_profiles (
  id, matricule, hire_date, status, subjects, specializations, notes, user_id, school_id,
  id_number, gender, date_of_birth, profession, address, staff_role, photo_url, photo_box
) VALUES (
  'tp-albyn-tchr-25-04', 'ALBYN/TCHR/25/04', now(), 'active', '{}', '{}',
  'Importé depuis cartes-al-bayaan — informations à vérifier par l’administration.',
  'user-albyn-tchr-25-04', (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1),
  'ALBYN/TCHR/25/04', 'M', DATE '1992-11-23',
  'Arabic Teacher', 'Kodjoviakopé',
  'teacher', '/api/staff-cards/photo/ALBYN-TCHR-25-04.jpeg', '[156.3,52.2,68.3,91.5]'::jsonb
)
ON CONFLICT (id) DO UPDATE SET
  id_number = EXCLUDED.id_number,
  gender = COALESCE(teacher_profiles.gender, EXCLUDED.gender),
  date_of_birth = COALESCE(teacher_profiles.date_of_birth, EXCLUDED.date_of_birth),
  profession = COALESCE(teacher_profiles.profession, EXCLUDED.profession),
  address = COALESCE(teacher_profiles.address, EXCLUDED.address),
  photo_url = COALESCE(teacher_profiles.photo_url, EXCLUDED.photo_url),
  photo_box = COALESCE(teacher_profiles.photo_box, EXCLUDED.photo_box),
  staff_role = COALESCE(NULLIF(teacher_profiles.staff_role, ''), EXCLUDED.staff_role),
  updated_at = now();

-- ISSA SADOU (ALBYN/TCHR/25/05)
INSERT INTO users (id, email, password_hash, first_name, last_name, status, phone, avatar_url, school_id, created_at, updated_at)
VALUES (
  'user-albyn-tchr-25-05', 'albyn-tchr-25-05@albayan.local', 'imported-no-login',
  'ISSA', 'SADOU', 'active',
  '+228 70 39 31 01', '/api/staff-cards/photo/ALBYN-TCHR-25-05.jpeg',
  (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1), now(), now()
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO teacher_profiles (
  id, matricule, hire_date, status, subjects, specializations, notes, user_id, school_id,
  id_number, gender, date_of_birth, profession, address, staff_role, photo_url, photo_box
) VALUES (
  'tp-albyn-tchr-25-05', 'ALBYN/TCHR/25/05', now(), 'active', '{}', '{}',
  'Importé depuis cartes-al-bayaan — informations à vérifier par l’administration.',
  'user-albyn-tchr-25-05', (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1),
  'ALBYN/TCHR/25/05', 'M', DATE '2001-05-25',
  'Arabic Teacher', 'Aflaou-Duta',
  'teacher', '/api/staff-cards/photo/ALBYN-TCHR-25-05.jpeg', '[156.3,52.8,68.3,83.7]'::jsonb
)
ON CONFLICT (id) DO UPDATE SET
  id_number = EXCLUDED.id_number,
  gender = COALESCE(teacher_profiles.gender, EXCLUDED.gender),
  date_of_birth = COALESCE(teacher_profiles.date_of_birth, EXCLUDED.date_of_birth),
  profession = COALESCE(teacher_profiles.profession, EXCLUDED.profession),
  address = COALESCE(teacher_profiles.address, EXCLUDED.address),
  photo_url = COALESCE(teacher_profiles.photo_url, EXCLUDED.photo_url),
  photo_box = COALESCE(teacher_profiles.photo_box, EXCLUDED.photo_box),
  staff_role = COALESCE(NULLIF(teacher_profiles.staff_role, ''), EXCLUDED.staff_role),
  updated_at = now();

-- ATOPANI BETTA (ALBYN/TCHR/25/06)
INSERT INTO users (id, email, password_hash, first_name, last_name, status, phone, avatar_url, school_id, created_at, updated_at)
VALUES (
  'user-albyn-tchr-25-06', 'albyn-tchr-25-06@albayan.local', 'imported-no-login',
  'ATOPANI', 'BETTA', 'active',
  '0592638178', '/api/staff-cards/photo/ALBYN-TCHR-25-06.jpeg',
  (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1), now(), now()
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO teacher_profiles (
  id, matricule, hire_date, status, subjects, specializations, notes, user_id, school_id,
  id_number, gender, date_of_birth, profession, address, staff_role, photo_url, photo_box
) VALUES (
  'tp-albyn-tchr-25-06', 'ALBYN/TCHR/25/06', now(), 'active', '{}', '{}',
  'Importé depuis cartes-al-bayaan — informations à vérifier par l’administration.',
  'user-albyn-tchr-25-06', (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1),
  'ALBYN/TCHR/25/06', 'F', DATE '2000-10-20',
  'English eacher', 'Demadikofe',
  'teacher', '/api/staff-cards/photo/ALBYN-TCHR-25-06.jpeg', '[95.2,54.2,190.4,74.1]'::jsonb
)
ON CONFLICT (id) DO UPDATE SET
  id_number = EXCLUDED.id_number,
  gender = COALESCE(teacher_profiles.gender, EXCLUDED.gender),
  date_of_birth = COALESCE(teacher_profiles.date_of_birth, EXCLUDED.date_of_birth),
  profession = COALESCE(teacher_profiles.profession, EXCLUDED.profession),
  address = COALESCE(teacher_profiles.address, EXCLUDED.address),
  photo_url = COALESCE(teacher_profiles.photo_url, EXCLUDED.photo_url),
  photo_box = COALESCE(teacher_profiles.photo_box, EXCLUDED.photo_box),
  staff_role = COALESCE(NULLIF(teacher_profiles.staff_role, ''), EXCLUDED.staff_role),
  updated_at = now();

-- IBRAHIM AMEDENUDI (ALBYN/TCHR/25/07)
INSERT INTO users (id, email, password_hash, first_name, last_name, status, phone, avatar_url, school_id, created_at, updated_at)
VALUES (
  'user-albyn-tchr-25-07', 'albyn-tchr-25-07@albayan.local', 'imported-no-login',
  'IBRAHIM', 'AMEDENUDI', 'active',
  '+233245773844', '/api/staff-cards/photo/ALBYN-TCHR-25-07.jpeg',
  (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1), now(), now()
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO teacher_profiles (
  id, matricule, hire_date, status, subjects, specializations, notes, user_id, school_id,
  id_number, gender, date_of_birth, profession, address, staff_role, photo_url, photo_box
) VALUES (
  'tp-albyn-tchr-25-07', 'ALBYN/TCHR/25/07', now(), 'active', '{}', '{}',
  'Importé depuis cartes-al-bayaan — informations à vérifier par l’administration.',
  'user-albyn-tchr-25-07', (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1),
  'ALBYN/TCHR/25/07', 'M', DATE '1998-10-08',
  'English Teacher', 'Aflao - Beat 9',
  'teacher', '/api/staff-cards/photo/ALBYN-TCHR-25-07.jpeg', '[156.3,51.8,68.3,88.3]'::jsonb
)
ON CONFLICT (id) DO UPDATE SET
  id_number = EXCLUDED.id_number,
  gender = COALESCE(teacher_profiles.gender, EXCLUDED.gender),
  date_of_birth = COALESCE(teacher_profiles.date_of_birth, EXCLUDED.date_of_birth),
  profession = COALESCE(teacher_profiles.profession, EXCLUDED.profession),
  address = COALESCE(teacher_profiles.address, EXCLUDED.address),
  photo_url = COALESCE(teacher_profiles.photo_url, EXCLUDED.photo_url),
  photo_box = COALESCE(teacher_profiles.photo_box, EXCLUDED.photo_box),
  staff_role = COALESCE(NULLIF(teacher_profiles.staff_role, ''), EXCLUDED.staff_role),
  updated_at = now();

-- RUKAYA ABDULHAMID (ALBYN/TCHR/25/08)
INSERT INTO users (id, email, password_hash, first_name, last_name, status, phone, avatar_url, school_id, created_at, updated_at)
VALUES (
  'user-albyn-tchr-25-08', 'albyn-tchr-25-08@albayan.local', 'imported-no-login',
  'RUKAYA', 'ABDULHAMID', 'active',
  '+228 90 75 67 96', '/api/staff-cards/photo/ALBYN-TCHR-25-08.jpeg',
  (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1), now(), now()
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO teacher_profiles (
  id, matricule, hire_date, status, subjects, specializations, notes, user_id, school_id,
  id_number, gender, date_of_birth, profession, address, staff_role, photo_url, photo_box
) VALUES (
  'tp-albyn-tchr-25-08', 'ALBYN/TCHR/25/08', now(), 'active', '{}', '{}',
  'Importé depuis cartes-al-bayaan — informations à vérifier par l’administration.',
  'user-albyn-tchr-25-08', (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1),
  'ALBYN/TCHR/25/08', 'F', DATE '1992-01-01',
  'Arabic Teacher', 'Aflao-Duta',
  'teacher', '/api/staff-cards/photo/ALBYN-TCHR-25-08.jpeg', '[156.3,49.8,68.3,93.6]'::jsonb
)
ON CONFLICT (id) DO UPDATE SET
  id_number = EXCLUDED.id_number,
  gender = COALESCE(teacher_profiles.gender, EXCLUDED.gender),
  date_of_birth = COALESCE(teacher_profiles.date_of_birth, EXCLUDED.date_of_birth),
  profession = COALESCE(teacher_profiles.profession, EXCLUDED.profession),
  address = COALESCE(teacher_profiles.address, EXCLUDED.address),
  photo_url = COALESCE(teacher_profiles.photo_url, EXCLUDED.photo_url),
  photo_box = COALESCE(teacher_profiles.photo_box, EXCLUDED.photo_box),
  staff_role = COALESCE(NULLIF(teacher_profiles.staff_role, ''), EXCLUDED.staff_role),
  updated_at = now();

-- SIGGINI MAWUENA VICTOIRE (ALBYN/TCHR/25/09)
INSERT INTO users (id, email, password_hash, first_name, last_name, status, phone, avatar_url, school_id, created_at, updated_at)
VALUES (
  'user-albyn-tchr-25-09', 'albyn-tchr-25-09@albayan.local', 'imported-no-login',
  'SIGGINI', 'MAWUENA VICTOIRE', 'active',
  '+228 91 33 83 01', '/api/staff-cards/photo/ALBYN-TCHR-25-09.jpeg',
  (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1), now(), now()
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO teacher_profiles (
  id, matricule, hire_date, status, subjects, specializations, notes, user_id, school_id,
  id_number, gender, date_of_birth, profession, address, staff_role, photo_url, photo_box
) VALUES (
  'tp-albyn-tchr-25-09', 'ALBYN/TCHR/25/09', now(), 'active', '{}', '{}',
  'Importé depuis cartes-al-bayaan — informations à vérifier par l’administration.',
  'user-albyn-tchr-25-09', (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1),
  'ALBYN/TCHR/25/09', 'F', DATE '1992-12-31',
  'French Teacher', 'Togo\Akato',
  'teacher', '/api/staff-cards/photo/ALBYN-TCHR-25-09.jpeg', '[95.2,54.2,190.4,74.1]'::jsonb
)
ON CONFLICT (id) DO UPDATE SET
  id_number = EXCLUDED.id_number,
  gender = COALESCE(teacher_profiles.gender, EXCLUDED.gender),
  date_of_birth = COALESCE(teacher_profiles.date_of_birth, EXCLUDED.date_of_birth),
  profession = COALESCE(teacher_profiles.profession, EXCLUDED.profession),
  address = COALESCE(teacher_profiles.address, EXCLUDED.address),
  photo_url = COALESCE(teacher_profiles.photo_url, EXCLUDED.photo_url),
  photo_box = COALESCE(teacher_profiles.photo_box, EXCLUDED.photo_box),
  staff_role = COALESCE(NULLIF(teacher_profiles.staff_role, ''), EXCLUDED.staff_role),
  updated_at = now();

-- ALHASSAN MOHAMMED (ALBYN/TCHR/25/10)
INSERT INTO users (id, email, password_hash, first_name, last_name, status, phone, avatar_url, school_id, created_at, updated_at)
VALUES (
  'user-albyn-tchr-25-10', 'albyn-tchr-25-10@albayan.local', 'imported-no-login',
  'ALHASSAN', 'MOHAMMED', 'active',
  '0540363057', '/api/staff-cards/photo/ALBYN-TCHR-25-10.png',
  (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1), now(), now()
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO teacher_profiles (
  id, matricule, hire_date, status, subjects, specializations, notes, user_id, school_id,
  id_number, gender, date_of_birth, profession, address, staff_role, photo_url, photo_box
) VALUES (
  'tp-albyn-tchr-25-10', 'ALBYN/TCHR/25/10', now(), 'active', '{}', '{}',
  'Importé depuis cartes-al-bayaan — informations à vérifier par l’administration.',
  'user-albyn-tchr-25-10', (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1),
  'ALBYN/TCHR/25/10', 'M', DATE '1994-01-01',
  'English Teacher', 'Aflao-Ziorme',
  'teacher', '/api/staff-cards/photo/ALBYN-TCHR-25-10.png', '[138.1,43.9,107.8,109.6]'::jsonb
)
ON CONFLICT (id) DO UPDATE SET
  id_number = EXCLUDED.id_number,
  gender = COALESCE(teacher_profiles.gender, EXCLUDED.gender),
  date_of_birth = COALESCE(teacher_profiles.date_of_birth, EXCLUDED.date_of_birth),
  profession = COALESCE(teacher_profiles.profession, EXCLUDED.profession),
  address = COALESCE(teacher_profiles.address, EXCLUDED.address),
  photo_url = COALESCE(teacher_profiles.photo_url, EXCLUDED.photo_url),
  photo_box = COALESCE(teacher_profiles.photo_box, EXCLUDED.photo_box),
  staff_role = COALESCE(NULLIF(teacher_profiles.staff_role, ''), EXCLUDED.staff_role),
  updated_at = now();

-- K.EMMANUEL DEGBE (ALBYN/TCHR/25/11)
INSERT INTO users (id, email, password_hash, first_name, last_name, status, phone, avatar_url, school_id, created_at, updated_at)
VALUES (
  'user-albyn-tchr-25-11', 'albyn-tchr-25-11@albayan.local', 'imported-no-login',
  'K.EMMANUEL', 'DEGBE', 'active',
  '+228 71 57 14 40', '/api/staff-cards/photo/ALBYN-TCHR-25-11.jpeg',
  (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1), now(), now()
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO teacher_profiles (
  id, matricule, hire_date, status, subjects, specializations, notes, user_id, school_id,
  id_number, gender, date_of_birth, profession, address, staff_role, photo_url, photo_box
) VALUES (
  'tp-albyn-tchr-25-11', 'ALBYN/TCHR/25/11', now(), 'active', '{}', '{}',
  'Importé depuis cartes-al-bayaan — informations à vérifier par l’administration.',
  'user-albyn-tchr-25-11', (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1),
  'ALBYN/TCHR/25/11', 'M', DATE '1994-03-18',
  'French Teacher', 'Djagblé',
  'teacher', '/api/staff-cards/photo/ALBYN-TCHR-25-11.jpeg', '[156.6,45.3,67.6,95.6]'::jsonb
)
ON CONFLICT (id) DO UPDATE SET
  id_number = EXCLUDED.id_number,
  gender = COALESCE(teacher_profiles.gender, EXCLUDED.gender),
  date_of_birth = COALESCE(teacher_profiles.date_of_birth, EXCLUDED.date_of_birth),
  profession = COALESCE(teacher_profiles.profession, EXCLUDED.profession),
  address = COALESCE(teacher_profiles.address, EXCLUDED.address),
  photo_url = COALESCE(teacher_profiles.photo_url, EXCLUDED.photo_url),
  photo_box = COALESCE(teacher_profiles.photo_box, EXCLUDED.photo_box),
  staff_role = COALESCE(NULLIF(teacher_profiles.staff_role, ''), EXCLUDED.staff_role),
  updated_at = now();

-- KOMLAN DEGBE (ALBYN/TCHR/25/12)
INSERT INTO users (id, email, password_hash, first_name, last_name, status, phone, avatar_url, school_id, created_at, updated_at)
VALUES (
  'user-albyn-tchr-25-12', 'albyn-tchr-25-12@albayan.local', 'imported-no-login',
  'KOMLAN', 'DEGBE', 'active',
  '+228 91 03 34 04', '/api/staff-cards/photo/ALBYN-TCHR-25-12.jpeg',
  (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1), now(), now()
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO teacher_profiles (
  id, matricule, hire_date, status, subjects, specializations, notes, user_id, school_id,
  id_number, gender, date_of_birth, profession, address, staff_role, photo_url, photo_box
) VALUES (
  'tp-albyn-tchr-25-12', 'ALBYN/TCHR/25/12', now(), 'active', '{}', '{}',
  'Importé depuis cartes-al-bayaan — informations à vérifier par l’administration.',
  'user-albyn-tchr-25-12', (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1),
  'ALBYN/TCHR/25/12', 'M', DATE '1994-08-07',
  'French Teacher', 'Adidogomé',
  'teacher', '/api/staff-cards/photo/ALBYN-TCHR-25-12.jpeg', '[156.6,46.5,67.6,93.2]'::jsonb
)
ON CONFLICT (id) DO UPDATE SET
  id_number = EXCLUDED.id_number,
  gender = COALESCE(teacher_profiles.gender, EXCLUDED.gender),
  date_of_birth = COALESCE(teacher_profiles.date_of_birth, EXCLUDED.date_of_birth),
  profession = COALESCE(teacher_profiles.profession, EXCLUDED.profession),
  address = COALESCE(teacher_profiles.address, EXCLUDED.address),
  photo_url = COALESCE(teacher_profiles.photo_url, EXCLUDED.photo_url),
  photo_box = COALESCE(teacher_profiles.photo_box, EXCLUDED.photo_box),
  staff_role = COALESCE(NULLIF(teacher_profiles.staff_role, ''), EXCLUDED.staff_role),
  updated_at = now();
COMMIT;

-- ✅ 12 profils importés / mis à jour.
