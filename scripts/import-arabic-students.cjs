/**
 * ============================================================
 * AL-BAYAAN — Import des élèves de la SECTION ARABE
 *
 * Source : data/students-arabic/eleves_section_arabe.csv
 *
 * Usage :
 *   npm run db:import-arabic-students               (simulation, aucune écriture)
 *   npm run db:import-arabic-students -- --apply    (écriture réelle)
 *   npm run db:import-arabic-students -- --dry-run  (simulation explicite)
 *
 * Ce que fait le script :
 *   1. crée les classes de la section arabe (Classe 1 → 6 + collège)
 *      et les rattache à la section « arabe » (migration 36) ;
 *   2. crée / met à jour chaque élève :
 *        - prénom + nom en ARABE      → users.first_name_ar / last_name_ar
 *        - prénom + nom PHONÉTIQUE    → users.first_name / last_name
 *        - remarque d'import          → students.notes
 *        - numéro de liste d'origine  → students.list_number
 *      et l'inscrit dans sa classe pour l'année active ;
 *   3. IGNORE les lignes « À confirmer » (non confirmées) ;
 *   4. IMPORTE les lignes « à vérifier » en conservant la remarque ;
 *   5. ne génère NI matricule, NI QR, NI carte (étape suivante).
 *
 * Idempotence : la clé est `students.import_key`
 *   = « arabic-2026 | <classe> | <nom complet arabe normalisé> »
 * (+ « | n° <numéro> » si deux élèves ont exactement le même nom
 *  complet dans la même classe, comme محمد إسحاق 1 et 2).
 * Un second passage met à jour au lieu de dupliquer.
 *
 * Prérequis : prisma/sql/37-arabic-students.sql (puis 36-sections.sql
 * pour le rattachement de section, facultatif mais recommandé).
 * ============================================================
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { createClient } = require('@supabase/supabase-js');

const ROOT = process.cwd();
const CSV_FILE = path.join(ROOT, 'data', 'students-arabic', 'eleves_section_arabe.csv');
const MIGRATION_FILE = path.join(ROOT, 'prisma', 'sql', '37-arabic-students.sql');

const IMPORT_TAG = 'arabic-2026';
const SECTION_CODE = 'arabic';
const PASSWORD_HASH = 'imported-no-login';

const args = process.argv.slice(2);
const DRY_RUN = !args.includes('--apply') || args.includes('--dry-run');
/**
 * Un trigger PostgreSQL (`trg_set_student_matricule`, migration 19) remplit
 * `students.matricule` à l'INSERT quand elle est vide. Cet import ne doit
 * générer AUCUNE matricule : on la remet à NULL juste après la création.
 * (`--keep-matricule` conserve la matricule auto-générée.)
 */
const CLEAR_MATRICULE = !args.includes('--keep-matricule');
/**
 * `--only-missing` : n'ajoute QUE les élèves absents de la base et ne
 * touche jamais aux fiches existantes. À utiliser après avoir corrigé des
 * noms/phonétiques dans l'interface, pour qu'un ré-import ne les écrase pas.
 */
const ONLY_MISSING = args.includes('--only-missing');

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

