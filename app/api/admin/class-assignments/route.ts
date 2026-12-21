import { randomUUID } from 'node:crypto';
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
    const { teacherId, classId, classIds, subject, academicYearId } = body ?? {};
    const validId = (id: unknown): id is string => typeof id === 'string' && id.trim() === id && !!id && id.length <= 180;
    const fail = (message: string, status: number) => NextResponse.json({ success: false, message }, { status });
    const batch = classIds !== undefined;
    const requested: unknown = batch ? classIds : [classId];
    if (!validId(teacherId) || (batch && classId !== undefined) || !Array.isArray(requested) || !requested.length
      || requested.length > 40 || !requested.every(validId) || typeof subject !== 'string'
      || subject.includes(',') || /[\p{Cc}\p{Cf}]/u.test(subject) || !cleanSubject(subject)
      || cleanSubject(subject).length > teacherSubjectMaxLength || (academicYearId != null && !validId(academicYearId))) {
      return fail('S\u00e9lectionnez un enseignant, une mati\u00e8re et entre 1 et 40 classes.', 400);
    }
    const ids = [...new Set(requested as string[])];

    let profiles = supabaseAdmin.from('teacher_profiles').select('subjects').eq('id', teacherId);
    if (guard.schoolId) profiles = profiles.eq('school_id', guard.schoolId);
    const [profile, classes] = await Promise.all([
      profiles.maybeSingle(),
      supabaseAdmin.from('classes').select('id,academic_year_id').in('id', ids),
    ]);
    if (profile.error || classes.error) return fail('Impossible de v\u00e9rifier cette affectation.', 500);
    if (!profile.data || classes.data.length !== ids.length || classes.data.some(row => !row.academic_year_id)) {
      return fail('Enseignant ou classe introuvable.', 404);
    }
    const yearId = classes.data[0].academic_year_id;
    if ((academicYearId != null && academicYearId !== yearId) || classes.data.some(row => row.academic_year_id !== yearId)) {
      return fail('S\u00e9lectionnez uniquement des classes de la m\u00eame ann\u00e9e scolaire.', 400);
    }
    const allowed = (Array.isArray(profile.data.subjects) ? profile.data.subjects : [])
      .flatMap((name: unknown) => typeof name === 'string' ? splitTeacherSubjects(name) : []);
    const profileSubject = allowed.find(name => assignmentSubjectKey(name) === assignmentSubjectKey(subject));
    if (!profileSubject) return fail('Cette mati\u00e8re ne figure pas sur la fiche de l\u2019enseignant.', 400);

    const existing = await supabaseAdmin.from('class_assignments').select('class_id,subject')
      .eq('teacher_id', teacherId).in('class_id', ids).eq('academic_year_id', yearId);
    if (existing.error) return fail('Impossible de v\u00e9rifier les mati\u00e8res d\u00e9j\u00e0 affect\u00e9es.', 500);
    const targetKey = assignmentSubjectKey(profileSubject);
    const assigned = new Set(existing.data.filter(row =>
      splitTeacherSubjects(row.subject).some(name => assignmentSubjectKey(name) === targetKey)).map(row => row.class_id));
    const remaining = ids.filter(id => !assigned.has(id));
    const duplicate = () => fail('Une affectation existe d\u00e9j\u00e0 pour cette mati\u00e8re. Actualisez les classes.', 409);
    if (!remaining.length) {
      return batch ? NextResponse.json({ success: true, data: [], addedCount: 0, skippedCount: ids.length }) : duplicate();
    }
    const now = new Date().toISOString();
    const rows = remaining.map(class_id => ({
      id: 'assign-' + randomUUID(), teacher_id: teacherId, class_id, subject: profileSubject, academic_year_id: yearId, start_date: now,
    }));
    // A single insert keeps a batch atomic. The unique constraint rejects a concurrent duplicate.
    const { data, error } = await supabaseAdmin.from('class_assignments').insert(rows).select();
    if (error?.code === '23505') return duplicate();
    if (error) return fail('Impossible d\u2019enregistrer cette affectation.', 500);
    return NextResponse.json(batch
      ? { success: true, data, addedCount: data.length, skippedCount: ids.length - remaining.length }
      : { success: true, data: data[0] });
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