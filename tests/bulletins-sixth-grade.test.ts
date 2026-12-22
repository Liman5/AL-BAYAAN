import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import {
  buildBulletinData, computeBulletinSubject, DEFAULT_BULLETIN_PERIOD, EMPTY_GRADE_VALUES, injectBulletinData,
  isSixthGradeBulletin, BULLETIN_PERIODS, BULLETIN_SUBJECTS, type BulletinGradeInput, type BulletinGradeValues, type BulletinPayload,
} from '../lib/bulletins';

function fixture(className = '6ème A') {
  const grade = (studentId: string, subjectId: string, values: Partial<BulletinGradeValues>): BulletinGradeInput =>
    ({ studentId, subjectId, ...EMPTY_GRADE_VALUES, ...values });
  return buildBulletinData({
    className, academicYearName: '2026-2027', period: DEFAULT_BULLETIN_PERIOD, summaries: [],
    students: ['A', 'B'].map((id) => ({
      id, firstName: 'Élève fictif', lastName: id, matricule: null, gender: null, dateOfBirth: null, status: null,
    })),
    grades: [
      grade('A', 'pct', { inter1: 2, dev: 10, compo: 14 }),
      grade('A', 'eps', { inter2: 0, compo: 10 }),
      grade('A', 'fr', { inter1: 8, inter2: 10, inter3: 12, dev: 12, compo: 13 }),
      grade('A', 'math', { inter1: 6 }),
      grade('A', 'des', { inter1: 20 }),
      grade('B', 'pct', { inter1: 3, inter2: 5, inter3: 7 }),
      grade('B', 'eps', { inter1: 4, inter3: 6 }),
    ],
  });
}

test('6e : la note unique de PCT/EPS remplit trois cases sans modifier la saisie', () => {
  for (const name of ['6ème A', '6ᵉ', 'Sixième A', '6eB']) assert.equal(isSixthGradeBulletin(name), true);
  for (const name of ['5ème A', '60', '7e']) assert.equal(isSixthGradeBulletin(name), false);
  const { rows, bulletins } = fixture();
  const printInterros = (id: string, index = 0) => {
    const { inter1, inter2, inter3 } = bulletins[index].grades[id];
    return [inter1, inter2, inter3];
  };
  assert.deepEqual(printInterros('pct'), [2, 2, 2]);
  assert.deepEqual(printInterros('eps'), [0, 0, 0]);
  assert.deepEqual(printInterros('pct', 1), [3, 5, 7]);
  assert.deepEqual(printInterros('eps', 1), [4, null, 6]);
  assert.deepEqual(printInterros('math'), [6, null, null]);
  assert.deepEqual(printInterros('svt'), [null, null, null]);
  assert.equal(rows[0].grades.pct.inter2, null);
  assert.equal(fixture('5ème A').bulletins[0].grades.pct.inter2, null);
});

test('bulletin imprimé : même moyenne et même rang que les données, avec en-tête complet', () => {
  const { rows, bulletins } = fixture();
  assert.equal(rows[0].moyenne, null);
  assert.equal(rows[0].provisionalAverage, 7.8);
  assert.equal(fixture('5e A').rows[0].moyenne, 9);
  assert.equal(rows[0].rang, '');
  assert.ok(rows[0].missingSubjects.includes('math'));

  const template = readFileSync('data/bulletins/bulletin-modele.html', 'utf8');
  const html = injectBulletinData(template, bulletins);
  const root = { innerHTML: '' };
  const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  assert.ok(script);
  runInNewContext(script, { window: {}, document: { getElementById: () => root } });
  const output = root.innerHTML.replace(/<img\b[^>]*>/g, '');
  assert.equal((output.match(/<section class="page">/g) || []).length, 2);
  assert.match(output, /PCT\)<\/span>.*?<\/td>\s*<td>2,00<\/td><td>2,00<\/td><td>2,00<\/td><td>10,00<\/td><td>4,00<\/td><td>14,00<\/td>/);
  assert.match(output, /Bulletin incomplet<\/small><div class="v">Non classé/);
  assert.match(output, /MINISTÈRE DE L’ÉDUCATION NATIONALE/);
  assert.match(output, /Grand Lomé/);
  assert.ok(output.includes("<b>7,80</b><span>PROVISOIRE /20</span>"));
  assert.match(output, /1er Trimestre/);
  assert.doesNotMatch(output, /1er Semestre/);
  assert.equal(BULLETIN_PERIODS.semestre1.label, '1er Trimestre');
  assert.equal(BULLETIN_PERIODS.semestre2.label, '2e Trimestre');
  assert.match(output, /Adresse : Aflao Gakli/);
  const cardContact = readFileSync('scripts/verso-contact-draw.ps1', 'utf8').match(/\$text = '(\+228 [\d ]+ \/ \+233 [\d ]+)'/)?.[1];
  assert.ok(cardContact);
  assert.ok(output.includes('Tél. : ' + cardContact));
});

