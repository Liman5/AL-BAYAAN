import { randomUUID } from 'crypto';
import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminGuard';
import { getAdminClient } from '@/lib/terminalAuth';
import {
  classLevelLabel,
  isMissingTableError,
  type SectionMember,
  type SectionSummary,
  type SectionsPayload,
} from '@/lib/sections';

// ============================================================
// API — Sections de l'établissement (administration)
//
// GET    → les sections avec leurs effectifs (élèves, classes,
//          enseignants) + tous les membres pour l'affectation
// POST   → créer une section
// PATCH  → renommer / recolorer / désactiver une section
// DELETE → supprimer une section vide (?id=…)
//
// Lecture tolérante : si prisma/sql/36-sections.sql n'a pas encore
// été exécuté, la route répond `migrationRequired: true` au lieu de
// casser l'écran.
// ============================================================

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const COLOR_SLUGS = new Set(['emerald', 'blue', 'violet', 'amber', 'rose', 'slate']);

function slugifyCode(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

function fullName(users: any, fallback = '') {
  const first = users?.first_name || '';
  const last = users?.last_name || '';
  const name = `${first} ${last}`.trim();
  return name || fallback;
}

/** Année scolaire active (sinon la plus récente). */
async function loadAcademicYear(supabase: ReturnType<typeof getAdminClient>) {
  const { data } = await supabase
    .from('academic_years')
    .select('id, name, is_active, start_date')
    .order('start_date', { ascending: false });

  const years = data || [];
  const active = years.find((y: any) => y.is_active) || years[0] || null;
  return active ? { id: active.id as string, name: active.name as string } : null;
}

/** Un rattachement compte s'il vise l'année active ou s'il est global. */
function belongsToYear(link: any, yearId: string | null) {
  if (!yearId) return true;
  if (!link.academic_year_id) return true;
  return link.academic_year_id === yearId;
}

function sectionLinksOf(
  links: any[],
  key: 'student_id' | 'class_id' | 'teacher_id',
  sectionId: string,
) {
  return links.filter((link) => link.section_id === sectionId).map((link) => link[key]);
}

export async function GET() {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  try {
    const supabase = getAdminClient();
    const academicYear = await loadAcademicYear(supabase);

    const { data: sectionsData, error: sectionsError } = await supabase
      .from('sections')
      .select('id, code, name, description, color, sort_order, is_active')
      .order('sort_order')
      .order('name');

    if (sectionsError) {
      if (isMissingTableError(sectionsError.message)) {
        const payload: SectionsPayload = {
          sections: [],
          students: [],
          classes: [],
          teachers: [],
          academicYear,
          migrationRequired: true,
          message:
            'Tables des sections absentes : exécutez prisma/sql/36-sections.sql dans Supabase.',
        };
        return NextResponse.json({ success: true, data: payload });
      }
      return NextResponse.json(
        { success: false, message: sectionsError.message },
        { status: 400 },
      );
    }

    // ——— Jointures (tolérantes : une table absente ne casse rien) ———
    const [classLinksRes, studentLinksRes, teacherLinksRes] = await Promise.all([
      supabase.from('class_sections').select('id, class_id, section_id, academic_year_id'),
      supabase
        .from('student_sections')
        .select('id, student_id, section_id, academic_year_id, status'),
      supabase.from('teacher_sections').select('id, teacher_id, section_id, academic_year_id'),
    ]);

    const yearId = academicYear?.id ?? null;
    const classLinks = (classLinksRes.data || []).filter((l: any) => belongsToYear(l, yearId));
    const studentLinks = (studentLinksRes.data || []).filter(
      (l: any) => belongsToYear(l, yearId) && (l.status || 'active') === 'active',
    );
    const teacherLinks = (teacherLinksRes.data || []).filter((l: any) => belongsToYear(l, yearId));

    // ——— Élèves (avec leur classe de l'année) ———
    const { data: studentsData } = await supabase
      .from('students')
      .select('id, matricule, status, users (first_name, last_name)')
      .order('matricule');

    const { data: enrollmentsData } = await supabase
      .from('student_enrollments')
      .select('student_id, class_id, academic_year_id, classes (id, name)');

    const classByStudent = new Map<string, string>();
    for (const enrollment of enrollmentsData || []) {
      if (!enrollment.student_id) continue;
      if (
        yearId &&
        enrollment.academic_year_id &&
        enrollment.academic_year_id !== yearId
      ) {
        continue;
      }
      const className = (enrollment as any).classes?.name;
      if (className) classByStudent.set(enrollment.student_id, className);
    }

    // ——— Classes ———
    const { data: classesData } = await supabase
      .from('classes')
      .select('id, name, level, academic_year_id')
      .order('name');

    const classes = (classesData || []).filter(
      (c: any) => !yearId || !c.academic_year_id || c.academic_year_id === yearId,
    );

    // ——— Enseignants ———
    const { data: teachersData } = await supabase
      .from('teacher_profiles')
      .select('id, matricule, status, users (first_name, last_name)')
      .order('matricule');

    const groupBy = (
      links: any[],
      key: 'student_id' | 'class_id' | 'teacher_id',
    ): Map<string, string[]> => {
      const map = new Map<string, string[]>();
      for (const link of links) {
        const owner = link[key];
        if (!owner) continue;
        const list = map.get(owner) || [];
        list.push(link.section_id);
        map.set(owner, list);
      }
      return map;
    };

    const sectionsByStudent = groupBy(studentLinks, 'student_id');
    const sectionsByClass = groupBy(classLinks, 'class_id');
    const sectionsByTeacher = groupBy(teacherLinks, 'teacher_id');

    const studentMembers: SectionMember[] = (studentsData || []).map((student: any) => ({
      id: student.id,
      name: fullName(student.users, student.matricule || 'Élève'),
      matricule: student.matricule || '',
      subtitle: classByStudent.get(student.id) || 'Sans classe',
      sectionIds: sectionsByStudent.get(student.id) || [],
    }));

    const classMembers: SectionMember[] = classes.map((klass: any) => ({
      id: klass.id,
      name: klass.name,
      matricule: '',
      subtitle: classLevelLabel(klass.level),
      sectionIds: sectionsByClass.get(klass.id) || [],
    }));

    const teacherMembers: SectionMember[] = (teachersData || []).map((teacher: any) => ({
      id: teacher.id,
      name: fullName(teacher.users, teacher.matricule || 'Enseignant'),
      matricule: teacher.matricule || '',
      subtitle:
        teacher.status === 'active'
          ? 'Enseignant'
          : `Enseignant (${teacher.status || 'inactif'})`,
      sectionIds: sectionsByTeacher.get(teacher.id) || [],
    }));

    const sections: SectionSummary[] = (sectionsData || []).map((section: any) => {
      const studentIds = sectionLinksOf(studentLinks, 'student_id', section.id);
      const classIds = sectionLinksOf(classLinks, 'class_id', section.id);
      const teacherIds = sectionLinksOf(teacherLinks, 'teacher_id', section.id);

      return {
        id: section.id,
        code: section.code,
        name: section.name,
        description: section.description || null,
        color: section.color || 'emerald',
        sortOrder: section.sort_order ?? 0,
        isActive: section.is_active !== false,
        counts: {
          students: studentIds.length,
          classes: classIds.length,
          teachers: teacherIds.length,
        },
        studentIds,
        classIds,
        teacherIds,
      };
    });

    const payload: SectionsPayload = {
      sections,
      students: studentMembers,
      classes: classMembers,
      teachers: teacherMembers,
      academicYear,
      migrationRequired: false,
    };

    return NextResponse.json({ success: true, data: payload });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err?.message || 'Erreur serveur.' },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  try {
    const body = await request.json();
    const name = String(body.name || '').trim();
    const description = String(body.description || '').trim();
    const color = COLOR_SLUGS.has(String(body.color)) ? String(body.color) : 'emerald';
    const code = slugifyCode(String(body.code || name));

    if (!name) {
      return NextResponse.json(
        { success: false, message: 'Le nom de la section est requis.' },
        { status: 400 },
      );
    }
    if (!code) {
      return NextResponse.json(
        { success: false, message: 'Code de section invalide.' },
        { status: 400 },
      );
    }

    const supabase = getAdminClient();

    const { data: existing } = await supabase
      .from('sections')
      .select('id, code')
      .eq('code', code)
      .maybeSingle();

    if (existing) {
      return NextResponse.json(
        { success: false, message: `Une section utilise déjà le code « ${code} ».` },
        { status: 409 },
      );
    }

    const { count } = await supabase
      .from('sections')
      .select('id', { count: 'exact', head: true });

    const { data, error } = await supabase
      .from('sections')
      .insert({
        id: `sec-${randomUUID()}`,
        code,
        name,
        description: description || null,
        color,
        sort_order: (count || 0) + 1,
        school_id: guard.admin.schoolId,
      })
      .select('id, code, name, description, color, sort_order, is_active')
      .single();

    if (error) {
      return NextResponse.json({ success: false, message: error.message }, { status: 400 });
    }

    return NextResponse.json({ success: true, data }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err?.message || 'Erreur serveur.' },
      { status: 500 },
    );
  }
}

