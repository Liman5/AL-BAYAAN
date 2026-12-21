import { cleanSubject, splitTeacherSubjects, assignmentSubjectKey, teacherSubjectMaxLength } from '@/lib/teacherSubjects';
import { requireVerifiedAdmin } from '@/lib/verifiedAdmin';
import { NextResponse } from 'next/server';

// ============================================================
// API — Assigner un enseignant à une classe (matière)
// POST /api/admin/class-assignments
// DELETE /api/admin/class-assignments?id=...
// ============================================================

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const guard = await requireVerifiedAdmin(request);
    if (!guard.ok) return guard.response;
    const supabaseAdmin = guard.supabase;

    const body = await request.json().catch(() => null);
    const { teacherId, classId, subject, academicYearId } = body ?? {};
    const validId = (id: unknown): id is string => typeof id === 'string' && !!id.trim() && id.length <= 180;
    const fail = (message: string, status: number) => NextResponse.json({ success: false, message }, { status });
    if (!validId(teacherId) || !validId(classId) || typeof subject !== 'string'
      || subject.includes(',') || /[\p{Cc}\p{Cf}]/u.test(subject) || !cleanSubject(subject)
      || cleanSubject(subject).length > teacherSubjectMaxLength || (academicYearId != null && !validId(academicYearId))) {
      return fail('Enseignant, classe et une mati\u00e8re sont requis.', 400);
    }

    let profiles = supabaseAdmin.from('teacher_profiles').select('subjects').eq('id', teacherId);
    if (guard.schoolId) profiles = profiles.eq('school_id', guard.schoolId);
    const [profile, cls] = await Promise.all([
      profiles.maybeSingle(),
      supabaseAdmin.from('classes').select('academic_year_id').eq('id', classId).maybeSingle(),
    ]);
    if (profile.error || cls.error) return fail('Impossible de v\u00e9rifier cette affectation.', 500);
    if (!profile.data || !cls.data?.academic_year_id) return fail('Enseignant ou classe introuvable.', 404);
    const yearId = cls.data.academic_year_id;
    if (academicYearId != null && academicYearId !== yearId) return fail('L\u2019ann\u00e9e indiqu\u00e9e ne correspond pas \u00e0 cette classe.', 400);
    const allowed = (Array.isArray(profile.data.subjects) ? profile.data.subjects : [])
      .flatMap((name: unknown) => typeof name === 'string' ? splitTeacherSubjects(name) : []);
    const profileSubject = allowed.find(name => assignmentSubjectKey(name) === assignmentSubjectKey(subject));
    if (!profileSubject) return fail('Cette mati\u00e8re ne figure pas sur la fiche de l\u2019enseignant.', 400);
    const existing = await supabaseAdmin.from('class_assignments').select('subject')
      .eq('teacher_id', teacherId).eq('class_id', classId).eq('academic_year_id', yearId);
    if (existing.error) return fail('Impossible de v\u00e9rifier les mati\u00e8res d\u00e9j\u00e0 affect\u00e9es.', 500);
    if (existing.data.some(row => splitTeacherSubjects(row.subject).some(name => assignmentSubjectKey(name) === assignmentSubjectKey(profileSubject)))) {
      return fail('Cet enseignant est d\u00e9j\u00e0 assign\u00e9 \u00e0 cette classe pour cette mati\u00e8re.', 409);
    }

    // La table n'a PAS de DEFAULT pour id → générer un ID explicite
    const assignmentId = `assign-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    const { data, error } = await supabaseAdmin
      .from('class_assignments')
      .insert({
        id: assignmentId,
        teacher_id: teacherId,
        class_id: classId,
        subject: profileSubject,
        academic_year_id: yearId,
        start_date: new Date().toISOString(),
      })
      .select()
      .single();

    if (error) {
      if (error.code === '23505') {
        return NextResponse.json(
          { success: false, message: 'Cet enseignant est déjà assigné à cette classe pour cette matière.' },
          { status: 409 }
        );
      }
      return NextResponse.json(
        { success: false, message: error.message },
        { status: 400 }
      );
    }

    return NextResponse.json({ success: true, data });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err?.message || 'Erreur serveur.' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const guard = await requireVerifiedAdmin(request);
    if (!guard.ok) return guard.response;
    const supabaseAdmin = guard.supabase;

    const url = new URL(request.url);
    const id = url.searchParams.get('id');

    if (!id) {
      return NextResponse.json(
        { success: false, message: 'ID d\'assignation requis.' },
        { status: 400 }
      );
    }

    const { error } = await supabaseAdmin
      .from('class_assignments')
      .delete()
      .eq('id', id);

    if (error) {
      return NextResponse.json(
        { success: false, message: error.message },
        { status: 400 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err?.message || 'Erreur serveur.' },
      { status: 500 }
    );
  }
}