test('6e : quatre poids egaux, cases vides distinctes des zeros', () => {
  const grades = { inter1: 12, inter2: 14, inter3: 16, dev: 10, compo: 15 };
  assert.deepEqual(computeBulletinSubject(grades, true), { inter: 14, mcl: 13, note: 14 });
  assert.equal(computeBulletinSubject(grades).note, 13.5);
  assert.equal(computeBulletinSubject({ inter1: 8, dev: 12, compo: 10 }, true).note, 7.5);
  assert.equal(computeBulletinSubject({ inter1: 0 }, true).mcl, 0);
  assert.equal(computeBulletinSubject({}, true).mcl, null);
  assert.equal(computeBulletinSubject({}, true).note, null);
});

test('le bulletin imprime les appreciations aux bornes de la moyenne affichee', () => {
  const cases = [
    [7.99, 'Insuffisant'], [8, 'M\u00e9diocre'], [9.50, 'M\u00e9diocre'], [9.69, 'M\u00e9diocre'],
    [9.70, 'Passable'], [9.99, 'Passable'],
    [10, 'Passable'], [10.99, 'Passable'], [11.99, 'Passable'],
    [12, 'Assez bien'], [13.99, 'Assez bien'], [14, 'Bien'], [14.99, 'Bien'],
    [15, 'Très bien'], [15.99, 'Très bien'], [16, 'Excellent'], [19, 'Excellent'], [20, 'Excellent'],
    [15.999, 'Excellent'],
  ] as const;
  const template = readFileSync('data/bulletins/bulletin-modele.html', 'utf8');
  const root = { innerHTML: '' };
  const example = fixture('5e A').bulletins[0];
  const pages: BulletinPayload[] = cases.map(([note]) => ({ ...example, grades: { fr: { compo: note } } }));
  pages.push({ ...example, grades: { fr: { compo: 16, appreciation: 'Observation manuelle' } } });
  const script = injectBulletinData(template, pages).match(/<script>([\s\S]*?)<\/script>/)?.[1];
  assert.ok(script);
  runInNewContext(script, { window: {}, document: { getElementById: () => root } });
  const printed = root.innerHTML.split('<section class="page">').slice(1);
  cases.forEach(([note, label], index) => {
    assert.ok(printed[index].includes('<div class="m">' + label + '</div>'), 'mention generale ' + note);
    assert.ok(printed[index].includes('<td class="ap">' + label + '</td>'), 'appreciation matiere ' + note);
  });
  assert.ok(printed.at(-1)?.includes('<td class="ap">Observation manuelle</td>'));
});

test('6e : seuls les dossiers complets entrent dans le classement', () => {
  const students = ['A', 'B', 'C'].map(id => ({ id, firstName: 'Fictif', lastName: id, matricule: null, gender: null, dateOfBirth: null, status: null }));
  const result = buildBulletinData({ className: '6e A', academicYearName: '2026-2027', period: DEFAULT_BULLETIN_PERIOD, students, summaries: [], grades: students.flatMap(student =>
    BULLETIN_SUBJECTS.filter(s => s.group !== 'opt').map(subject => ({ studentId: student.id, subjectId: subject.id, ...EMPTY_GRADE_VALUES,
      inter1: student.id === 'C' ? 0 : 16, inter2: 16, inter3: 16, dev: 16,
      compo: student.id === 'A' ? (subject.id === 'ang' ? null : 20) : (student.id === 'B' ? 14 : 0),
    }))) });
  assert.deepEqual(result.rows.map(r => r.rang), ['', '1er', '2e']);
  assert.equal(result.rows[0].moyenne, null);
  assert.ok(Number(result.rows[0].provisionalAverage) > Number(result.rows[1].moyenne));
  assert.equal(result.rows[1].provisionalAverage, null);
  assert.deepEqual(result.rows[0].missingSubjects, ['ang']);
  assert.equal(result.bulletins[1].summary.rankedCount, 2);
  assert.equal(result.classStats.effectif, 3);
});

