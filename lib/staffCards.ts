// ============================================================
// AL-BAYAAN — Module « Cartes d'identité » du personnel
//
// Types et helpers partagés entre les routes API (service_role)
// et l'interface (administration + espace enseignant).
//
// Le design de la carte vient de cartes-al-bayaan/cards.html :
//   1 unité de design = 1 pt du document Canva d'origine,
//   largeur carte   = 85,6 mm (format CR80),
//   largeur design  = 242,88 pt  →  --u = 85,6 mm / 242,88.
// ============================================================

export type StaffCardRole = 'teacher' | 'headmaster';

/**
 * Fenêtre photo (voir `.card-photo` dans app/globals.css) : la photo est
 * placée SOUS le cadre `photo_frame.png` qui masque ses bords et dessine
 * les coins arrondis. Aucun arrondi n'est appliqué à la photo elle-même.
 * Équivalent en points du design d'origine (242,88 × 153 pt) :
 * left 155,0 / top 51,7 / width 70,9 / height 79,3.
 */
export const CARD_PHOTO_WINDOW = {
  left: 63.8,
  top: 33.8,
  width: 29.2,
  height: 51.8,
} as const;

/** Dimensions du design d'origine (points) — carte CR80 85,6 × 54 mm. */
const CARD_DESIGN_SIZE_PT = { width: 242.88, height: 153 } as const;

/**
 * Format de la fenêtre photo : largeur / hauteur ≈ 0,895 (portrait).
 *
 * C'est le format utilisé par le recadrage AVANT téléversement : la
 * photo envoyée remplit ainsi exactement le cadre de la carte, sans
 * déformation ni second rognage.
 */
export const CARD_PHOTO_ASPECT = Number(
  (
    ((CARD_PHOTO_WINDOW.width / 100) * CARD_DESIGN_SIZE_PT.width) /
    ((CARD_PHOTO_WINDOW.height / 100) * CARD_DESIGN_SIZE_PT.height)
  ).toFixed(4),
);

/**
 * Taille de l'image recadrée envoyée au serveur : 600 px de large,
 * soit ≈ 600 dpi sur la carte (fenêtre de 70,9 × 79,3 pt).
 */
export const CARD_PHOTO_OUTPUT_PX = {
  width: 600,
  height: Math.round(600 / CARD_PHOTO_ASPECT),
} as const;

/**
 * Largeur maximale des champs du recto, en % de la largeur de la carte :
 * le texte s'arrête avant la fenêtre photo (63,8 %) au lieu de passer
 * dessous. Au-delà, la police est réduite puis le texte est tronqué (« … »).
 */
export const CARD_FIELD_MAX_WIDTH = 28.4;

/** Largeur maximale du numéro d'ID (il commence plus à gauche). */
export const CARD_ID_MAX_WIDTH = 42;

/**
 * « Academic Year » du verso : le texte n'est plus dans l'image, il est
 * dessiné par le code à partir de l'année scolaire active.
 * Valeurs mesurées sur le verso d'origine (carte 242,88 × 153 pt).
 */
export const CARD_VERSO_YEAR = {
  centerXPercent: 48.66,
  topPt: 6.2,
  sizePt: 10,
} as const;

/** « 2026-2027 » → « Academic Year: 2026–2027 ». */
export function formatAcademicYearLabel(name?: string | null): string {
  const raw = String(name || '').trim();
  if (!raw) return '';
  const pretty = raw.replace(/\s*[-–—/]\s*/, '–');
  return `Academic Year: ${pretty}`;
}

export interface StaffCardPerson {
  profileId: string; // teacher_profiles.id
  userId: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  dateOfBirth: string | null; // « AAAA-MM-JJ »
  gender: 'M' | 'F' | null;
  profession: string | null;
  address: string | null;
  idNumber: string | null;
  role: StaffCardRole;
  photoUrl: string | null;
  status: string;
  matricule: string;
}

/**
 * Objet transmis à `window.generateQR(person)`.
 * Les clés sont celles de cards.html / teachers.json pour que le
 * générateur de QR puisse être branché sans adaptation.
 */
export interface LegacyCardPerson {
  first_name: string;
  last_name: string;
  dob: string;
  gender: string;
  profession: string;
  address: string;
  mobile: string;
  id_number: string;
  role: StaffCardRole;
  photo: string;
}

/** Colonnes Supabase utiles au module (avec le profil utilisateur lié). */
export const STAFF_CARD_COLUMNS =
  'id, user_id, matricule, status, gender, id_number, date_of_birth, profession, address, ' +
  'staff_role, photo_url, school_id, users (first_name, last_name, email, phone, avatar_url)';

export function normaliseGender(value: unknown): 'M' | 'F' | null {
  const raw = String(value ?? '').trim().toLowerCase();
  if (raw === 'm' || raw === 'male' || raw === 'masculin' || raw === 'homme') return 'M';
  if (raw === 'f' || raw === 'female' || raw === 'féminin' || raw === 'feminin' || raw === 'femme') {
    return 'F';
  }
  return null;
}

