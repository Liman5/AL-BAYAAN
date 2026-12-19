import { randomUUID } from 'crypto';
import { NextResponse } from 'next/server';
import { parseTeacherSubjects } from '@/lib/teacherSubjects';
import { requireVerifiedAdmin } from '@/lib/verifiedAdmin';
import { requireAdmin } from '@/lib/adminGuard';
import { getAdminClient } from '@/lib/terminalAuth';
import { applyStaffCardUpdates } from '@/lib/staffCardUpdates';
import { normaliseGender, normaliseRole } from '@/lib/staffCards';
import { ensureStaffIdNumber, nextStaffIdNumber, staffIdNumberTaken } from '@/lib/staffIdNumbers';
import {
  STAFF_CARD_COLUMNS,
  mapStaffCardRow,
  staffCardMigrationError as migrationError,
} from '@/lib/staffCards';

// ============================================================
// API — Cartes d'identité du personnel (administration)
//
// GET   → toutes les personnes (l'administration voit toutes les cartes)
//         + les réglages du verso (année scolaire, expiration)
// POST  → création d'un membre du personnel : la carte apparaît
//         immédiatement, avec un numéro d'ID attribué automatiquement
// PATCH → modification d'une personne : nom, date de naissance, sexe,
//         profession, adresse, téléphone, numéro d'ID, rôle, photo.
//
// Accès : clé service_role + garde administrateur (profil `admins`).
// ============================================================

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function loadPerson(supabase: ReturnType<typeof getAdminClient>, profileId: string) {
  const { data, error } = await supabase
    .from('teacher_profiles')
    .select(STAFF_CARD_COLUMNS)
    .eq('id', profileId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ? mapStaffCardRow(data) : null;
}

export async function GET() {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  try {
    const supabase = getAdminClient();

    let query = supabase.from('teacher_profiles').select(STAFF_CARD_COLUMNS);
    if (guard.admin.schoolId) {
      query = query.or(`school_id.eq.${guard.admin.schoolId},school_id.is.null`);
    }

    const { data, error } = await query;

    if (error) {
      return NextResponse.json(
        { success: false, message: migrationError(error.message) || error.message },
        { status: 400 },
      );
    }

    const people = (data || []).map(mapStaffCardRow).sort((a, b) => {
      const left = a.idNumber || '';
      const right = b.idNumber || '';
      if (left && right) return left.localeCompare(right);
      if (left) return -1;
      if (right) return 1;
      return `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`);
    });

    let schoolName = 'AL-BAYAAN';
    const schoolQuery = guard.admin.schoolId
      ? supabase.from('schools').select('name').eq('id', guard.admin.schoolId)
      : supabase.from('schools').select('name').limit(1);
    const { data: school } = await schoolQuery.maybeSingle();
    if (school?.name) schoolName = school.name;

    // Année scolaire active → « Academic Year: 2026–2027 » du verso.
    let academicYearName: string | null = null;
    const { data: years } = await supabase
      .from('academic_years')
      .select('name, is_active, start_date')
      .order('start_date', { ascending: false });
    const activeYear = (years || []).find((year: any) => year.is_active) || (years || [])[0] || null;
    if (activeYear?.name) academicYearName = String(activeYear.name);

    return NextResponse.json({
      success: true,
      data: {
        people,
        schoolName,
        academicYearName,
        stats: {
          total: people.length,
          withCard: people.filter((person) => Boolean(person.idNumber)).length,
          withoutId: people.filter((person) => !person.idNumber).length,
          headmasters: people.filter((person) => person.role === 'headmaster').length,
        },
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: migrationError(err?.message) || err?.message || 'Erreur serveur.' },
      { status: 500 },
    );
  }
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

const PROFILE_STATUSES = new Set(['pending', 'active', 'on_leave', 'inactive']);

export async function POST(request: Request) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  try {
    const supabase = getAdminClient();
    const body = await request.json().catch(() => ({}));
    const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
    const subjects = body?.subjects === undefined ? [] : parseTeacherSubjects(body.subjects);
    if (!subjects) return NextResponse.json({ success: false, message: 'Liste de matières invalide.' }, { status: 400 });
    if (body?.subjects !== undefined) {
      const verified = await requireVerifiedAdmin(request);
      if (!verified.ok) return verified.response;
      if (verified.userId !== guard.admin.userId) {
        return NextResponse.json({ success: false, message: 'Session administrateur incohérente.' }, { status: 403 });
      }
    }

    const firstName = text(body?.firstName);
    const lastName = text(body?.lastName);

    if (!firstName || !lastName) {
      return NextResponse.json(
        { success: false, message: 'Le prénom et le nom sont obligatoires.' },
        { status: 400 },
      );
    }

    const role = normaliseRole(body?.role ?? 'teacher');
    const gender = normaliseGender(body?.gender);
    const status = PROFILE_STATUSES.has(text(body?.status)) ? text(body?.status) : 'active';
    const profession =
      text(body?.profession) || (role === 'headmaster' ? 'Headmaster' : 'Teacher');
    const dateOfBirth = text(body?.dateOfBirth) || null;

    if (dateOfBirth && !/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth)) {
      return NextResponse.json(
        { success: false, message: 'Date de naissance invalide (AAAA-MM-JJ attendu).' },
        { status: 400 },
      );
    }

    // E-mail : réel si fourni, sinon adresse technique (aucun mot de passe créé).
    let email = text(body?.email).toLowerCase();
    if (email) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
        return NextResponse.json({ success: false, message: 'Adresse e-mail invalide.' }, { status: 400 });
      }
      const { data: existing } = await supabase
        .from('users')
        .select('id')
        .eq('email', email)
        .maybeSingle();
      if (existing) {
        return NextResponse.json(
          { success: false, message: 'Un compte utilise déjà cet e-mail.' },
          { status: 409 },
        );
      }
    } else {
      email = `${slugify(`${firstName}-${lastName}`) || 'personnel'}-${Date.now().toString(36)}@albayan.local`;
    }

    const requestedIdNumber = text(body?.idNumber);
    if (requestedIdNumber && (await staffIdNumberTaken(supabase, requestedIdNumber))) {
      return NextResponse.json(
        { success: false, message: `Le numéro d’ID « ${requestedIdNumber} » est déjà utilisé.` },
        { status: 409 },
      );
    }

    const userId = `user-${randomUUID()}`;
    const profileId = `tp-${randomUUID()}`;
    const now = new Date().toISOString();

    const { error: userError } = await supabase.from('users').insert({
      id: userId,
      email,
      password_hash: 'imported-no-login',
      first_name: firstName,
      last_name: lastName,
      status: 'active',
      phone: text(body?.phone) || null,
      avatar_url: null,
      school_id: guard.admin.schoolId ?? null,
    });

    if (userError) {
      return NextResponse.json({ success: false, message: userError.message }, { status: 400 });
    }

    let idNumber: string | null = requestedIdNumber;
    let insertError: any = null;

    for (let attempt = 0; attempt < 4; attempt += 1) {
      const candidate = idNumber || (await nextStaffIdNumber(supabase));

      const { error } = await supabase.from('teacher_profiles').insert({
        id: profileId,
        matricule: candidate,
        hire_date: now,
        status,
        subjects,
        specializations: [],
        notes: null,
        user_id: userId,
        school_id: guard.admin.schoolId ?? null,
        id_number: candidate,
        staff_role: role,
        gender,
        date_of_birth: dateOfBirth,
        profession,
        address: text(body?.address) || null,
        photo_url: null,
      });

      if (!error) {
        insertError = null;
        idNumber = candidate;
        break;
      }

      insertError = error;
      // Numéro pris entre-temps : on réessaie avec le suivant (sauf numéro imposé).
      if ((error as { code?: string }).code !== '23505' || requestedIdNumber) break;
      idNumber = '';
    }

    if (insertError) {
      await supabase.from('users').delete().eq('id', userId);
      const message =
        (insertError as { code?: string }).code === '23505'
          ? 'Ce numéro d’ID (ou ce matricule) est déjà utilisé.'
          : insertError.message;
      return NextResponse.json(
        { success: false, message: migrationError(message) || message },
        { status: (insertError as { code?: string }).code === '23505' ? 409 : 400 },
      );
    }

    // Sécurité : garantit un numéro même si l'insertion n'en a pas fourni.
    if (!idNumber) {
      const ensured = await ensureStaffIdNumber(supabase, profileId);
      idNumber = ensured.idNumber;
    }

    const person = await loadPerson(supabase, profileId);
    return NextResponse.json(
      {
        success: true,
        message: `Membre du personnel créé — carte ${idNumber ?? ''} disponible.`,
        data: { person },
      },
      { status: 201 },
    );
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: migrationError(err?.message) || err?.message || 'Erreur serveur.' },
      { status: 500 },
    );
  }
}

export async function PATCH(request: Request) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  try {
    const supabase = getAdminClient();
    const body = await request.json().catch(() => ({}));
    const profileId = typeof body?.profileId === 'string' ? body.profileId.trim() : '';

    if (!profileId) {
      return NextResponse.json({ success: false, message: 'Personne introuvable.' }, { status: 400 });
    }

    const result = await applyStaffCardUpdates({
      supabase,
      profileId,
      body,
      allowIdentity: true,
    });

    if (!result.ok) {
      return NextResponse.json(
        { success: false, message: migrationError(result.message) || result.message },
        { status: result.status },
      );
    }

    const person = await loadPerson(supabase, profileId);
    return NextResponse.json({ success: true, message: 'Carte mise à jour.', data: { person } });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: migrationError(err?.message) || err?.message || 'Erreur serveur.' },
      { status: 500 },
    );
  }
}