export async function PATCH(request: Request) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  try {
    const body = await request.json();
    const id = String(body.id || '').trim();
    if (!id) {
      return NextResponse.json(
        { success: false, message: 'Identifiant requis.' },
        { status: 400 },
      );
    }

    const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };

    if (body.name !== undefined) {
      const name = String(body.name || '').trim();
      if (!name) {
        return NextResponse.json({ success: false, message: 'Nom invalide.' }, { status: 400 });
      }
      updates.name = name;
    }
    if (body.description !== undefined) {
      const description = String(body.description || '').trim();
      updates.description = description || null;
    }
    if (body.color !== undefined) {
      updates.color = COLOR_SLUGS.has(String(body.color)) ? String(body.color) : 'emerald';
    }
    if (body.isActive !== undefined) {
      updates.is_active = Boolean(body.isActive);
    }
    if (body.sortOrder !== undefined) {
      const order = Number(body.sortOrder);
      if (Number.isFinite(order)) updates.sort_order = Math.trunc(order);
    }

    const supabase = getAdminClient();
    const { data, error } = await supabase
      .from('sections')
      .update(updates)
      .eq('id', id)
      .select('id, code, name, description, color, sort_order, is_active')
      .maybeSingle();

    if (error) {
      return NextResponse.json({ success: false, message: error.message }, { status: 400 });
    }
    if (!data) {
      return NextResponse.json(
        { success: false, message: 'Section introuvable.' },
        { status: 404 },
      );
    }

    return NextResponse.json({ success: true, data });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err?.message || 'Erreur serveur.' },
      { status: 500 },
    );
  }
}

