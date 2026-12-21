import { randomUUID } from 'node:crypto';
import { generateTeacherActivationCode } from '@/lib/teacherActivationCode';
import { loginTeachingRoles } from '@/lib/teacher';
import { NextResponse } from 'next/server';
import { requireVerifiedAdmin } from '@/lib/verifiedAdmin';
import { resolveAttendanceSchool } from '@/lib/teacherAttendanceServer';
import { emailForTeacher, phoneForTeacher } from '@/lib/teacherLogin';

export const runtime = 'nodejs';
const response = (body: object, status = 200) => NextResponse.json(body, {
  status, headers: { 'Cache-Control': 'private, no-store' },
});

export async function PATCH(request: Request) {
  try {
    const guard = await requireVerifiedAdmin(request);
    if (!guard.ok) return guard.response;
    const { supabase } = guard;
    const body = await request.json().catch(() => null);
    const id = typeof body?.profileId === 'string' ? body.profileId.trim() : '';
    const rawEmail = typeof body?.email === 'string' ? body.email.trim() : '';
    const rawPhone = typeof body?.phone === 'string' ? body.phone.trim() : '';
    const email = emailForTeacher(rawEmail);
    const phone = phoneForTeacher(rawPhone);
    if (!id || id.length > 180 || (!email && !phone) || (rawEmail && !email) || (rawPhone && !phone)) {
      return response({ success: false, message: 'Saisissez au moins un identifiant valide : e-mail ou téléphone.' }, 400);
    }
    const schoolId = await resolveAttendanceSchool(supabase, guard.schoolId);
    if (!schoolId) return response({ success: false, message: 'École de l’administrateur non vérifiée.' }, 403);
    const { data: profile, error: profileError } = await supabase.from('teacher_profiles')
      .select('id,user_id,school_id,users!inner(status)').in('staff_role', loginTeachingRoles).eq('status', 'active')
      .eq('users.status', 'active').eq('id', id).maybeSingle();
    if (profileError) throw profileError;
    if (!profile || await resolveAttendanceSchool(supabase, profile.school_id) !== schoolId) {
      return response({ success: false, message: 'Aucune fiche active d’enseignant ou de directeur dans votre école.' }, 404);
    }
    const { data: row, error: readError } = await supabase.from('teacher_login_accounts').select('*').eq('teacher_id', id).maybeSingle();
    if (readError && ['42P01', 'PGRST205'].includes(readError.code)) {
      return response({ success: false, message: 'Module de connexion non activé dans la base (migration 44).' }, 503);
    }
    if (readError) throw readError;
    if (email) {
      const { data: other, error } = await supabase.from('users').select('id')
        .ilike('email', email.replace(/[_%\\]/g, '\\$&')).neq('id', profile.user_id).limit(1);
      if (error) throw error;
      if (other.length) return response({ success: false, message: 'Cet e-mail est déjà associé à un autre compte.' }, 409);
    }
    if (phone) {
      const { data: other, error } = await supabase.from('teacher_login_accounts').select('teacher_id')
        .eq('phone', phone).neq('teacher_id', id).maybeSingle();
      if (error) throw error;
      if (other) return response({ success: false, message: 'Ce téléphone est déjà utilisé pour une connexion enseignant.' }, 409);
    }
    // Link the existing UUID-backed account; never take over an account by matching an address.
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const priorId = row?.auth_user_id ?? (uuid.test(profile.user_id) ? profile.user_id : null);
    if (priorId) {
      const collision = await supabase.from('admins').select('user_id').eq('user_id', priorId).maybeSingle();
      if (collision.error) throw collision.error;
      if (collision.data) return response({ success: false, message: 'Utilisez une fiche et un identifiant distincts du compte administrateur.' }, 409);
    }
    const auth = priorId ? await supabase.auth.admin.getUserById(priorId) : null;
    if (auth?.error && auth.error.status !== 404) throw auth.error;
    const existing = auth?.data.user ?? null;
    if (row && !existing) throw new Error('Missing linked Auth account');
    if (row && row.email === email && row.phone === phone && body?.issueCode !== true) {
      return response({ success: true });
    }
    const issueCode = !existing || body?.issueCode === true || Boolean(row?.setup_expires_at && (row.email !== email || row.phone !== phone));
    const temporaryCode = issueCode ? generateTeacherActivationCode() : undefined;
    const expiry = issueCode ? new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString() : row?.setup_expires_at ?? null;
    const authEmail = email ?? (existing?.email?.endsWith('@connexion.albayan.local')
      ? existing.email : `enseignant-${randomUUID()}@connexion.albayan.local`);
    const attributes = { email: authEmail, email_confirm: true, ...(temporaryCode ? { password: temporaryCode } : {}) };
    const changed = existing
      ? await supabase.auth.admin.updateUserById(existing.id, attributes)
      : await supabase.auth.admin.createUser(attributes);
    if (changed.error || !changed.data.user) {
      if (['email_exists', 'user_already_exists'].includes(changed.error?.code ?? '') || changed.error?.status === 422) {
        return response({ success: false, message: 'Cet e-mail est déjà utilisé ou n’est pas accepté.' }, 409);
      }
      throw changed.error ?? new Error('Missing Auth user');
    }
    const authUserId = changed.data.user.id;
    const values = { teacher_id: id, auth_user_id: authUserId, email, phone, setup_expires_at: expiry };
    // A new linkage must not replace one concurrently inserted for that profile.
    let result;
    if (row) {
      let update = supabase.from('teacher_login_accounts').update(values).eq('teacher_id', id).eq('auth_user_id', row.auth_user_id);
      update = row.setup_expires_at ? update.eq('setup_expires_at', row.setup_expires_at) : update.is('setup_expires_at', null);
      result = await update.select('teacher_id').maybeSingle();
    } else {
      result = await supabase.from('teacher_login_accounts').insert(values).select('teacher_id').maybeSingle();
    }
    if (result.error || !result.data) {
      if (!existing) await supabase.auth.admin.deleteUser(authUserId);
      else if (existing.email && existing.email !== authEmail) {
        await supabase.auth.admin.updateUserById(authUserId, { email: existing.email, email_confirm: Boolean(existing.email_confirmed_at) });
      }
      return response({ success: false, message: 'Identifiant déjà utilisé ou modification concurrente. Rechargez la fiche.' }, 409);
    }
    return response({ success: true, ...(temporaryCode ? { temporaryCode, expiresAt: expiry } : {}) });
  } catch {
    return response({ success: false, message: 'Impossible d’enregistrer les identifiants de connexion.' }, 503);
  }
}
