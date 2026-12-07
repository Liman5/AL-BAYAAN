/**
 * ============================================================
 * AL-BAYAAN — Import du personnel depuis cartes-al-bayaan
 *
 * Usage :
 *   npm run db:import-staff-cards
 *   npm run db:import-staff-cards -- --dry-run     (aucune écriture)
 *   npm run db:import-staff-cards -- --overwrite   (écrase les corrections)
 *
 * Idempotent : la clé unique est le numéro d'ID (`id_number`).
 * Un second passage ne crée aucun doublon : il complète les champs
 * manquants (ou tout, avec --overwrite).
 *
 * Les photos sont copiées dans `data/staff-photos/` (stockage de la
 * plateforme) et servies par /api/staff-cards/photo/<fichier>.
 * ============================================================
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { createClient } = require('@supabase/supabase-js');

const ROOT = process.cwd();
const SOURCE_JSON = path.join(ROOT, 'data', 'staff-cards', 'teachers.json');
const PHOTO_SEED_DIR = path.join(ROOT, 'data', 'staff-cards', 'photos');
const PHOTO_DIR = path.join(ROOT, 'data', 'staff-photos');
const MIGRATION_FILE = path.join(ROOT, 'prisma', 'sql', '32-staff-id-cards.sql');

const args = process.argv.slice(2);
const DRY_RUN = args.includes('--dry-run');
const OVERWRITE = args.includes('--overwrite');

function loadEnv() {
  const envFile = path.join(ROOT, '.env.local');
  if (!fs.existsSync(envFile)) return;
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^([A-Za-z0-9_]+)=(.*)$/);
    if (match && !process.env[match[1]]) {
      process.env[match[1]] = match[2].replace(/^"(.*)"$/, '$1');
    }
  }
}

function slugify(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** « 01/01/2000 » → « 2000-01-01 » (null si invalide). */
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

/** « Male » → « M », « Female » → « F ». */
function mapGender(value) {
  const raw = String(value || '').trim().toLowerCase();
  if (raw === 'male' || raw === 'm' || raw === 'masculin') return 'M';
  if (raw === 'female' || raw === 'f' || raw === 'féminin' || raw === 'feminin') return 'F';
  return null;
}

function mapRole(value) {
  return String(value || '').trim().toLowerCase() === 'headmaster' ? 'headmaster' : 'teacher';
}

function sha256File(file) {
  try {
    return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 16);
  } catch {
    return null;
  }
}