test('les ex æquo partagent la première place, le suivant est troisième et un dossier incomplet reste non classé', () => {
  const students = ['B','A','C','D'].map(id => ({id, firstName: 'Cas fictif', lastName: id, matricule: null, gender: null, dateOfBirth: null, status: null}));
  const grades = students.flatMap(student => BULLETIN_SUBJECTS.filter(s => s.group !== 'opt').map(subject => ({
    ...EMPTY_GRADE_VALUES, studentId: student.id, subjectId: subject.id,
    inter1: 14, inter2: 14, inter3: 14, dev: 14, compo: student.id === 'D' ? null : student.id === 'C' ? 12 : 14,
  })));
  const result = buildBulletinData({ className:'6e A', academicYearName:'2026-2027', period:DEFAULT_BULLETIN_PERIOD, students, grades, summaries:[] });
  assert.deepEqual(result.rows.map(r=>[r.rang,r.rankSuffix]), [['1er','B'],['1er','A'],['3e',''],['','']]);
  const output = { innerHTML: '' };
  const template = readFileSync('data/bulletins/bulletin-modele.html','utf8');
  const script = injectBulletinData(template,result.bulletins).match(/<script>([\s\S]*?)<\/script>/)?.[1];
  assert.ok(script);
  runInNewContext(script,{window:{},document:{getElementById:()=>output}});
  const pages = output.innerHTML.split('<section class="page">').slice(1);
  assert.ok(pages[0].includes('1er B<i>'));
  assert.ok(pages[1].includes('1er A<i>'));
  assert.ok(pages[2].includes('3e<i>'));
  assert.ok(pages[3].includes('Non classé'));
});

test('les deux logos du bulletin utilisent le même écusson sans la mention rouge', () => {
  const template = readFileSync('data/bulletins/bulletin-modele.html', 'utf8');
  const root = { innerHTML: '' };
  const script = injectBulletinData(template, fixture().bulletins.slice(0, 1)).match(/<script>([\s\S]*?)<\/script>/)?.[1];
  assert.ok(script);
  runInNewContext(script, { window: {}, document: { getElementById: () => root } });
  const watermark = root.innerHTML.match(/class="wm" src="([^"]+)"/)?.[1];
  const headerLogo = root.innerHTML.match(/class="logo"><img src="([^"]+)"/)?.[1];
  assert.ok(watermark);
  assert.equal(headerLogo, watermark);
  assert.ok(decodeURIComponent(watermark).includes('M244 64h124v24H244z'));
});

test('bulletin affiche le sexe, la naissance et le lieu renseignes sans inventer les champs manquants', () => {
  const result = buildBulletinData({
    className: '6ème A', academicYearName: '2026-2027', period: DEFAULT_BULLETIN_PERIOD, summaries: [],
    students: [
      { id:'A', firstName:'Élève', lastName:'Fictif', matricule:null, gender:'F', dateOfBirth:'2013-04-12', lieuNaissance:'Lomé', status:null },
      { id:'B', firstName:'Élève', lastName:'Sans données', matricule:null, gender:null, dateOfBirth:null, status:null },
    ],
    grades: [],
  });
  const a=result.bulletins[0].student, b=result.bulletins[1].student;
  assert.equal(a.sexe,'F');
  assert.equal(a.lieu,'Lomé');
  assert.match(a.naissance,/12\/04\/2013/);
  assert.equal(b.sexe,''); assert.equal(b.lieu,''); assert.equal(b.naissance,'');
});