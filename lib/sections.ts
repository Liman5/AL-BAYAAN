// ============================================================
// AL-BAYAAN — Sections de l'établissement
//
// L'école est scindée en sections (anglais, arabe, français, coran).
//   * une CLASSE appartient à 0, 1 ou plusieurs sections
//     (une classe « fusionnée » peut donc accueillir des élèves de
//     plusieurs sections) ;
//   * un ÉLÈVE peut suivre plusieurs sections en même temps ;
//   * un ENSEIGNANT peut être rattaché à plusieurs sections et voit
//     alors tous les élèves de ces sections.
//
// Les tables sont créées par prisma/sql/36-sections.sql.
// ============================================================

export const SECTION_CODES = ['english', 'arabic', 'french', 'quran'] as const;
export type SectionCode = (typeof SECTION_CODES)[number];

/** Sections créées par la migration 36 (l'administration peut les renommer). */
export const DEFAULT_SECTION_SEEDS: Array<{
  code: SectionCode;
  name: string;
  description: string;
  color: string;
}> = [
  {
    code: 'english',
    name: 'Section anglaise',
    description: 'Élèves scolarisés uniquement en anglais.',
    color: 'blue',
  },
  {
    code: 'arabic',
    name: 'Section arabe',
    description: 'Élèves scolarisés en arabe.',
    color: 'emerald',
  },
  {
    code: 'french',
    name: 'Section française',
    description: 'Élèves scolarisés en français.',
    color: 'violet',
  },
  {
    code: 'quran',
    name: 'Section coran',
    description: 'Apprentissage et lecture du Coran (cours du jour et dames).',
    color: 'amber',
  },
];

export type SectionColor =
  | 'emerald'
  | 'blue'
  | 'violet'
  | 'amber'
  | 'rose'
  | 'slate';

export const SECTION_COLOR_OPTIONS: SectionColor[] = [
  'emerald',
  'blue',
  'violet',
  'amber',
  'rose',
  'slate',
];

interface SectionPalette {
  /** Pastille pleine (points, petits cercles). */
  dot: string;
  /** Badge (fond clair + texte foncé). */
  badge: string;
  /** Carte / en-tête de section. */
  card: string;
  /** Bouton actif. */
  active: string;
  /** Barre de progression / accent. */
  bar: string;
}

const PALETTES: Record<SectionColor, SectionPalette> = {
  emerald: {
    dot: 'bg-emerald-500',
    badge: 'bg-emerald-100 text-emerald-800 ring-emerald-200',
    card: 'from-emerald-500 to-teal-600',
    active: 'bg-emerald-600 text-white',
    bar: 'bg-emerald-500',
  },
  blue: {
    dot: 'bg-blue-500',
    badge: 'bg-blue-100 text-blue-800 ring-blue-200',
    card: 'from-blue-500 to-indigo-600',
    active: 'bg-blue-600 text-white',
    bar: 'bg-blue-500',
  },
  violet: {
    dot: 'bg-violet-500',
    badge: 'bg-violet-100 text-violet-800 ring-violet-200',
    card: 'from-violet-500 to-fuchsia-600',
    active: 'bg-violet-600 text-white',
    bar: 'bg-violet-500',
  },
  amber: {
    dot: 'bg-amber-500',
    badge: 'bg-amber-100 text-amber-900 ring-amber-200',
    card: 'from-amber-400 to-orange-500',
    active: 'bg-amber-500 text-white',
    bar: 'bg-amber-500',
  },
  rose: {
    dot: 'bg-rose-500',
    badge: 'bg-rose-100 text-rose-800 ring-rose-200',
    card: 'from-rose-500 to-red-600',
    active: 'bg-rose-600 text-white',
    bar: 'bg-rose-500',
  },
  slate: {
    dot: 'bg-slate-500',
    badge: 'bg-slate-100 text-slate-700 ring-slate-200',
    card: 'from-slate-500 to-slate-700',
    active: 'bg-slate-700 text-white',
    bar: 'bg-slate-500',
  },
};

export function sectionPalette(color?: string | null): SectionPalette {
  const key = (color || 'emerald') as SectionColor;
  return PALETTES[key] || PALETTES.emerald;
}

export interface SectionSummary {
  id: string;
  code: string;
  name: string;
  description: string | null;
  color: string;
  sortOrder: number;
  isActive: boolean;
  counts: { students: number; classes: number; teachers: number };
  studentIds: string[];
  classIds: string[];
  teacherIds: string[];
}

/** Élève, classe ou enseignant rattaché à des sections. */
export interface SectionMember {
  id: string;
  name: string;
  matricule: string;
  subtitle: string;
  sectionIds: string[];
}

export interface SectionsPayload {
  sections: SectionSummary[];
  students: SectionMember[];
  classes: SectionMember[];
  teachers: SectionMember[];
  academicYear: { id: string; name: string } | null;
  /** `true` quand prisma/sql/36-sections.sql n'a pas encore été exécuté. */
  migrationRequired: boolean;
  message?: string;
}

/** Nom affichable d'un identifiant d'élève / classe / enseignant. */
export function memberInitials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .map((part) => part[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || '?'
  );
}

/** Drapeau / emoji d'affichage par code de section (facultatif). */
export const SECTION_ICONS: Record<string, string> = {
  english: '🇬🇧',
  arabic: '🕌',
  french: '🇫🇷',
  quran: '📖',
};

/** Libellés des niveaux de classe (table `classes.level`). */
export const CLASS_LEVEL_LABELS: Record<string, string> = {
  preschool: 'Maternelle',
  primary: 'Primaire',
  middle_school: 'Collège',
  high_school: 'Lycée',
};

export function classLevelLabel(level?: string | null) {
  if (!level) return '';
  return CLASS_LEVEL_LABELS[level] || level;
}

/** `true` si l'erreur PostgREST vient d'une table absente (migration non lancée). */
export function isMissingTableError(message?: string | null) {
  if (!message) return false;
  const lower = message.toLowerCase();
  return (
    lower.includes('does not exist') ||
    lower.includes("could not find the table") ||
    (lower.includes('relation') && lower.includes('not exist'))
  );
}
