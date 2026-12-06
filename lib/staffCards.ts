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

export type PhotoBox = [number, number, number, number];

/** Cadre photo par défaut (celui de cards.html quand photo_box est absent). */
export const DEFAULT_PHOTO_BOX: PhotoBox = [153, 52, 72, 90];

/** Largeur du design d'origine en points (voir --u dans cards.html). */
export const DESIGN_WIDTH_PT = 242.88;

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
  photoBox: PhotoBox | null;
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
  photo_box: PhotoBox;
}

/** Colonnes Supabase utiles au module (avec le profil utilisateur lié). */
export const STAFF_CARD_COLUMNS =
  'id, user_id, matricule, status, gender, id_number, date_of_birth, profession, address, ' +
  'staff_role, photo_url, photo_box, school_id, users (first_name, last_name, email, phone, avatar_url)';

export function normalisePhotoBox(value: unknown): PhotoBox | null {
  let candidate = value;
  if (typeof candidate === 'string') {
    try {
      candidate = JSON.parse(candidate);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(candidate) || candidate.length !== 4) return null;
  const numbers = candidate.map((item) => Number(item));
  if (numbers.some((number) => !Number.isFinite(number))) return null;
  return numbers as PhotoBox;
}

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
    photoBox: normalisePhotoBox(row?.photo_box),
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
    photo_box: person.photoBox ?? DEFAULT_PHOTO_BOX,
  };
}

/** Fond recto à utiliser selon le rôle. */
export function cardTemplateFor(role: StaffCardRole): string {
  return role === 'headmaster'
    ? '/staff-cards/templates/recto_headmaster.png'
    : '/staff-cards/templates/recto_teacher.png';
}

export const CARD_BACK_TEMPLATE = '/staff-cards/templates/verso.png';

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
