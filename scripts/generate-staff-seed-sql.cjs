/**
 * ============================================================
 * AL-BAYAAN — Génère prisma/sql/33-seed-staff-id-cards.sql
 *
 * Le fichier produit reproduit exactement ce que fait
 * scripts/import-staff-cards.cjs, mais en SQL pur : il peut être
 * collé dans l'éditeur SQL Supabase (ou exécuté avec
 * `npm run db:sql prisma/sql/33-seed-staff-id-cards.sql`).
 *
 * Idempotent : la clé est le numéro d'ID (`id_number`), les
 * identifiants sont déterministes (user-<slug>, tp-<slug>).
 *
 * Usage : npm run db:staff-cards-sql
 * ============================================================
 */
const fs = require('fs');
const path = require('path');

const ROOT = process.cwd();
const SOURCE_JSON = path.join(ROOT, 'data', 'staff-cards', 'teachers.json');
const TARGET_SQL = path.join(ROOT, 'prisma', 'sql', '33-seed-staff-id-cards.sql');

function slugify(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function parseDob(value) {
  const match = String(value || '')
    .trim()
    .match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!match) return null;
  const [, day, month, year] = match;
  const iso = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  if (date.getUTCDate() !== Number(day) || date.getUTCMonth() + 1 !== Number(month)) return null;
  return iso;
}

function mapGender(value) {
  const raw = String(value || '').trim().toLowerCase();
  if (raw === 'male' || raw === 'm' || raw === 'masculin') return 'M';
  if (raw === 'female' || raw === 'f' || raw === 'féminin' || raw === 'feminin') return 'F';
  return null;
}

function mapRole(value) {
  return String(value || '').trim().toLowerCase() === 'headmaster' ? 'headmaster' : 'teacher';
}

function quote(value) {
  if (value === null || value === undefined || value === '') return 'NULL';
  return `'${String(value).replace(/'/g, "''")}'`;
}

/** Ancien format → nouveau : `ALBYN/TCHR/25/02` → `ALBYN-TCHR-002`. */
function toNewStaffId(value) {
  const raw = String(value || '').trim();
  const match = raw.match(/^ALBYN\/TCHR\/(?:\d{2}\/)?(\d+)$/);
  if (match) return `ALBYN-TCHR-${String(Number(match[1])).padStart(3, '0')}`;
  return raw;
}

function main() {
  const people = JSON.parse(fs.readFileSync(SOURCE_JSON, 'utf8'));

  const blocks = people.map((person) => {
    const legacyId = String(person.id_number || '').trim();
    const idNumber = toNewStaffId(legacyId);
    const slug = slugify(idNumber);
    const userId = `user-${slug}`;
    const profileId = `tp-${slug}`;
    const email = `${slug}@albayan.local`;
    const basename = path.basename(String(person.photo || ''));
    const photoUrl = basename ? `/api/staff-cards/photo/${basename}` : null;
    const dob = parseDob(person.dob);
    const gender = mapGender(person.gender);

    return [
      `-- ${person.first_name} ${person.last_name} (${idNumber})`,
      `INSERT INTO users (id, email, password_hash, first_name, last_name, status, phone, avatar_url, school_id, created_at, updated_at)`,
      `VALUES (`,
      `  ${quote(userId)}, ${quote(email)}, 'imported-no-login',`,
      `  ${quote(String(person.first_name || '').trim())}, ${quote(String(person.last_name || '').trim())}, 'active',`,
      `  ${quote(String(person.mobile || '').trim())}, ${quote(photoUrl)},`,
      `  (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1), now(), now()`,
      `)`,
      `ON CONFLICT (id) DO NOTHING;`,
      ``,
      `INSERT INTO teacher_profiles (`,
      `  id, matricule, hire_date, status, subjects, specializations, notes, user_id, school_id,`,
      `  id_number, gender, date_of_birth, profession, address, staff_role, photo_url`,
      `) VALUES (`,
      `  ${quote(profileId)}, ${quote(idNumber)}, now(), 'active', '{}', '{}',`,
      `  'Importé depuis cartes-al-bayaan — informations à vérifier par l’administration.',`,
      `  ${quote(userId)}, (SELECT id FROM schools ORDER BY created_at ASC LIMIT 1),`,
      `  ${quote(idNumber)}, ${quote(gender)}, ${dob ? `DATE ${quote(dob)}` : 'NULL'},`,
      `  ${quote(String(person.profession || '').trim())}, ${quote(String(person.address || '').trim())},`,
      `  ${quote(mapRole(person.role))}, ${quote(photoUrl)}`,
      `)`,
      `ON CONFLICT (id) DO UPDATE SET`,
      `  id_number = EXCLUDED.id_number,`,
      `  gender = COALESCE(teacher_profiles.gender, EXCLUDED.gender),`,
      `  date_of_birth = COALESCE(teacher_profiles.date_of_birth, EXCLUDED.date_of_birth),`,
      `  profession = COALESCE(teacher_profiles.profession, EXCLUDED.profession),`,
      `  address = COALESCE(teacher_profiles.address, EXCLUDED.address),`,
      `  photo_url = COALESCE(teacher_profiles.photo_url, EXCLUDED.photo_url),`,
      `  staff_role = COALESCE(NULLIF(teacher_profiles.staff_role, ''), EXCLUDED.staff_role),`,
      `  updated_at = now();`,
      ``,
    ].join('\n');
  });

  const header = [
    '-- ============================================================',
    '-- AL-BAYAAN — 33. Import du personnel (cartes d’identité)',
    '--',
    '-- Fichier GÉNÉRÉ par scripts/generate-staff-seed-sql.cjs',
    '-- à partir de data/staff-cards/teachers.json (12 personnes).',
    '--',
    '-- À exécuter APRÈS prisma/sql/32-staff-id-cards.sql.',
    '-- Rejouable : la clé unique est le numéro d’ID (`id_number`).',
    '-- Les informations restent modifiables dans l’administration.',
    '-- ============================================================',
    '',
    '-- Photos : copier les fichiers dans data/staff-photos/ (déjà fait).',
    '-- Polices et fonds : public/fonts et public/staff-cards/templates.',
    '',
    'BEGIN;',
    '',
  ].join('\n');

  const footer = ['COMMIT;', '', "-- ✅ 12 profils importés / mis à jour.", ''].join('\n');

  fs.writeFileSync(TARGET_SQL, header + blocks.join('\n') + footer, 'utf8');
  console.log(`SQL_GENERE=${path.relative(ROOT, TARGET_SQL)} PERSONNES=${people.length}`);
}

main();
