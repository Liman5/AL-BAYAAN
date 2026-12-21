// ============================================================
// AL-BAYAAN — Bulletins officiels (modèle `bulletin_albayan_modele.html`)
//
// Le gabarit HTML (data/bulletins/bulletin-modele.html) calcule
// lui-même M.Clas, la note /20, les notes coefficientées, le total,
// la moyenne générale, les appréciations et les distinctions.
//
// Ce module fournit uniquement ce que le gabarit attend dans
// `window.BULLETINS` :
//   * les notes brutes (inter1, inter2, inter3, dev, compo) ;
//   * les rangs (par matière et rang général) ;
//   * les statistiques de la classe (moyenne, plus forte, plus faible).
//
// Les formules reproduisent EXACTEMENT celles du gabarit :
//   Moy. interros = moyenne(Int.1, Int.2, Int.3)
//   M.Clas        = en 6e, somme(Int.1, Int.2, Int.3, Dev) / 4 ; ailleurs, moyenne(Moy. interros, Dev)
//   Note /20      = moyenne(M.Clas, Compo)
//   Note coef.    = Note /20 × Coef (matières facultatives exclues)
// ============================================================

export type BulletinGroup = 'lit' | 'sci' | 'oth' | 'opt';

export interface BulletinSubject {
  id: string;
  name: string;
  abbr?: string;
  coef: number;
  group: BulletinGroup;
  /** Mots-clés (sans accents) pour retrouver l'enseignant de la classe. */
  aliases: string[];
}

/** Matières du modèle officiel (identiques à CONFIG.subjects du gabarit). */
export const BULLETIN_SUBJECTS: BulletinSubject[] = [
  { id: 'fr', name: 'Français', coef: 2, group: 'lit', aliases: ['francais', 'french'] },
  { id: 'ang', name: 'Anglais', coef: 1, group: 'lit', aliases: ['anglais', 'english'] },
  {
    id: 'hg',
    name: 'Histoire-Géographie',
    coef: 1,
    group: 'lit',
    aliases: ['histoire', 'geographie', 'histoire-geographie'],
  },
  {
    id: 'ecm',
    name: 'Éducation Civique et Morale',
    abbr: 'ECM',
    coef: 1,
    group: 'lit',
    aliases: ['ecm', 'education civique', 'civique', 'morale'],
  },
  {
    id: 'math',
    name: 'Mathématiques',
    coef: 1,
    group: 'sci',
    aliases: ['math', 'mathematique', 'maths'],
  },
  {
    id: 'pct',
    name: 'Physique-Chimie-Technologie',
    abbr: 'PCT',
    coef: 1,
    group: 'sci',
    aliases: ['pct', 'physique', 'chimie', 'technologie'],
  },
  {
    id: 'svt',
    name: 'Sciences de la Vie et de la Terre',
    abbr: 'SVT',
    coef: 1,
    group: 'sci',
    aliases: ['svt', 'science', 'biologie', 'vie et de la terre'],
  },
  {
    id: 'eps',
    name: 'Éducation Physique et Sportive',
    abbr: 'EPS',
    coef: 1,
    group: 'oth',
    aliases: ['eps', 'education physique', 'sport'],
  },
  { id: 'des', name: 'Dessin', coef: 0, group: 'opt', aliases: ['dessin', 'arts plastiques'] },
  { id: 'mus', name: 'Musique', coef: 0, group: 'opt', aliases: ['musique', 'chant'] },
  {
    id: 'ln',
    name: 'Langues nationales',
    coef: 0,
    group: 'opt',
    aliases: ['langue nationale', 'langues nationales', 'ewe'],
  },
  {
    id: 'men',
    name: 'Enseignement ménager',
    coef: 0,
    group: 'opt',
    aliases: ['menager', 'enseignement menager', 'couture'],
  },
];

export const BULLETIN_SUBJECT_IDS = BULLETIN_SUBJECTS.map((subject) => subject.id);

/** School terms. Storage keys remain unchanged to keep existing grades attached. */
export const BULLETIN_PERIODS = {
  semestre1: { label: '1er Trimestre', documentLabel: 'Bulletin du 1er trimestre' },
  semestre2: { label: '2e Trimestre', documentLabel: 'Bulletin du 2e trimestre' },
} as const;

export type BulletinPeriodKey = keyof typeof BULLETIN_PERIODS;
export const DEFAULT_BULLETIN_PERIOD: BulletinPeriodKey = 'semestre1';

