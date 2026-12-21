import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { loadStaffAttendance } from '@/lib/staffAttendance';

// ============================================================
// API — Données complètes de l'enseignant (profil, classes,
// élèves, devoirs, notes, présence)
// Utilise la clé service_role (bypass RLS) pour garantir que
// l'enseignant voit TOUTES ses données même sans session active.
// ============================================================

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL as string;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY as string;

function formatRelativeTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const minutes = Math.max(1, Math.floor((Date.now() - date.getTime()) / 60000));
  if (minutes < 60) return `Il y a ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Il y a ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Hier';
  if (days < 7) return `Il y a ${days} j`;
  return date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });
}

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    if (!supabaseUrl || !serviceRoleKey) {
      return NextResponse.json(
        { success: false, message: 'Configuration Supabase manquante.' },
        { status: 500 }
      );
    }

    const body = await request.json();
    const { userId } = body;

    if (!userId) {
      return NextResponse.json(
        { success: false, message: 'userId manquant.' },
        { status: 400 }
      );
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // 1. Trouver le profil enseignant (par id OU par user_id)
    const { data: teacherProfile } = await supabaseAdmin
      .from('teacher_profiles')
      .select('*, users (*)')
      .or(`id.eq.${userId},user_id.eq.${userId}`)
      .maybeSingle();

    if (!teacherProfile) {
      return NextResponse.json(
        { success: false, message: 'Profil enseignant introuvable.' },
        { status: 404 }
      );
    }

    const teacherId = teacherProfile.id;

    // Présence du personnel : pointages scanner de l'enseignant lui-même.
    const staffAttendance = teacherProfile.user_id
      ? await loadStaffAttendance(supabaseAdmin, teacherProfile.user_id)
      : null;

    // 2. Récupérer en parallèle toutes les données
    const [assignmentsRes, homeworksRes, gradesRes, attendanceRes] = await Promise.all([
      supabaseAdmin
        .from('class_assignments')
        .select('*, classes (*), academic_years (*)')
        .eq('teacher_id', teacherId),
      supabaseAdmin
        .from('homeworks')
        .select('*, classes (*), academic_years (*)')
        .eq('teacher_id', teacherId)
        .order('due_date', { ascending: false }),
      supabaseAdmin
        .from('student_grades')
        .select('*, students (*, users (*)), classes (*)')
        .eq('teacher_id', teacherId)
        .order('grade_date', { ascending: false }),
      supabaseAdmin
        .from('attendance_records')
        .select('*, students (*, users (*)), classes (*)')
        .eq('teacher_id', teacherId)
        .order('date', { ascending: false }),
    ]);

    const assignments = assignmentsRes.data || [];
    const homeworks = homeworksRes.data || [];
    const homeworkIds = homeworks.map((homework: any) => homework.id);
    // One class can have several subjects for the same teacher.
    const classes = [...new Map(assignments.map((assignment: any) => assignment.classes)
      .filter((classRow: any) => classRow?.id)
      .map((classRow: any) => [classRow.id, classRow] as const)).values()];
    const classIds = classes.map((c: any) => c.id);

    // 3. Élèves des classes assignées
    let students: any[] = [];
    if (classIds.length > 0) {
      const { data: enrollments } = await supabaseAdmin
        .from('student_enrollments')
        .select('*, students (*, users (*)), classes (id, name)')
        .in('class_id', classIds);
      students = enrollments?.map((e: any) => ({
        ...e.students,
        className: e.classes?.name || '',
        classId: e.class_id || '',
      })).filter(Boolean) || [];
    }

    // 4. Soumissions de devoirs (notifications réelles)
    let submissions: any[] = [];
    let notifications: Array<{ id: number; message: string; time: string }> = [];

    if (homeworkIds.length > 0) {
      const { data: submissionsData } = await supabaseAdmin
        .from('homework_submissions')
        .select(
          'id, submitted_at, status, homework_id, student_id, students (id, users (first_name, last_name)), homeworks (id, title)',
        )
        .in('homework_id', homeworkIds)
        .order('submitted_at', { ascending: false })
        .limit(15);

      submissions = submissionsData || [];

      notifications = submissions
        .filter((submission: any) => submission.status === 'submitted')
        .map((submission: any, index: number) => {
          const firstName = submission.students?.users?.first_name || '';
          const lastName = submission.students?.users?.last_name || '';
          const studentName = `${firstName} ${lastName}`.trim() || 'Un élève';
          const title = submission.homeworks?.title || 'un devoir';
          return {
            id: index + 1,
            message: `${studentName} a remis son devoir — ${title}`,
            time: formatRelativeTime(submission.submitted_at),
          };
        });
    }

    // 5. SECTIONS — l'enseignant peut être rattaché à plusieurs sections
    // (arabe + français…) et voir TOUS les élèves de ces sections, en plus
    // de ses classes. Toute erreur (migration 36 non exécutée) est ignorée :
    // le reste de l'espace enseignant continue de fonctionner.
    let sections: Array<{ id: string; code: string; name: string; color: string }> = [];
    const teacherSectionIds = new Set<string>();
    const classSectionRows: Array<{ class_id: string; section_id: string }> = [];
    // Toutes les sections de l'école (pour afficher les appartenances multiples).
    let sectionsCatalog: Array<{ id: string; code: string; name: string; color: string }> = [];
    // Sections explicites de chaque élève (arabe + français…).
    const studentSectionMap = new Map<string, string[]>();

    try {
      const { data: teacherSectionRows } = await supabaseAdmin
        .from('teacher_sections')
        .select('section_id')
        .eq('teacher_id', teacherId);

      for (const row of teacherSectionRows || []) {
        if ((row as any).section_id) teacherSectionIds.add((row as any).section_id);
      }

      if (classIds.length > 0) {
        const { data } = await supabaseAdmin
          .from('class_sections')
          .select('class_id, section_id')
          .in('class_id', classIds);
        for (const row of data || []) classSectionRows.push(row as any);
      }

      const allSectionIds = Array.from(
        new Set([...teacherSectionIds, ...classSectionRows.map((row) => row.section_id)]),
      );

      if (allSectionIds.length > 0) {
        const { data: sectionRows } = await supabaseAdmin
          .from('sections')
          .select('id, code, name, color, sort_order')
          .in('id', allSectionIds)
          .order('sort_order');

        sections = (sectionRows || []).map((row: any) => ({
          id: row.id,
          code: row.code,
          name: row.name,
          color: row.color || 'emerald',
        }));
      }

      const { data: catalogRows } = await supabaseAdmin
        .from('sections')
        .select('id, code, name, color, sort_order')
        .order('sort_order');

      sectionsCatalog = (catalogRows || []).map((row: any) => ({
        id: row.id,
        code: row.code,
        name: row.name,
        color: row.color || 'emerald',
      }));

      // Élèves supplémentaires : ceux inscrits dans les sections de
      // l'enseignant mais pas dans ses classes.
      if (teacherSectionIds.size > 0) {
        const { data: sectionStudents } = await supabaseAdmin
          .from('student_sections')
          .select('student_id')
          .in('section_id', Array.from(teacherSectionIds))
          .eq('status', 'active');

        const known = new Set(students.map((student: any) => student.id));
        const extraIds = Array.from(
          new Set(
            (sectionStudents || [])
              .map((row: any) => row.student_id)
              .filter((id: string) => id && !known.has(id)),
          ),
        );

        if (extraIds.length > 0) {
          const { data: extraStudents } = await supabaseAdmin
            .from('students')
            .select('*, users (*), student_enrollments (class_id, academic_year_id, classes (id, name))')
            .in('id', extraIds);

          for (const student of extraStudents || []) {
            const enrollment = (student as any).student_enrollments?.[0];
            students.push({
              ...student,
              className: enrollment?.classes?.name || '',
              classId: enrollment?.class_id || '',
            });
          }
        }
      }

      // Appartenances explicites de tous les élèves visibles.
      const visibleIds = students.map((student: any) => student.id).filter(Boolean);
      if (visibleIds.length > 0) {
        const { data: membershipRows } = await supabaseAdmin
          .from('student_sections')
          .select('student_id, section_id, status')
          .in('student_id', visibleIds);

        for (const row of membershipRows || []) {
          const membership = row as any;
          if ((membership.status || 'active') !== 'active') continue;
          const list = studentSectionMap.get(membership.student_id) || [];
          list.push(membership.section_id);
          studentSectionMap.set(membership.student_id, list);
        }
      }
    } catch {
      // Sections indisponibles (migration 36 non exécutée) : on continue.
    }

    // Appartenance de chaque élève : sections explicites + sections de sa classe.
    const sectionsById = new Map(
      [...sectionsCatalog, ...sections].map((section) => [section.id, section]),
    );

    const studentsWithSections = students.map((student: any) => {
      const ids = new Set<string>();

      for (const id of studentSectionMap.get(student.id) || []) ids.add(id);
      for (const row of classSectionRows) {
        if (row.class_id && row.class_id === student.classId) ids.add(row.section_id);
      }

      const list = Array.from(ids)
        .map((id) => sectionsById.get(id))
        .filter(Boolean) as typeof sections;

      return { ...student, sections: list, sectionIds: Array.from(ids) };
    });

    return NextResponse.json({
      success: true,
      data: {
        teacher: teacherProfile,
        staffAttendance,
        sections,
        classes,
        assignments,
        students: studentsWithSections,
        homeworks,
        grades: gradesRes.data || [],
        attendance: attendanceRes.data || [],
        submissions,
        notifications,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err?.message || 'Erreur serveur.' },
      { status: 500 }
    );
  }
}