export function normaliseRole(value: unknown): StaffCardRole {
  return String(value ?? '').trim().toLowerCase() === 'headmaster' ? 'headmaster' : 'teacher';
}

/** Traduit une ligne `teacher_profiles` (avec `users`) en objet de carte. */
export function mapStaffCardRow(row: any): StaffCardPerson {
  const user = Array.isArray(row?.users) ? row.users[0] : row?.users;
  return {
    profileId: String(row?.id ?? ''),
    userId: String(row?.user_id ?? ''),
    firstName: String(user?.first_name ?? ''),
    lastName: String(user?.last_name ?? ''),
    email: String(user?.email ?? ''),
    phone: user?.phone ? String(user.phone) : null,
    dateOfBirth: row?.date_of_birth ? String(row.date_of_birth).slice(0, 10) : null,
    gender: normaliseGender(row?.gender),
    profession: row?.profession ? String(row.profession) : null,
    address: row?.address ? String(row.address) : null,
    idNumber: row?.id_number ? String(row.id_number) : null,
    role: normaliseRole(row?.staff_role),
    photoUrl: row?.photo_url
      ? String(row.photo_url)
      : user?.avatar_url
        ? String(user.avatar_url)
        : null,
    status: String(row?.status ?? 'active'),
    matricule: String(row?.matricule ?? ''),
  };
}

/** « 2000-01-01 » → « 01/01/2000 » (format imprimé sur la carte). */
export function formatCardDate(iso: string | null): string {
  if (!iso) return '';
  const match = iso.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return iso;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

/**
 * Découpe un champ téléphone pouvant contenir DEUX numéros.
 *
 * Le champ `users.phone` reste un seul champ libre : lorsque l'école y
 * saisit deux numéros (séparés par « / », « | », « ; », « , », un saut de
 * ligne ou « et »), la carte imprime le second **sous** le premier — sans
 * jamais déborder sur le numéro d'ID.
 */
export function splitPhoneNumbers(value: string | null | undefined): string[] {
  const raw = String(value ?? '').trim();
  if (!raw) return [];

  return raw
    .split(/\s*(?:\/|\||;|,|\r?\n|\s+et\s+)\s*/i)
    .map((part) => part.trim())
    .filter(Boolean)
    .slice(0, 2);
}

export function genderCardLabel(gender: 'M' | 'F' | null): string {
  if (gender === 'M') return 'Male';
  if (gender === 'F') return 'Female';
  return '';
}

export function roleCardLabel(role: StaffCardRole): string {
  return role === 'headmaster' ? 'Headmaster' : 'Teacher';
}

/** Objet compatible avec `window.generateQR(person)` de cards.html. */
export function toLegacyCardPerson(person: StaffCardPerson): LegacyCardPerson {
  return {
    first_name: person.firstName,
    last_name: person.lastName,
    dob: formatCardDate(person.dateOfBirth),
    gender: genderCardLabel(person.gender),
    profession: person.profession ?? '',
    address: person.address ?? '',
    mobile: person.phone ?? '',
    id_number: person.idNumber ?? '',
    role: person.role,
    photo: person.photoUrl ?? '',
  };
}

/** Fond recto à utiliser selon le rôle. */
export function cardTemplateFor(role: StaffCardRole): string {
  return role === 'headmaster'
    ? '/staff-cards/templates/recto_headmaster.png'
    : '/staff-cards/templates/recto_teacher.png';
}

export const CARD_BACK_TEMPLATE = '/staff-cards/templates/verso.png';

/** Cadre vert transparent (coins arrondis) posé par-dessus la photo. */
export const CARD_PHOTO_FRAME_TEMPLATE = '/staff-cards/templates/photo_frame.png';

/** Message affiché si la migration 32 n'a pas encore été exécutée. */
export const STAFF_CARD_MIGRATION_HINT =
  'Colonnes de la carte d’identité absentes : exécutez « npm run db:sql prisma/sql/32-staff-id-cards.sql ».';

/** Détecte les erreurs « colonne inconnue » de PostgREST et les reformule. */
export function staffCardMigrationError(message?: string): string | null {
  const text = String(message || '');
  if (
    text.includes('does not exist') ||
    text.includes('schema cache') ||
    text.includes('PGRST204') ||
    text.includes('column')
  ) {
    return STAFF_CARD_MIGRATION_HINT;
  }
  return null;
}

/** Recherche libre sur une personne (nom, ID, profession...). */
export function matchesStaffCardSearch(person: StaffCardPerson, search: string): boolean {
  const needle = search.trim().toLowerCase();
  if (!needle) return true;
  return [
    person.firstName,
    person.lastName,
    person.idNumber,
    person.profession,
    person.address,
    person.phone,
    person.matricule,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .includes(needle);
}