export function normalisePeriod(value: unknown): BulletinPeriodKey {
  const raw = String(value ?? '').trim().toLowerCase();
  return raw === 'semestre2' ? 'semestre2' : DEFAULT_BULLETIN_PERIOD;
}

/** Marqueur prévu dans le gabarit pour injecter window.BULLETINS. */
export const BULLETIN_DATA_HOOK = '/* __DATA_HOOK__ */';

// ------------------------------------------------------------
// Notes brutes
// ------------------------------------------------------------

/** Mode effectif d'une appréciation : automatique, texte, ou vide (manuscrite). */
export type AppreciationMode = 'auto' | 'custom' | 'blank';

/** Choix par bulletin : 'inherit' = suit la configuration globale du bulletin. */
export type AppreciationChoice = 'inherit' | AppreciationMode;

/** Distinction imposable sur un bulletin. */
export type BulletinDistinction = 'none' | 'hon' | 'enc' | 'fel';

/** Choix de distinction par bulletin : 'inherit' = config, 'auto' = calculée. */
export type DistinctionChoice = 'inherit' | 'auto' | BulletinDistinction;

export function normaliseAppreciationMode(value: unknown): AppreciationMode {
  const raw = String(value ?? '').trim().toLowerCase();
  if (raw === 'custom' || raw === 'personnalisee' || raw === 'personnalisée') return 'custom';
  if (raw === 'blank' || raw === 'vide' || raw === 'manuscrit') return 'blank';
  return 'auto';
}

export function normaliseAppreciationChoice(value: unknown): AppreciationChoice {
  const raw = String(value ?? '').trim().toLowerCase();
  if (raw === 'auto') return 'auto';
  if (raw === 'custom' || raw === 'personnalisee' || raw === 'personnalisée') return 'custom';
  if (raw === 'blank' || raw === 'vide' || raw === 'manuscrit') return 'blank';
  return 'inherit';
}

/** Configuration : null/auto = calculée ; sinon distinction imposée. */
export function normaliseDistinction(value: unknown): BulletinDistinction | null {
  const raw = String(value ?? '').trim().toLowerCase();
  if (raw === 'none' || raw === 'aucune') return 'none';
  if (raw === 'hon' || raw === 'honneur') return 'hon';
  if (raw === 'enc' || raw === 'encouragements') return 'enc';
  if (raw === 'fel' || raw === 'felicitations' || raw === 'félicitations') return 'fel';
  return null;
}

/** Choix par bulletin : 'auto' = calculée, 'inherit' = configuration. */
export function normaliseDistinctionChoice(value: unknown): DistinctionChoice {
  const raw = String(value ?? '').trim().toLowerCase();
  if (raw === 'auto') return 'auto';
  const imposed = normaliseDistinction(raw);
  return imposed ?? 'inherit';
}

/**
 * Configuration globale d'un bulletin (classe + année + période) :
 * définit pour TOUS les bulletins quelles zones sont remplies
 * automatiquement et celles laissées à l'écriture manuscrite.
 */
export interface BulletinConfig {
  /** Mode par défaut des appréciations de matières : 'auto' ou 'blank' (custom via subject*. ). */
  defaultAppreciationMode: AppreciationMode;
  /** Surcharge par matière du mode d'appréciation (sinon defaultAppreciationMode). */
  subjectAppreciationModes: Record<string, AppreciationMode>;
  /** Textes d'appréciations par matière quand le mode est 'custom'. */
  subjectAppreciations: Record<string, string>;
  /** Distinction par défaut (null = calculée d'après la moyenne). */
  defaultDistinction: BulletinDistinction | null;
  /** Appréciation de la moyenne générale : 'auto' | 'custom' | 'blank'. */
  generalAppreciationMode: AppreciationMode;
  generalAppreciation: string | null;
  /** Valeurs par défaut « Fait à … » / « le … » (si l'élève n'a rien de saisi). */
  lieuEdition: string | null;
  dateEdition: string | null;
}

export const DEFAULT_BULLETIN_CONFIG: BulletinConfig = {
  defaultAppreciationMode: 'auto',
  subjectAppreciationModes: {},
  subjectAppreciations: {},
  defaultDistinction: null,
  generalAppreciationMode: 'auto',
  generalAppreciation: null,
  lieuEdition: null,
  dateEdition: null,
};

export interface BulletinGradeValues {
  inter1: number | null;
  inter2: number | null;
  inter3: number | null;
  dev: number | null;
  compo: number | null;
  professeur: string | null;
  appreciation: string | null;
  appreciationMode: AppreciationChoice;
}

