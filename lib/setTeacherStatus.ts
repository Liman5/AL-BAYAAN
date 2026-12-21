import { NextResponse } from 'next/server';
import { requireVerifiedAdmin } from '@/lib/verifiedAdmin';
import { resolveAttendanceSchool } from '@/lib/teacherAttendanceServer';

export async function setTeacherStatus(request: Request, enable: boolean) {
  const fail = (message: string, status: number) => NextResponse.json({ success: false, message }, { status });
  try {
    const admin = await requireVerifiedAdmin(request);
    if (!admin.ok) return admin.response;
    const body = await request.json().catch(() => null);
    const id = typeof body?.teacherId === 'string' ? body.teacherId.trim() : '';
    if (!id || id.length > 180) return fail('Identifiant enseignant invalide.', 400);
    const { supabase } = admin;
    const school = await resolveAttendanceSchool(supabase, admin.schoolId);
    const { data: teacher, error } = await supabase.from('teacher_profiles')
      .select('id,school_id,user_id').eq('id', id).eq('staff_role', 'teacher').maybeSingle();
    if (error) throw error;
    if (!school || !teacher || await resolveAttendanceSchool(supabase, teacher.school_id) !== school) {
      return fail('Enseignant introuvable dans votre école.', 404);
    }
    // On close, block the teacher profile first; on open, grant it last.
    const profileUpdate = () => supabase.from('teacher_profiles').update({ status: enable ? 'active' : 'inactive' }).eq('id', id);
    const userUpdate = () => supabase.from('users').update({ status: enable ? 'active' : 'suspended' }).eq('id', teacher.user_id);
    const first = await (enable ? userUpdate() : profileUpdate());
    if (first.error) throw first.error;
    const second = await (enable ? profileUpdate() : userUpdate());
    if (second.error) throw second.error;
    return NextResponse.json({ success: true });
  } catch {
    return fail('Le statut n’a pas pu être enregistré. Rechargez la fiche.', 503);
  }
}
