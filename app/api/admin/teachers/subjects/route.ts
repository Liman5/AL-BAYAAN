import { NextResponse } from 'next/server';
import { requireVerifiedAdmin } from '@/lib/verifiedAdmin';
import { parseTeacherSubjects } from '@/lib/teacherSubjects';

export const runtime = 'nodejs';

export async function PATCH(request: Request) {
  const guard = await requireVerifiedAdmin(request);
  if (!guard.ok) return guard.response;
  const body = await request.json().catch(() => null);
  const id = typeof body?.profileId === 'string' ? body.profileId.trim() : '';
  const subjects = parseTeacherSubjects(body?.subjects);
  if (!id || id.length > 180 || !subjects) {
    return NextResponse.json({ success: false, message: 'Profil ou liste de matières invalide.' }, { status: 400 });
  }
  let query = guard.supabase.from('teacher_profiles').update({ subjects }).eq('id', id);
  if (guard.schoolId) query = query.eq('school_id', guard.schoolId);
  const result = await query.select('id').maybeSingle();
  if (result.error) return NextResponse.json({ success: false, message: 'Impossible d’enregistrer les matières.' }, { status: 500 });
  if (!result.data) return NextResponse.json({ success: false, message: 'Enseignant introuvable dans votre école.' }, { status: 404 });
  return NextResponse.json({ success: true });
}
