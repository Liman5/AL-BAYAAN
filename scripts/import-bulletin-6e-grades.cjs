/**
 * AL-BAYAAN — Import des notes du bulletin 6e (1er semestre) depuis
 * `AL_BAYAAN_6e_notes.json` vers la table `bulletin_grades`.
 *
 * Règles appliquées :
 *   - 5 évaluations distinctes : interrogation_1/2/3 → inter1/2/3,
 *     devoir → dev, composition → compo ;
 *   - barèmes : interrogations converties en /20 quand la feuille est
 *     notée sur 10 (FR, ECM, SVT, MATH → ×2) ; devoir/composition /20 ;
 *   - les valeurs `null` restent `null` (jamais de 0 inventé) ; les
 *     zéros écrits restent des zéros ;
 *   - un élève absent d'une feuille (statut ≠ « releve ») → tout vide ;
 *   - les `champs_a_verifier` sont EXCLUS de l'import (laissés vides)
 *     jusqu'à validation humaine — la liste est affichée à la fin ;
 *   - période : `semestre1` (« Bulletin du 1er semestre »), année 2026-2027.
 *
 * Idempotent (upsert sur élève + classe + année + période + matière).
 * Prérequis : migration `prisma/sql/38-bulletins.sql` exécutée.
 */
const fs = require('fs');

const text = fs.readFileSync('.env.local', 'utf8');
const env = {};
for (const line of text.split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
  if (!m) continue;
  let v = m[2].trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
  env[m[1]] = v;
}
const base = env.NEXT_PUBLIC_SUPABASE_URL.replace(/\/+$/, '');
const key = env.SUPABASE_SERVICE_ROLE_KEY;
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };

const YEAR_ID = 'ay-2026-2027';
const CLASS_ID = 'cls-6eme-a-20262027';
const PERIOD = 'semestre1';

const SUBJECT_MAP = { HG: 'hg', ANG: 'ang', FR: 'fr', ECM: 'ecm', SVT: 'svt', MATH: 'math' };
const EVALS = [
  ['interrogation_1', 'inter1', 'interro'],
  ['interrogation_2', 'inter2', 'interro'],
  ['interrogation_3', 'inter3', 'interro'],
  ['devoir', 'dev', 'devoir'],
  ['composition', 'compo', 'compo'],
];

const round2 = (v) => Math.round(v * 100) / 100;

const json = JSON.parse(fs.readFileSync('AL_BAYAAN_6e_notes.json', 'utf8'));
const mapping = JSON.parse(fs.readFileSync('data/bulletins/6e-import-mapping.json', 'utf8'));
const byRef = new Map(mapping.eleves.map((e) => [e.reference, e]));

(async () => {
  // Vérifie que la migration 38 est appliquée.
  const probe = await fetch(`${base}/rest/v1/bulletin_grades?select=id&limit=1`, { headers });
  if (probe.status !== 200) {
    console.error('MIGRATION REQUISE : la table bulletin_grades est absente (HTTP ' + probe.status + ').');
    console.error('Exécutez prisma/sql/38-bulletins.sql dans Supabase → SQL Editor, puis relancez ce script.');
    process.exit(1);
  }

  const rows = [];
  const excluded = [];
  const report = [];

  for (const eleve of json.eleves) {
    const ref = eleve.reference_temporaire;
    const mapped = byRef.get(ref);
    if (!mapped) throw new Error(`Élève ${ref} absent du mapping 6e-import-mapping.json`);

    const summary = [];
    for (const [code, subjectId] of Object.entries(SUBJECT_MAP)) {
      const subject = eleve.matieres?.[code];
      const meta = json.matieres?.[code] || {};

      for (const field of subject?.champs_a_verifier || []) {
        excluded.push(
          `${ref} ${eleve.nom_affiche_provisoire} — ${code}.${field.champ} (valeur proposée ${field.valeur_proposee} non importée : ${field.motif})`,
        );
      }
      const flagged = new Set((subject?.champs_a_verifier || []).map((c) => c.champ));

      const values = { inter1: null, inter2: null, inter3: null, dev: null, compo: null };
      const notes = subject?.notes || {};
      const status = subject?.statut || 'releve';

      if (status === 'releve') {
        for (const [jsonKey, dbKey, kind] of EVALS) {
          if (flagged.has(jsonKey)) continue; // champ à vérifier → laissé vide
          const raw = notes[jsonKey];
          if (raw === null || raw === undefined) continue; // null → vide, jamais 0
          let value = Number(raw);
          if (!Number.isFinite(value)) continue;
          if (kind === 'interro') {
            const bareme = Number(meta.bareme_interrogations) || 20;
            if (bareme === 10) value *= 2; // /10 → /20
          }
          values[dbKey] = round2(Math.min(20, Math.max(0, value)));
        }
      }

      rows.push({
        id: `bg|${mapped.studentId}|${PERIOD}|${subjectId}`,
        student_id: mapped.studentId,
        class_id: CLASS_ID,
        academic_year_id: YEAR_ID,
        period: PERIOD,
        subject_id: subjectId,
        ...values,
        professeur: null,
        appreciation: null,
        updated_at: new Date().toISOString(),
      });

      const flagText = flagged.size ? ` (${flagged.size} champ(s) laissé(s) vide(s))` : '';
      const statusText = status !== 'releve' ? ` [${status} → vide]` : '';
      summary.push(
        `${code}:${values.inter1 ?? '∅'}/${values.inter2 ?? '∅'}/${values.inter3 ?? '∅'}/${values.dev ?? '∅'}/${values.compo ?? '∅'}${flagText}${statusText}`,
      );
    }
    report.push(`${ref} ${eleve.nom_affiche_provisoire} → ${mapped.studentId} : ${summary.join(' | ')}`);
  }

  // Upsert par lots (id déterministe + contrainte unique).
  for (let i = 0; i < rows.length; i += 50) {
    const batch = rows.slice(i, i + 50);
    const res = await fetch(
      `${base}/rest/v1/bulletin_grades?on_conflict=student_id,class_id,academic_year_id,period,subject_id`,
      {
        method: 'POST',
        headers: { ...headers, Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify(batch),
      },
    );
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`Upsert bulletin_grades → HTTP ${res.status} ${body.slice(0, 300)}`);
    }
  }

  const check = await fetch(
    `${base}/rest/v1/bulletin_grades?select=id&class_id=eq.${CLASS_ID}&academic_year_id=eq.${YEAR_ID}&period=eq.${PERIOD}`,
    { headers: { apikey: key, Authorization: `Bearer ${key}`, Prefer: 'count=exact', Range: '0-0' } },
  );
  const count = (check.headers.get('content-range') || '').split('/').pop();

  console.log('=== IMPORT DES NOTES (Bulletin du 1er semestre) ===');
  report.forEach((line) => console.log('  ' + line));
  console.log(`\nLignes écrites : ${rows.length} (élèves × 6 matières) — en base : ${count}`);
  console.log(`\n=== CHAMPS À VÉRIFIER — NON IMPORTÉS (${excluded.length}) ===`);
  excluded.forEach((line) => console.log('  - ' + line));
  console.log(
    '\nCes champs restent vides sur le bulletin : l’admin peut les saisir après vérification dans « Saisir les notes ».',
  );
})().catch((e) => {
  console.error('ERREUR :', e && e.message ? e.message : e);
  process.exit(1);
});

