import { requireVerifiedAdmin } from '@/lib/verifiedAdmin';
import { attendanceAllowsUnassigned, resolveAttendanceSchool } from '@/lib/teacherAttendanceServer';
import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

// ============================================================
// API — Liste des enseignants pour l'admin
// Utilise la clé service_role (bypass RLS) pour garantir
// que l'admin voit TOUS les enseignants (active, pending, etc.)
// même si la session Supabase du navigateur n'est pas active.
// ============================================================


export const runtime = 'nodejs';

export async function GET(request: Request) {
  try {
    const guard = await requireVerifiedAdmin(request);
    if (!guard.ok) return guard.response;
    const { supabase: supabaseAdmin } = guard;
    const school = await resolveAttendanceSchool(supabaseAdmin, guard.schoolId);
    if (!school) return NextResponse.json({ success: false, message: 'École non vérifiée.' }, { status: 403 });
    const allowUnassigned = await attendanceAllowsUnassigned(supabaseAdmin, school);
    let query = supabaseAdmin
      .from('teacher_profiles')
      .select(`
        id,
        matricule,
        hire_date,
        status,
        gender,
        subjects,
        specializations,
        user_id,
        users (id, email, first_name, last_name, phone, status),
        class_assignments (
          id,
          subject,
          class_id,
          academic_year_id,
          start_date,
          end_date,
          classes (id, name, level, academic_years (id, name))
        )
      `)
      .order('matricule');
    query = allowUnassigned ? query.or('school_id.eq.' + school + ',school_id.is.null') : query.eq('school_id', school);
    const { data, error } = await query;

    if (error) {
      return NextResponse.json(
        { success: false, message: error.message },
        { status: 400 }
      );
    }

    const ids = (data || []).map(row => row.id);
    const links = ids.length ? await supabaseAdmin.from('teacher_login_accounts').select('teacher_id,email,phone').in('teacher_id', ids) : null;
    if (links?.error && !['42P01','PGRST205'].includes(links.error.code)) throw links.error;
    const logins = new Map((links?.data ?? []).map(row => [row.teacher_id, row]));
    return NextResponse.json({ success: true, data: (data || []).map(row => ({ ...row, loginContact: logins.get(row.id) ?? null })) },
      { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err?.message || 'Erreur serveur.' },
      { status: 500 }
    );
  }
}