function isEmpty(value) {
  if (value === null || value === undefined) return true;
  if (typeof value === 'string') return value.trim() === '';
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

/** Applique la migration 32 si DATABASE_URL est disponible. */
async function applyMigration() {
  if (!process.env.DATABASE_URL) return false;
  const { Client } = require('pg');
  const connectionString = process.env.DATABASE_URL.replace(/([?&])sslmode=[^&]*/i, '$1').replace(
    /[?&]$/,
    '',
  );
  const client = new Client({ connectionString, ssl: { rejectUnauthorized: false } });
  await client.connect();
  await client.query(fs.readFileSync(MIGRATION_FILE, 'utf8'));
  await client.query("NOTIFY pgrst, 'reload schema'");
  await client.end();
  return true;
}

async function checkCardColumns(supabase) {
  const { error } = await supabase
    .from('teacher_profiles')
    .select('id_number, date_of_birth, profession, address, staff_role, photo_url')
    .limit(1);
  return { ok: !error, message: error?.message || null };
}

/** Copie les photos fournies dans le stockage de la plateforme. */
function syncPhotos(people) {
  if (!fs.existsSync(PHOTO_DIR)) fs.mkdirSync(PHOTO_DIR, { recursive: true });
  const rows = [];

  for (const person of people) {
    const basename = path.basename(String(person.photo || ''));
    const target = path.join(PHOTO_DIR, basename);
    const seed = path.join(PHOTO_SEED_DIR, basename);

    let status;
    if (fs.existsSync(target)) {
      status = 'déjà présent';
    } else if (fs.existsSync(seed)) {
      if (!DRY_RUN) fs.copyFileSync(seed, target);
      status = DRY_RUN ? 'à copier' : 'copié';
    } else {
      status = 'MANQUANT';
    }

    rows.push({
      idNumber: person.id_number,
      basename,
      status,
      available: fs.existsSync(target) || fs.existsSync(seed),
    });
  }

  return rows;
}

/** Contrôles de cohérence sur les données sources (aucune correction). */
function analyseSource(people) {
  const anomalies = [];
  const photosByHash = new Map();

  for (const person of people) {
    const id = person.id_number || '(sans numéro)';
    const basename = path.basename(String(person.photo || ''));
    const file = fs.existsSync(path.join(PHOTO_DIR, basename))
      ? path.join(PHOTO_DIR, basename)
      : path.join(PHOTO_SEED_DIR, basename);
    const hash = sha256File(file);

    if (hash) {
      if (!photosByHash.has(hash)) photosByHash.set(hash, []);
      photosByHash.get(hash).push(id);
    }

    if (!parseDob(person.dob)) {
      anomalies.push(`${id} : date de naissance illisible « ${person.dob} »`);
    } else if (/^0?1\/0?1\//.test(String(person.dob).trim())) {
      anomalies.push(`${id} : date de naissance au 1er janvier (valeur probablement provisoire)`);
    }

    if (!person.mobile) anomalies.push(`${id} : téléphone absent`);
    if (!person.address) anomalies.push(`${id} : adresse absente`);
    if (!person.profession) anomalies.push(`${id} : profession absente`);
    if (!person.email) anomalies.push(`${id} : e-mail absent de la source`);

    const profession = String(person.profession || '');
    if (/\s{2,}/.test(profession)) {
      anomalies.push(`${id} : double espace dans la profession « ${profession} »`);
    }
    if (/eacher\b/.test(profession) && !/Teacher/.test(profession)) {
      anomalies.push(`${id} : faute de frappe probable dans « ${profession} »`);
    }

    const address = String(person.address || '');
    if (address.includes('\\')) {
      anomalies.push(`${id} : adresse contenant des barres obliques inverses « ${address} »`);
    }

    const mobile = String(person.mobile || '');
    if (mobile && !mobile.startsWith('+')) {
      anomalies.push(`${id} : téléphone sans indicatif international « ${mobile} »`);
    }
  }

  for (const [hash, ids] of photosByHash.entries()) {
    if (ids.length > 1) {
      anomalies.push(`photo identique (${hash}) pour : ${ids.join(', ')}`);
    }
  }

  return anomalies;
}

/** Ancien format → nouveau : `ALBYN/TCHR/25/02` → `ALBYN-TCHR-002`. */
function toNewStaffId(value) {
  const raw = String(value || '').trim();
  const match = raw.match(/^ALBYN\/TCHR\/(?:\d{2}\/)?(\d+)$/);
  if (match) return `ALBYN-TCHR-${String(Number(match[1])).padStart(3, '0')}`;
  return raw;
}

/** Valeurs cibles pour un profil (photo_box ignoré : fenêtre fixe). */
function buildTarget(person, photoUrl) {
  return {
    first_name: String(person.first_name || '').trim(),
    last_name: String(person.last_name || '').trim(),
    phone: String(person.mobile || '').trim() || null,
    gender: mapGender(person.gender),
    date_of_birth: parseDob(person.dob),
    profession: String(person.profession || '').trim() || null,
    address: String(person.address || '').trim() || null,
    staff_role: mapRole(person.role),
    photo_url: photoUrl,
  };
}

function sameValue(left, right) {
  return JSON.stringify(left ?? null) === JSON.stringify(right ?? null);
}

async function importPeople(supabase, people, schoolId) {
  const report = [];

  for (const person of people) {
    const legacyId = String(person.id_number || '').trim();
    if (!legacyId) {
      report.push({ idNumber: '(sans numéro)', action: 'ignoré', detail: 'numéro d’ID absent' });
      continue;
    }

    // Nouveau format ALBYN-TCHR-001 (l'ancien reste accepté pour la recherche).
    const idNumber = toNewStaffId(legacyId);
    const slug = slugify(idNumber);
    const basename = path.basename(String(person.photo || ''));
    const photoUrl = basename ? `/api/staff-cards/photo/${basename}` : null;
    const target = buildTarget(person, photoUrl);

    // 1. Profil déjà importé ? (clé unique = id_number)
    const selectProfile =
      'id, user_id, matricule, gender, date_of_birth, profession, address, staff_role, photo_url, ' +
      'users (first_name, last_name, phone, avatar_url)';

    const { data: byIdNumber } = await supabase
      .from('teacher_profiles')
      .select(selectProfile)
      .in('id_number', [idNumber, legacyId])
      .maybeSingle();
    let existing = byIdNumber || null;

    if (!existing) {
      const { data: byMatricule } = await supabase
        .from('teacher_profiles')
        .select(selectProfile)
        .in('matricule', [idNumber, legacyId])
        .maybeSingle();
      existing = byMatricule || null;
    }

    if (existing) {
      const profileColumns = [
        'gender',
        'date_of_birth',
        'profession',
        'address',
        'staff_role',
        'photo_url',
      ];
      const user = Array.isArray(existing.users) ? existing.users[0] : existing.users;
      const profileUpdates = {};
      const userUpdates = {};

      for (const column of profileColumns) {
        const current = existing[column];
        const next = target[column];
        const shouldWrite = OVERWRITE ? !sameValue(current, next) : isEmpty(current) && !isEmpty(next);
        if (shouldWrite) profileUpdates[column] = next;
      }

      const userColumns = [
        ['first_name', 'first_name'],
        ['last_name', 'last_name'],
        ['phone', 'phone'],
        ['avatar_url', 'photo_url'],
      ];
      for (const [userColumn, targetKey] of userColumns) {
        const current = user?.[userColumn];
        const next = target[targetKey];
        const shouldWrite = OVERWRITE ? !sameValue(current, next) : isEmpty(current) && !isEmpty(next);
        if (shouldWrite) userUpdates[userColumn] = next;
      }

      if (Object.keys(profileUpdates).length === 0 && Object.keys(userUpdates).length === 0) {
        report.push({ idNumber, action: 'inchangé', detail: 'déjà à jour' });
        continue;
      }

      if (!DRY_RUN) {
        if (Object.keys(profileUpdates).length > 0) {
          profileUpdates.updated_at = new Date().toISOString();
          const { error } = await supabase
            .from('teacher_profiles')
            .update(profileUpdates)
            .eq('id', existing.id);
          if (error) {
            report.push({ idNumber, action: 'ERREUR', detail: error.message });
            continue;
          }
        }
        if (Object.keys(userUpdates).length > 0 && existing.user_id) {
          userUpdates.updated_at = new Date().toISOString();
          const { error } = await supabase
            .from('users')
            .update(userUpdates)
            .eq('id', existing.user_id);
          if (error) {
            report.push({ idNumber, action: 'ERREUR', detail: error.message });
            continue;
          }
        }
      }

      const changed = [...Object.keys(profileUpdates), ...Object.keys(userUpdates)].filter(
        (column) => column !== 'updated_at',
      );

      report.push({
        idNumber,
        action: DRY_RUN ? 'à mettre à jour' : 'mis à jour',
        detail: changed.join(', ') || 'aucun champ',
      });
      continue;
    }

    // 2. Nouveau profil : utilisateur déterministe + profil enseignant.
    const userId = `user-${slug}`;
    const email = `${slug}@albayan.local`;

    let { data: user } = await supabase.from('users').select('id').eq('id', userId).maybeSingle();
    if (!user) {
      const { data: byEmail } = await supabase
        .from('users')
        .select('id')
        .eq('email', email)
        .maybeSingle();
      user = byEmail || null;
    }

    if (!user && !DRY_RUN) {
      const { error } = await supabase.from('users').insert({
        id: userId,
        email,
        password_hash: 'imported-no-login',
        first_name: target.first_name,
        last_name: target.last_name,
        status: 'active',
        phone: target.phone,
        avatar_url: target.photo_url,
        school_id: schoolId,
      });
      if (error) {
        report.push({ idNumber, action: 'ERREUR', detail: `users: ${error.message}` });
        continue;
      }
      user = { id: userId };
    }

    if (!DRY_RUN) {
      const { error } = await supabase.from('teacher_profiles').insert({
        id: `tp-${slug}`,
        matricule: idNumber,
        hire_date: new Date().toISOString(),
        status: 'active',
        subjects: [],
        specializations: [],
        notes: 'Importé depuis cartes-al-bayaan — informations à vérifier par l’administration.',
        user_id: (user && user.id) || userId,
        school_id: schoolId,
        id_number: idNumber,
        gender: target.gender,
        date_of_birth: target.date_of_birth,
        profession: target.profession,
        address: target.address,
        staff_role: target.staff_role,
        photo_url: target.photo_url,
      });

      if (error) {
        report.push({ idNumber, action: 'ERREUR', detail: `teacher_profiles: ${error.message}` });
        continue;
      }
    }

    report.push({
      idNumber,
      action: DRY_RUN ? 'à créer' : 'créé',
      detail: `${target.first_name} ${target.last_name} · ${email}`,
    });
  }

  return report;
}

async function main() {
  loadEnv();

  if (!fs.existsSync(SOURCE_JSON)) {
    throw new Error(`Fichier source introuvable : ${SOURCE_JSON}`);
  }

  const people = JSON.parse(fs.readFileSync(SOURCE_JSON, 'utf8'));
  console.log(
    `SOURCE=${path.relative(ROOT, SOURCE_JSON)} PERSONNES=${people.length}${DRY_RUN ? ' DRY_RUN' : ''}`,
  );

  const photos = syncPhotos(people);
  const missingPhotos = photos.filter((row) => !row.available);
  console.log(`PHOTOS=${photos.length - missingPhotos.length}/${photos.length} disponibles`);

  const anomalies = analyseSource(people);
  if (anomalies.length > 0) {
    console.log(`INCOHERENCES_DETECTEES=${anomalies.length}`);
    for (const anomaly of anomalies) console.log(` - ${anomaly}`);
    console.log('');
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error(
      'NEXT_PUBLIC_SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont requis dans .env.local.',
    );
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  if (process.env.DATABASE_URL) {
    try {
      await applyMigration();
      console.log('MIGRATION=32-staff-id-cards.sql appliquée');
    } catch (error) {
      console.log(`MIGRATION_ECHEC=${error.message}`);
    }
  } else {
    console.log('MIGRATION=non appliquée (DATABASE_URL absent)');
  }

  const columns = await checkCardColumns(supabase);
  if (!columns.ok) {
    console.error('');
    console.error('COLONNES_MANQUANTES :', columns.message);
    console.error('Exécutez d’abord : npm run db:sql prisma/sql/32-staff-id-cards.sql');
    console.error('(ou ajoutez DATABASE_URL dans .env.local puis relancez cet import)');
    process.exitCode = 1;
    return;
  }

  const { data: school } = await supabase
    .from('schools')
    .select('id, name')
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();
  const schoolId = school?.id || null;

  const report = await importPeople(supabase, people, schoolId);

  console.log('');
  for (const row of report) {
    console.log(`${String(row.action).padEnd(16)} ${row.idNumber.padEnd(18)} ${row.detail}`);
  }

  const created = report.filter((row) => row.action === 'créé' || row.action === 'à créer').length;
  const updated = report.filter(
    (row) => row.action === 'mis à jour' || row.action === 'à mettre à jour',
  ).length;
  const unchanged = report.filter((row) => row.action === 'inchangé').length;
  const errors = report.filter((row) => row.action === 'ERREUR').length;

  console.log('');
  console.log(`CREES=${created} MIS_A_JOUR=${updated} INCHANGES=${unchanged} ERREURS=${errors}`);

  if (errors > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error('ERREUR:', error.message);
  process.exitCode = 1;
});