export async function DELETE(request: Request) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  try {
    const url = new URL(request.url);
    const id = (url.searchParams.get('id') || '').trim();
    if (!id) {
      return NextResponse.json(
        { success: false, message: 'Identifiant requis.' },
        { status: 400 },
      );
    }

    const supabase = getAdminClient();

    const [students, classes, teachers] = await Promise.all([
      supabase
        .from('student_sections')
        .select('id', { count: 'exact', head: true })
        .eq('section_id', id),
      supabase
        .from('class_sections')
        .select('id', { count: 'exact', head: true })
        .eq('section_id', id),
      supabase
        .from('teacher_sections')
        .select('id', { count: 'exact', head: true })
        .eq('section_id', id),
    ]);

    const total = (students.count || 0) + (classes.count || 0) + (teachers.count || 0);
    if (total > 0) {
      return NextResponse.json(
        {
          success: false,
          message:
            'Cette section contient encore des élèves, des classes ou des enseignants. Retirez-les d’abord.',
        },
        { status: 409 },
      );
    }

    const { error } = await supabase.from('sections').delete().eq('id', id);
    if (error) {
      return NextResponse.json({ success: false, message: error.message }, { status: 400 });
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err?.message || 'Erreur serveur.' },
      { status: 500 },
    );
  }
}