/** Lecteur CSV (guillemets, virgules, retours à la ligne). */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const source = text.replace(/^\uFEFF/, '');

  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"') {
        if (source[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch !== '\r') {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/** Normalisation utilisée UNIQUEMENT pour la clé d'idempotence. */
function normalizeArabic(value) {
  return String(value || '')
    .normalize('NFC')
    .replace(/\u0640/g, '') // tatweel
    .replace(/[\u0623\u0625\u0622]/g, '\u0627') // أ إ آ → ا
    .replace(/\u0649/g, '\u064A') // ى → ي
    .replace(/\u0629/g, '\u0647') // ة → ه
    .replace(/[\u064B-\u0652]/g, '') // diacritiques
    .replace(/\s+/g, ' ')
    .trim();
}

function slugify(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function shortHash(value) {
  return crypto.createHash('sha1').update(value).digest('hex').slice(0, 12);
}

/** « Classe 1 (الأول) » → « classe-1 » ; collège → « college-1-2 ». */
function classSlug(label) {
  const latin = String(label || '').split('(')[0].trim();
  const slug = slugify(latin);
  if (slug) return slug.slice(0, 40);
  return `classe-${shortHash(label).slice(0, 6)}`;
}

function classLevel(label) {
  return /coll[eè]ge|إعدادي/i.test(label) ? 'middle_school' : 'primary';
}

/** Nom d'affichage de la classe (sans la partie arabe entre parenthèses). */
function classDisplayName(label) {
  const latin = String(label || '').split('(')[0].trim();
  return latin || String(label || '').trim();
}

/** Charge et filtre le CSV. */
function loadRows() {
  if (!fs.existsSync(CSV_FILE)) {
    throw new Error(`Fichier source introuvable : ${CSV_FILE}`);
  }

  const rows = parseCsv(fs.readFileSync(CSV_FILE, 'utf8'));
  rows.shift(); // en-tête

  const all = rows
    .filter((r) => r.some((c) => String(c || '').trim() !== ''))
    .map((r) => ({
      classe: String(r[0] || '').trim(),
      numero: String(r[1] || '').trim(),
      prenomAr: String(r[2] || '').trim(),
      nomAr: String(r[3] || '').trim(),
      prenomPh: String(r[4] || '').trim(),
      nomPh: String(r[5] || '').trim(),
      completAr: String(r[6] || '').trim(),
      completPh: String(r[7] || '').trim(),
      remarque: String(r[8] || '').trim(),
    }));

  const pending = all.filter((row) => /À confirmer|A confirmer/i.test(row.remarque));
  const rowsToImport = all.filter((row) => !/À confirmer|A confirmer/i.test(row.remarque));

  // Deux élèves peuvent avoir exactement le même nom complet dans la même
  // classe (ex. عبدالله محمد n° 13 et n° 34) : on les distingue par leur
  // numéro de liste dans la CLÉ (jamais dans le nom affiché).
  const seen = new Map();
  for (const row of rowsToImport) {
    const base = `${IMPORT_TAG}|${row.classe}|${normalizeArabic(row.completAr)}`;
    const count = (seen.get(base) || 0) + 1;
    seen.set(base, count);
  }

  const counters = new Map();
  const duplicates = [];
  for (const row of rowsToImport) {
    const base = `${IMPORT_TAG}|${row.classe}|${normalizeArabic(row.completAr)}`;
    const total = seen.get(base) || 1;
    let key = base;
    if (total > 1) {
      key = `${base}|n°${row.numero || normalizeArabic(row.completPh) || '?'}`;
      duplicates.push({
        classe: row.classe,
        nom: row.completAr,
        numero: row.numero || '—',
        key,
      });
    }
    const used = (counters.get(key) || 0) + 1;
    counters.set(key, used);
    if (used > 1) key = `${key}|${used}`;
    row.importKey = key;
  }

  return { all, pending, rowsToImport, duplicates };
}

async function checkMigration(supabase) {
  const { error } = await supabase.from('students').select('import_key, notes').limit(1);
  if (error) {
    throw new Error(
      `Colonnes d'import absentes (${error.message}).\n` +
        `Exécutez d'abord prisma/sql/37-arabic-students.sql dans Supabase.`,
    );
  }

  const { error: usersError } = await supabase.from('users').select('first_name_ar').limit(1);
  if (usersError) {
    throw new Error(
      `Colonnes arabes absentes (${usersError.message}).\n` +
        `Exécutez d'abord prisma/sql/37-arabic-students.sql dans Supabase.`,
    );
  }
}

async function loadAcademicYear(supabase) {
  const { data } = await supabase
    .from('academic_years')
    .select('id, name, is_active, start_date')
    .order('start_date', { ascending: false });

  const years = data || [];
  const active = years.find((y) => y.is_active) || years[0] || null;
  if (!active) throw new Error('Aucune année scolaire en base.');
  return active;
}

async function ensureSection(supabase) {
  const { data, error } = await supabase
    .from('sections')
    .select('id, code, name')
    .eq('code', SECTION_CODE)
    .maybeSingle();

  if (error) {
    console.warn(
      "   ⚠ Table `sections` absente : les classes ne seront pas rattachées à la section arabe\n" +
        "     (exécutez prisma/sql/36-sections.sql pour activer ce rattachement).",
    );
    return null;
  }
  return data || null;
}

async function ensureClass(supabase, label, academicYearId, sectionId, log) {
  const name = classDisplayName(label);
  const { data: existing, error } = await supabase
    .from('classes')
    .select('id, name, academic_year_id')
    .eq('name', name)
    .eq('academic_year_id', academicYearId)
    .maybeSingle();

  if (error) throw new Error(`Recherche de la classe « ${name} » : ${error.message}`);

  let classRow = existing;

  if (!classRow) {
    if (DRY_RUN) {
      log(`   + classe à créer : ${name} (${classLevel(label)})`);
      return { id: `dry-${classSlug(label)}`, name, created: true };
    }

    const { data: created, error: insertError } = await supabase
      .from('classes')
      .insert({
        id: `cls-${classSlug(label)}-${shortHash(`${name}|${academicYearId}`)}`,
        name,
        level: classLevel(label),
        academic_year_id: academicYearId,
        description: `Section arabe — ${label}`,
      })
      .select('id, name')
      .single();

    if (insertError) throw new Error(`Création de la classe « ${name} » : ${insertError.message}`);
    classRow = created;
    log(`   + classe créée : ${name}`);
  }

  if (sectionId) {
    const { error: linkError } = await supabase
      .from('class_sections')
      .upsert(
        {
          id: `cs-${classSlug(label)}-${shortHash(`${classRow.id}|${sectionId}`)}`,
          class_id: classRow.id,
          section_id: sectionId,
          academic_year_id: academicYearId,
        },
        { onConflict: 'class_id,section_id', ignoreDuplicates: true },
      );

    if (linkError && !/does not exist/i.test(linkError.message)) {
      console.warn(`   ⚠ rattachement section de « ${name} » : ${linkError.message}`);
    }
  }

  return { id: classRow.id, name, created: false };
}

async function upsertStudent(supabase, row, ctx) {
  const { academicYearId, classId, sectionId } = ctx;
  const firstName = row.prenomPh || row.completPh || 'Élève';
  const lastName = row.nomPh || '';

  const hash = shortHash(row.importKey);
  const userId = `usr-ar-${hash}`;
  const studentId = `stu-ar-${hash}`;
  const email = `ar-${hash}@albayan.local`;

  const userPayload = {
    first_name: firstName,
    last_name: lastName,
    first_name_ar: row.prenomAr || null,
    last_name_ar: row.nomAr || null,
  };

  const studentPayload = {
    notes: row.remarque || null,
    list_number: row.numero ? Number(row.numero) : null,
  };

  const { data: existing, error: findError } = await supabase
    .from('students')
    .select('id, user_id')
    .eq('import_key', row.importKey)
    .maybeSingle();

  if (findError) throw new Error(`Recherche de l'élève « ${row.completAr} » : ${findError.message}`);

  if (existing) {
    const { error: userError } = await supabase
      .from('users')
      .update(userPayload)
      .eq('id', existing.user_id);
    if (userError) throw new Error(`Mise à jour de « ${row.completAr} » : ${userError.message}`);

    const { error: studentError } = await supabase
      .from('students')
      .update(studentPayload)
      .eq('id', existing.id);
    if (studentError) throw new Error(`Mise à jour de « ${row.completAr} » : ${studentError.message}`);

    return { studentId: existing.id, created: false };
  }

  // ——— Création du compte puis du profil élève ———
  const { error: userInsertError } = await supabase.from('users').insert({
    id: userId,
    email,
    password_hash: PASSWORD_HASH,
    first_name: firstName,
    last_name: lastName,
    first_name_ar: row.prenomAr || null,
    last_name_ar: row.nomAr || null,
    status: 'active',
  });

  if (userInsertError) {
    throw new Error(`Création du compte de « ${row.completAr} » : ${userInsertError.message}`);
  }

  const { error: studentInsertError } = await supabase.from('students').insert({
    id: studentId,
    matricule: null, // aucune matricule à cette étape
    user_id: userId,
    status: 'active',
    notes: row.remarque || null,
    list_number: row.numero ? Number(row.numero) : null,
    import_key: row.importKey,
  });

  if (studentInsertError) {
    // On nettoie le compte pour ne pas laisser d'orphelin.
    await supabase.from('users').delete().eq('id', userId);
    throw new Error(`Création de l'élève « ${row.completAr} » : ${studentInsertError.message}`);
  }

  // Le trigger `trg_set_student_matricule` a rempli `matricule` :
  // cette étape ne doit générer aucune matricule.
  if (CLEAR_MATRICULE) {
    const { error: clearError } = await supabase
      .from('students')
      .update({ matricule: null })
      .eq('id', studentId);
    if (clearError) {
      throw new Error(`Suppression de la matricule auto : ${clearError.message}`);
    }
  }

  return { studentId, created: true, academicYearId, classId, sectionId };
}

async function ensureEnrollment(supabase, studentId, classId, academicYearId) {
  const { data: enrollment } = await supabase
    .from('student_enrollments')
    .select('id, class_id')
    .eq('student_id', studentId)
    .eq('academic_year_id', academicYearId)
    .maybeSingle();

  if (enrollment) {
    if (enrollment.class_id !== classId) {
      const { error } = await supabase
        .from('student_enrollments')
        .update({ class_id: classId, status: 'active' })
        .eq('id', enrollment.id);
      if (error) throw new Error(`Changement de classe : ${error.message}`);
      return 'moved';
    }
    return 'unchanged';
  }

  const { error } = await supabase.from('student_enrollments').insert({
    id: `enr-ar-${shortHash(`${studentId}|${classId}|${academicYearId}`)}`,
    student_id: studentId,
    class_id: classId,
    academic_year_id: academicYearId,
    status: 'active',
  });

  if (error) throw new Error(`Inscription en classe : ${error.message}`);
  return 'created';
}

async function ensureStudentSection(supabase, studentId, sectionId, academicYearId) {
  if (!sectionId) return;

  const { data: existing, error } = await supabase
    .from('student_sections')
    .select('id')
    .eq('student_id', studentId)
    .eq('section_id', sectionId)
    .eq('academic_year_id', academicYearId)
    .maybeSingle();

  if (error) return; // table absente : ignoré silencieusement
  if (existing) return;

  await supabase.from('student_sections').insert({
    id: `ss-ar-${shortHash(`${studentId}|${sectionId}`)}`,
    student_id: studentId,
    section_id: sectionId,
    academic_year_id: academicYearId,
    status: 'active',
  });
}

async function main() {
  loadEnv();

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont requis (.env.local).');
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { all, pending, rowsToImport, duplicates } = loadRows();

  console.log('============================================================');
  console.log(`AL-BAYAAN — Import des élèves de la section arabe`);
  console.log(`Mode : ${DRY_RUN ? 'SIMULATION (aucune écriture) — ajoutez --apply' : 'ÉCRITURE RÉELLE'}`);
  console.log('============================================================');
  console.log(`Lignes du fichier          : ${all.length}`);
  console.log(`Ignorées « À confirmer »   : ${pending.length}`);
  console.log(`À importer                 : ${rowsToImport.length}`);
  console.log('');
  pending.forEach((row) =>
    console.log(`   ⊘ ignoré : ${row.classe} | ${row.completAr} | ${row.remarque.slice(0, 70)}`),
  );

  if (duplicates.length > 0) {
    console.log('');
    console.log('Homonymes stricts (même classe + même nom arabe) — conservés séparément :');
    duplicates.forEach((dup) =>
      console.log(`   • ${dup.classe} | ${dup.nom} | n° ${dup.numero}`),
    );
  }

  await checkMigration(supabase);

  const year = await loadAcademicYear(supabase);
  console.log('');
  console.log(`Année scolaire : ${year.name} (${year.id})`);

  const section = await ensureSection(supabase);
  console.log(
    section
      ? `Section cible   : ${section.name} (${section.code})`
      : 'Section cible   : non disponible (migration 36 non appliquée)',
  );

  // ——— Classes ———
  const labels = [];
  for (const row of rowsToImport) {
    if (!labels.includes(row.classe)) labels.push(row.classe);
  }

  console.log('');
  console.log('Classes de la section arabe :');
  const classMap = new Map();
  for (const label of labels) {
    const result = await ensureClass(supabase, label, year.id, section?.id || null, console.log);
    classMap.set(label, result);
  }

  // ——— Élèves ———
  console.log('');
  console.log('Import des élèves :');
  const perClass = new Map();
  const errors = [];
  let created = 0;
  let updated = 0;
  let moved = 0;
  let skipped = 0;

  for (const row of rowsToImport) {
    const target = classMap.get(row.classe);
    const bucket = perClass.get(row.classe) || { created: 0, updated: 0, kept: 0 };
    perClass.set(row.classe, bucket);

    try {
      if (DRY_RUN) {
        // En simulation, on regarde seulement si la clé existe déjà.
        const { data: existing } = await supabase
          .from('students')
          .select('id')
          .eq('import_key', row.importKey)
          .maybeSingle();

        if (existing && ONLY_MISSING) {
          bucket.kept += 1;
          skipped += 1;
          continue;
        }

        if (existing) {
          bucket.updated += 1;
          updated += 1;
        } else {
          bucket.created += 1;
          created += 1;
        }
        continue;
      }

      if (ONLY_MISSING) {
        const { data: alreadyThere } = await supabase
          .from('students')
          .select('id')
          .eq('import_key', row.importKey)
          .maybeSingle();

        if (alreadyThere) {
          bucket.kept += 1;
          skipped += 1;
          continue;
        }
      }

      const result = await upsertStudent(supabase, row, {
        academicYearId: year.id,
        classId: target.id,
        sectionId: section?.id || null,
      });

      const enrollmentState = await ensureEnrollment(
        supabase,
        result.studentId,
        target.id,
        year.id,
      );
      if (enrollmentState === 'moved') moved += 1;

      await ensureStudentSection(supabase, result.studentId, section?.id || null, year.id);

      if (result.created) {
        bucket.created += 1;
        created += 1;
      } else {
        bucket.updated += 1;
        updated += 1;
      }
    } catch (err) {
      errors.push({ row, message: err.message });
      console.error(`   ✗ ${row.classe} | ${row.completAr} : ${err.message}`);
    }
  }

  console.log('');
  console.log('=== Effectifs par classe ===');
  for (const label of labels) {
    const bucket = perClass.get(label) || { created: 0, updated: 0, kept: 0 };
    const total = bucket.created + bucket.updated + bucket.kept;
    console.log(
      `${String(total).padStart(3)} élève(s) | ${classDisplayName(label).padEnd(48)} | ` +
        `${bucket.created} créé(s), ${bucket.updated} mis à jour, ${bucket.kept} conservé(s)`,
    );
  }

  const totalImported = created + updated + skipped;
  console.log('');
  console.log('=== Bilan ===');
  console.log(`Élèves traités (total) : ${totalImported}`);
  console.log(`   dont créés            : ${created}`);
  console.log(`   dont mis à jour       : ${updated}`);
  console.log(`   dont conservés        : ${skipped}${ONLY_MISSING ? ' (--only-missing)' : ''}`);
  console.log(`   changements de classe : ${moved}`);
  console.log(`Ignorés « À confirmer » : ${pending.length}`);
  console.log(`Erreurs                 : ${errors.length}`);

  if (DRY_RUN) {
    console.log('');
    console.log('Simulation terminée : aucune donnée écrite. Relancez avec --apply.');
  }

  if (errors.length > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('');
  console.error('✗ Import interrompu :', err.message);
  process.exitCode = 1;
});