export const EMPTY_GRADE_VALUES: BulletinGradeValues = {
  inter1: null,
  inter2: null,
  inter3: null,
  dev: null,
  compo: null,
  professeur: null,
  appreciation: null,
  appreciationMode: 'inherit',
};

/** Note /20 valide (0..20, 2 décimales) ou null si vide/invalide. */
export function toNote(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = typeof value === 'number' ? value : Number(String(value).replace(',', '.'));
  if (!Number.isFinite(parsed)) return null;
  return Math.min(20, Math.max(0, Math.round(parsed * 100) / 100));
}

export function toText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text ? text.slice(0, 500) : null;
}

function average(values: Array<number | null | undefined>): number | null {
  const list = values.filter(
    (value): value is number => typeof value === 'number' && Number.isFinite(value),
  );
  if (list.length === 0) return null;
  return list.reduce((sum, value) => sum + value, 0) / list.length;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Les libellés usuels du niveau de sixième (6e, 6ème, 6ᵉ, Sixième). */
export function isSixthGradeBulletin(className: string): boolean {
  const name = className.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
  return /^(?:6[ .-]*(?:e(?:me)?)?|sixieme)(?=$|[\s.-]|[a-z]$)/.test(name);
}

/**
 * En 6e, une interrogation unique de PCT ou d'EPS compte dans les trois
 * colonnes, à poids égal. Les notes brutes restent intactes pour la saisie.
 */
function bulletinDisplayGrades(className: string, subjectId: string, values: BulletinGradeValues) {
  if ((subjectId !== 'pct' && subjectId !== 'eps') || !isSixthGradeBulletin(className)) return values;
  const interros = [values.inter1, values.inter2, values.inter3].filter(
    (value): value is number => typeof value === 'number' && Number.isFinite(value),
  );
  return interros.length === 1
    ? { ...values, inter1: interros[0], inter2: interros[0], inter3: interros[0] }
    : values;
}

/** M.Clas et note /20 — formule identique à computeNote() du gabarit. */
export function computeBulletinSubject(
  values: Partial<BulletinGradeValues> | null | undefined,
  fourEqualScores = false,
) {
  const grade = values ?? {};
  const inter = average([grade.inter1 ?? null, grade.inter2 ?? null, grade.inter3 ?? null]);
  const classScores = [grade.inter1, grade.inter2, grade.inter3, grade.dev];
  const available = classScores.filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
  const mcl = fourEqualScores
    ? (available.length ? available.reduce((sum, value) => sum + value, 0) / 4 : null)
    : average([inter, grade.dev ?? null]);
  const note = average([mcl, grade.compo ?? null]);
  return { inter, mcl, note };
}

export function hasCompleteSixthSubject(values: Partial<BulletinGradeValues> | undefined) {
  const hasScore = (value: number | null | undefined) => typeof value === 'number' && Number.isFinite(value);
  return hasScore(values?.compo) && hasScore(values?.dev) && [values?.inter1, values?.inter2, values?.inter3].some(hasScore);
}

/** Moyenne générale pondérée (matières facultatives exclues). */
export function computeBulletinAverage(
  gradesBySubject: Record<string, Partial<BulletinGradeValues> | undefined>,
  fourEqualScores = false,
  allowPartial = false,
): number | null {
  let totalPoints = 0;
  let totalCoef = 0;
  for (const subject of BULLETIN_SUBJECTS) {
    if (subject.group === 'opt') continue;
    if (fourEqualScores && !allowPartial && !hasCompleteSixthSubject(gradesBySubject[subject.id])) return null;
    const { note } = computeBulletinSubject(gradesBySubject[subject.id], fourEqualScores);
    if (note === null) continue;
    totalPoints += note * subject.coef;
    totalCoef += subject.coef;
  }
  return totalCoef > 0 ? round2(totalPoints / totalCoef) : null;
}

// ------------------------------------------------------------
// Rangs
// ------------------------------------------------------------

/** 1 → « 1er », 2 → « 2e », … */
export function ordinalRank(rank: number): string {
  return rank === 1 ? '1er' : `${rank}e`;
}

/**
 * Rangs par compétition : les ex-aequo partagent le même rang
 * (ex. 15, 15, 12 → 1er, 1er, 3e).
 */
export function competitionRanks(scores: Array<number | null>): Array<number | null> {
  const sorted = scores
    .filter((score): score is number => score !== null)
    .map(round2)
    .sort((a, b) => b - a);
  return scores.map((score) => {
    if (score === null) return null;
    const index = sorted.indexOf(round2(score));
    return index >= 0 ? index + 1 : null;
  });
}


// ------------------------------------------------------------
// Identité de l'élève
// ------------------------------------------------------------

export interface BulletinStudentInput {
  id: string;
  matricule: string | null;
  firstName: string;
  lastName: string;
  gender: string | null;
  dateOfBirth: string | null;
  status: string | null;
  lieuNaissance?: string | null;
}

/** « 2012-05-14 » → « 14/05/2012 ». */
export function formatBulletinDate(value: string | null | undefined): string {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  const match = raw.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : raw;
}

export function bulletinGenderLabel(value: string | null | undefined): string {
  const raw = String(value ?? '').trim().toLowerCase();
  if (raw === 'm' || raw === 'male' || raw === 'masculin' || raw === 'homme') return 'M';
  if (raw === 'f' || raw === 'female' || raw === 'féminin' || raw === 'feminin' || raw === 'femme') {
    return 'F';
  }
  return '';
}

const STUDENT_STATUS_LABELS: Record<string, string> = {
  active: 'Actif',
  pending: 'En attente',
  transferred: 'Transféré',
  graduated: 'Diplômé',
  inactive: 'Inactif',
};

export function bulletinStatusLabel(value: string | null | undefined): string {
  const raw = String(value ?? '').trim().toLowerCase();
  return STUDENT_STATUS_LABELS[raw] ?? (raw ? String(value) : '');
}

/** « NOM Prénoms » tel qu'imprimé sur le bulletin. */
export function bulletinStudentName(student: Pick<BulletinStudentInput, 'firstName' | 'lastName' | 'matricule'>): string {
  const full = `${student.lastName || ''} ${student.firstName || ''}`.trim();
  return full || student.matricule || '';
}

// ------------------------------------------------------------
// Construction des objets window.BULLETINS
// ------------------------------------------------------------

export interface BulletinGradeInput extends BulletinGradeValues {
  studentId: string;
  subjectId: string;
}

export interface BulletinSummaryInput {
  studentId: string;
  retards: number | null;
  absences: number | null;
  sanctions: string | null;
  observations: string | null;
  travail: string | null;
  conduite: string | null;
  assiduite: string | null;
  lieuEdition: string | null;
  dateEdition: string | null;
  /** Distinction : 'inherit' = configuration, 'auto' = calculée, sinon imposée. */
  distinction: DistinctionChoice;
  /** Appréciation de la moyenne : 'inherit' = configuration, sinon auto/custom/blank. */
  generalAppreciationMode: AppreciationChoice;
  generalAppreciation: string | null;
}

export const EMPTY_SUMMARY_INPUT: Omit<BulletinSummaryInput, 'studentId'> = {
  retards: null,
  absences: null,
  sanctions: null,
  observations: null,
  travail: null,
  conduite: null,
  assiduite: null,
  lieuEdition: null,
  dateEdition: null,
  distinction: 'inherit',
  generalAppreciationMode: 'inherit',
  generalAppreciation: null,
};

export interface BulletinGradePayload {
  inter1?: number | null;
  inter2?: number | null;
  inter3?: number | null;
  dev?: number | null;
  compo?: number | null;
  rang?: string;
  professeur?: string;
  appreciation?: string;
}

export interface BulletinPayload {
  fourEqualScores?: boolean;
  student: {
    nom: string;
    classe: string;
    effectif: string;
    sexe: string;
    matricule: string;
    naissance: string;
    lieu: string;
    statut: string;
    annee: string;
    periode: string;
  };
  grades: Record<string, BulletinGradePayload>;
  summary: {
    rang: string;
    rankedCount?: number;
    rankSuffix?: string;
    incomplete?: boolean;
    provisionalAverage?: number | null;
    moyenneClasse: number | null;
    plusForte: number | null;
    plusFaible: number | null;
    retards?: number;
    absences?: number;
    sanctions: string;
    observations: string;
    travail: string;
    conduite: string;
    assiduite: string;
    lieuEdition: string;
    dateEdition: string;
    /** Distinction imposée par l'admin ('none' = aucune ; absent = automatique). */
    distinction?: BulletinDistinction;
    /** Contrôle de la pastille d'appréciation de la moyenne (auto si absent). */
    appreciationGeneraleMode?: 'custom' | 'blank';
    appreciationGenerale?: string;
  };
}

export interface BulletinRow {
  student: BulletinStudentInput;
  grades: Record<string, BulletinGradeValues>;
  summary: BulletinSummaryInput | null;
  moyenne: number | null;
  rang: string;
  missingSubjects: string[];
  rankSuffix: string;
  provisionalAverage: number | null;
}

export interface BuildBulletinsOptions {
  students: BulletinStudentInput[];
  grades: BulletinGradeInput[];
  summaries: BulletinSummaryInput[];
  className: string;
  academicYearName: string;
  period: BulletinPeriodKey;
  /** Enseignant par matière (clé = id de matière, ex. « math »). */
  professorsBySubject?: Record<string, string>;
  /** Configuration globale du bulletin (classe + année + période). */
  config?: BulletinConfig;
}

export interface BuildBulletinsResult {
  bulletins: BulletinPayload[];
  rows: BulletinRow[];
  classStats: {
    effectif: number;
    moyenneClasse: number | null;
    plusForte: number | null;
    plusFaible: number | null;
  };
}


/**
 * Assemble les données complètes : notes, rangs (matière + général) et
 * statistiques de la classe. Une entrée de `bulletins` = une page.
 */
export function buildBulletinData(options: BuildBulletinsOptions): BuildBulletinsResult {
  const { students, className, academicYearName, period, professorsBySubject = {} } = options;
  const config: BulletinConfig = options.config ?? DEFAULT_BULLETIN_CONFIG;
  const periodLabel = BULLETIN_PERIODS[period].label;
  const fourEqualScores = isSixthGradeBulletin(className);

  const gradeMap = new Map<string, Record<string, BulletinGradeValues>>();
  for (const student of students) {
    const perStudent: Record<string, BulletinGradeValues> = {};
    for (const subject of BULLETIN_SUBJECTS) perStudent[subject.id] = { ...EMPTY_GRADE_VALUES };
    gradeMap.set(student.id, perStudent);
  }
  for (const grade of options.grades) {
    const perStudent = gradeMap.get(grade.studentId);
    if (!perStudent || !(grade.subjectId in perStudent)) continue;
    perStudent[grade.subjectId] = {
      inter1: grade.inter1,
      inter2: grade.inter2,
      inter3: grade.inter3,
      dev: grade.dev,
      compo: grade.compo,
      professeur: grade.professeur,
      appreciation: grade.appreciation,
      appreciationMode: grade.appreciationMode ?? 'auto',
    };
  }

  // Distinguer l'affichage et le calcul officiels de la saisie des notes brutes.
  const printGradeMap = new Map(Array.from(gradeMap, ([studentId, grades]) => [
    studentId,
    Object.fromEntries(Object.entries(grades).map(([id, values]) => [
      id, bulletinDisplayGrades(className, id, values),
    ])),
  ]));

  const summaryByStudent = new Map<string, BulletinSummaryInput>();
  for (const summary of options.summaries) summaryByStudent.set(summary.studentId, summary);

  // Notes /20 par élève et par matière (formule du gabarit).
  const subjectNotes = new Map<string, Record<string, number | null>>();
  for (const student of students) {
    const perStudent = printGradeMap.get(student.id)!;
    const notes: Record<string, number | null> = {};
    for (const subject of BULLETIN_SUBJECTS) {
      const values = perStudent[subject.id];
      notes[subject.id] = fourEqualScores && subject.group !== 'opt' && !hasCompleteSixthSubject(values)
        ? null : computeBulletinSubject(values, fourEqualScores).note;
    }
    subjectNotes.set(student.id, notes);
  }

  // Rangs par matière (tous les élèves de la classe).
  const subjectRanks = new Map<string, Record<string, string>>();
  for (const student of students) subjectRanks.set(student.id, {});
  for (const subject of BULLETIN_SUBJECTS) {
    const scores = students.map((student) => subjectNotes.get(student.id)![subject.id] ?? null);
    const ranks = competitionRanks(scores);
    students.forEach((student, index) => {
      const rank = ranks[index];
      if (rank !== null) subjectRanks.get(student.id)![subject.id] = ordinalRank(rank);
    });
  }

  // Moyennes générales et rang général.
  const averages = students.map((student) =>
    computeBulletinAverage(printGradeMap.get(student.id)!, fourEqualScores),
  );
  const generalRanks = competitionRanks(averages);
  const equalRanks = new Map<number, number[]>();
  generalRanks.forEach((rank, index) => {
    if (rank === null) return;
    const peers = equalRanks.get(rank) ?? [];
    peers.push(index);
    equalRanks.set(rank, peers);
  });
  const rankSuffixes = new Map<number, string>();
  for (const peers of equalRanks.values()) {
    if (peers.length < 2) continue;
    peers.sort((a, b) => bulletinStudentName(students[a]).localeCompare(bulletinStudentName(students[b]), 'fr', { sensitivity: 'base' })
      || students[a].id.localeCompare(students[b].id));
    peers.forEach((index, offset) => {
      let suffix = '';
      for (let n = offset + 1; n > 0; n = Math.floor((n - 1) / 26)) {
        suffix = String.fromCharCode(65 + (n - 1) % 26) + suffix;
      }
      rankSuffixes.set(index, suffix);
    });
  }

  const numericAverages = averages.filter((value): value is number => value !== null);
  const classStats = {
    effectif: students.length,
    moyenneClasse:
      numericAverages.length > 0
        ? round2(numericAverages.reduce((sum, value) => sum + value, 0) / numericAverages.length)
        : null,
    plusForte: numericAverages.length > 0 ? round2(Math.max(...numericAverages)) : null,
    plusFaible: numericAverages.length > 0 ? round2(Math.min(...numericAverages)) : null,
  };

  const bulletins: BulletinPayload[] = [];
  const rows: BulletinRow[] = [];

  students.forEach((student, index) => {
    const perStudent = gradeMap.get(student.id)!;
    const summary = summaryByStudent.get(student.id) ?? null;
    const rankValue = generalRanks[index];
    const rang = rankValue !== null ? ordinalRank(rankValue) : '';
    const rankSuffix = rankSuffixes.get(index) ?? '';
    const missingSubjects = fourEqualScores ? BULLETIN_SUBJECTS
      .filter(subject => subject.group !== 'opt' && !hasCompleteSixthSubject(perStudent[subject.id]))
      .map(subject => subject.id) : [];
    const provisionalAverage = missingSubjects.length > 0
      ? computeBulletinAverage(printGradeMap.get(student.id)!, fourEqualScores, true) : null;

    const gradesPayload: Record<string, BulletinGradePayload> = {};
    for (const subject of BULLETIN_SUBJECTS) {
      const values = printGradeMap.get(student.id)![subject.id];
      const note = subjectNotes.get(student.id)![subject.id];
      // Appréciation imprimée : réglage individuel, sinon configuration globale.
      // 'blank' → espace (case vide pour écriture manuscrite, sans modifier le
      // gabarit qui retombe sinon sur l'appréciation calculée).
      let appreciationPrint = '';
      const appreciationChoice: AppreciationChoice = values.appreciationMode || 'inherit';
      if (appreciationChoice === 'blank') {
        appreciationPrint = ' ';
      } else if (appreciationChoice === 'custom') {
        const customText = (values.appreciation || '').trim();
        appreciationPrint = customText ? values.appreciation || '' : ' ';
      } else if (appreciationChoice === 'inherit') {
        const mode = config.subjectAppreciationModes?.[subject.id] || config.defaultAppreciationMode || 'auto';
        if (mode === 'blank') {
          appreciationPrint = ' ';
        } else if (mode === 'custom') {
          const defaultText = (config.subjectAppreciations?.[subject.id] || '').trim();
          appreciationPrint = defaultText ? config.subjectAppreciations[subject.id] : ' ';
        }
      }
      gradesPayload[subject.id] = {
        inter1: values.inter1,
        inter2: values.inter2,
        inter3: values.inter3,
        dev: values.dev,
        compo: values.compo,
        rang: note !== null ? subjectRanks.get(student.id)![subject.id] ?? '' : '',
        professeur: values.professeur || professorsBySubject[subject.id] || '',
        appreciation: appreciationPrint,
      };
    }

    // Distinction : choix individuel, sinon configuration globale.
    const distinctionChoice: DistinctionChoice = summary?.distinction || 'inherit';
    let effectiveDistinction: BulletinDistinction | null;
    if (distinctionChoice === 'auto') effectiveDistinction = null;
    else if (distinctionChoice !== 'inherit') effectiveDistinction = distinctionChoice;
    else effectiveDistinction = config.defaultDistinction ?? null;

    // Appréciation de la moyenne générale : individuel, sinon configuration.
    const generalChoice: AppreciationChoice = summary?.generalAppreciationMode || 'inherit';
    let generalMode: 'custom' | 'blank' | null = null;
    let generalText = '';
    if (generalChoice === 'blank') generalMode = 'blank';
    else if (generalChoice === 'custom') {
      const text = (summary?.generalAppreciation || '').trim();
      if (text) {
        generalMode = 'custom';
        generalText = summary?.generalAppreciation || '';
      } else generalMode = 'blank';
    } else if (generalChoice === 'inherit') {
      if (config.generalAppreciationMode === 'blank') generalMode = 'blank';
      else if (config.generalAppreciationMode === 'custom') {
        const text = (config.generalAppreciation || '').trim();
        if (text) {
          generalMode = 'custom';
          generalText = config.generalAppreciation || '';
        } else generalMode = 'blank';
      }
    }

    const lieuEdition = summary?.lieuEdition || config.lieuEdition || '';
    const dateEdition = summary?.dateEdition || config.dateEdition || '';

    bulletins.push({
      fourEqualScores,
      student: {
        nom: bulletinStudentName(student),
        classe: className,
        effectif: String(students.length),
        sexe: bulletinGenderLabel(student.gender),
        matricule: student.matricule || '',
        naissance: formatBulletinDate(student.dateOfBirth),
        lieu: student.lieuNaissance || '',
        statut: bulletinStatusLabel(student.status),
        annee: academicYearName,
        periode: periodLabel,
      },
      grades: gradesPayload,
      summary: {
        rang,
        rankSuffix,
        ...(fourEqualScores ? { rankedCount: numericAverages.length, incomplete: missingSubjects.length > 0, provisionalAverage } : {}),
        moyenneClasse: classStats.moyenneClasse,
        plusForte: classStats.plusForte,
        plusFaible: classStats.plusFaible,
        ...(summary?.retards !== null && summary?.retards !== undefined
          ? { retards: summary.retards }
          : {}),
        ...(summary?.absences !== null && summary?.absences !== undefined
          ? { absences: summary.absences }
          : {}),
        sanctions: summary?.sanctions || '',
        observations: summary?.observations || '',
        travail: summary?.travail || '',
        conduite: summary?.conduite || '',
        assiduite: summary?.assiduite || '',
        lieuEdition,
        dateEdition,
        ...(effectiveDistinction ? { distinction: effectiveDistinction } : {}),
        ...(generalMode
          ? {
              appreciationGeneraleMode: generalMode,
              appreciationGenerale: generalText,
            }
          : {}),
      },
    });

    rows.push({
      student,
      grades: perStudent,
      summary,
      moyenne: averages[index],
      rang,
      missingSubjects,
      rankSuffix,
      provisionalAverage,
    });
  });

  return { bulletins, rows, classStats };
}


// ------------------------------------------------------------
// Injection dans le gabarit
// ------------------------------------------------------------

/**
 * Injecte `window.BULLETINS` dans le gabarit, au niveau du marqueur
 * au marqueur __DATA_HOOK__. Le reste du fichier n est PAS modifie.
 */
export function injectBulletinData(templateHtml: string, bulletins: BulletinPayload[]): string {
  if (!templateHtml.includes(BULLETIN_DATA_HOOK)) {
    throw new Error('Marqueur de données introuvable dans le modèle de bulletin.');
  }
  const json = JSON.stringify(bulletins)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
  const injection = `window.BULLETINS = ${json};`;
  let html = templateHtml.replace(BULLETIN_DATA_HOOK, () => injection);

  // Post-traitement (sans modifier le gabarit) : distinction imposée par
  // l'admin + pastille d'appréciation de la moyenne (personnalisée ou masquée).
  // Le script fonctionne sur le DOM déjà rendu par le moteur du gabarit.
  const overrideScript = `<script>
(function () {
  try {
    var pages = document.querySelectorAll('#root > section.page');
    var list = window.BULLETINS || [];
    var rank = { none: -1, hon: 0, enc: 1, fel: 2 };
    for (var i = 0; i < pages.length; i++) {
      var page = pages[i];
      var sm = (list[i] && list[i].summary) || {};
      if (sm.distinction && Object.prototype.hasOwnProperty.call(rank, sm.distinction)) {
        var want = rank[sm.distinction];
        var boxes = page.querySelectorAll('.decision .chk span i');
        for (var b = 0; b < boxes.length; b++) {
          if (b === want) boxes[b].classList.add('on');
          else boxes[b].classList.remove('on');
        }
      }
      var gen = page.querySelector('.avg .rk .m');
      if (gen && sm.appreciationGeneraleMode) {
        if (sm.appreciationGeneraleMode === 'blank') gen.style.display = 'none';
        else if (sm.appreciationGeneraleMode === 'custom') {
          gen.textContent = sm.appreciationGenerale || '';
        }
      }
    }
  } catch (e) {}
})();
</script>`;

  if (html.includes('</body>')) {
    html = html.replace('</body>', () => `${overrideScript}\n</body>`);
  } else {
    html += overrideScript;
  }
  return html;
}

// ------------------------------------------------------------
// Élève fictif (test de rendu du gabarit)
// ------------------------------------------------------------

export interface DemoBulletinOptions {
  /** Notes fictives, facultatives (par défaut : jeu de démonstration). */
  grades?: Record<string, Partial<BulletinGradeValues>>;
  className?: string;
  academicYearName?: string;
  period?: BulletinPeriodKey;
}

/** Un élève fictif avec des notes réalistes pour vérifier le rendu. */
export function buildDemoBulletin(options: DemoBulletinOptions = {}): BulletinPayload[] {
  const students: BulletinStudentInput[] = [
    {
      id: 'demo-eleve-1',
      matricule: 'ALB-2026-DEMO',
      firstName: 'Ama',
      lastName: 'KODJO',
      gender: 'F',
      dateOfBirth: '2012-05-14',
      status: 'active',
      lieuNaissance: 'Lomé',
    },
  ];

  const demoGrades: Record<string, Partial<BulletinGradeValues>> = options.grades ?? {
    fr: { inter1: 12, inter2: 14, inter3: 15, dev: 13.5, compo: 14 },
    ang: { inter1: 10, inter2: 11, inter3: 12, dev: 11, compo: 10.5 },
    hg: { inter1: 12, inter2: 13, inter3: 11, dev: 12, compo: 12.5 },
    ecm: { inter1: 14, inter2: 15, inter3: 14, dev: 13, compo: 15 },
    math: { inter1: 8, inter2: 10, inter3: 12, dev: 11, compo: 9.5 },
    pct: { inter1: 11, inter2: 12, inter3: 10, dev: 11, compo: 12 },
    svt: { inter1: 13, inter2: 12, inter3: 14, dev: 13, compo: 13.5 },
    eps: { inter1: 15, inter2: 16, inter3: 15, dev: 16, compo: 15 },
    des: { inter1: 14, inter2: 15, inter3: 16, dev: 15, compo: 14 },
  };

  const grades: BulletinGradeInput[] = [];
  for (const subject of BULLETIN_SUBJECTS) {
    const values = demoGrades[subject.id];
    if (!values) continue;
    grades.push({
      studentId: 'demo-eleve-1',
      subjectId: subject.id,
      ...EMPTY_GRADE_VALUES,
      ...values,
    });
  }

  const summaries: BulletinSummaryInput[] = [
    {
      studentId: 'demo-eleve-1',
      retards: 1,
      absences: 4,
      sanctions: null,
      observations: 'Élève sérieuse et régulière. Poursuivez les efforts en mathématiques.',
      travail: 'Bon',
      conduite: 'Très bonne',
      assiduite: 'Régulière',
      lieuEdition: null,
      dateEdition: null,
      distinction: 'inherit',
      generalAppreciationMode: 'inherit',
      generalAppreciation: null,
    },
  ];

  const { bulletins } = buildBulletinData({
    students,
    grades,
    summaries,
    className: options.className ?? '6ème A',
    academicYearName: options.academicYearName ?? '2026-2027',
    period: options.period ?? DEFAULT_BULLETIN_PERIOD,
    professorsBySubject: {
      fr: 'M. Kossi ADJOVI',
      ang: 'Mme Akouvi MENSAH',
      math: 'M. Ibrahim LIMAN',
    },
  });
  return bulletins;
}


// Preserve the published class ranks. Ties retain the original class order.
export function orderBulletinEntries<T>(rows: readonly { student: { id: string }; moyenne: number | null }[], bulletins: readonly T[], studentIds?: readonly string[]) {
  const selected = studentIds ? new Set(studentIds) : null;
  const entries = rows.flatMap((row, index) => !selected || selected.has(row.student.id) ? [{ row, bulletin: bulletins[index] }] : []);
  if (selected && entries.length !== selected.size) return null;
  const score = (value: number | null) => value ?? -1;
  return entries.sort((a, b) => score(b.row.moyenne) - score(a.row.moyenne)).map(({ bulletin }) => bulletin);
}
