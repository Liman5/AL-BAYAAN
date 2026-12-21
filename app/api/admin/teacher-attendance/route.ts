import { NextResponse } from 'next/server';
import { requireVerifiedAdmin } from '@/lib/verifiedAdmin';
import { attendanceAllowsUnassigned, listTeacherAttendanceYears, loadTeacherAnnualAttendance, loadTeacherAttendance, resolveAttendanceSchool } from '@/lib/teacherAttendanceServer';
import { isDay, isMonth, schoolToday, validRuleBody } from '@/lib/teacherAttendanceReport';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const fail = (message:string,status:number) => NextResponse.json({success:false,message},{status});
const good = (data:unknown) => NextResponse.json({success:true,data},{headers:{'Cache-Control':'private, no-store'}});
async function context(request:Request){
  const guard=await requireVerifiedAdmin(request);
  if(!guard.ok) return guard;
  const schoolId=await resolveAttendanceSchool(guard.supabase,guard.schoolId);
  if(!schoolId) return {ok:false as const,response:fail("Rattachez le compte administrateur à une école.",403)};
  return {...guard,schoolId};
}

export async function GET(request:Request){
  try{
    const guard=await context(request);
    if(!guard.ok) return guard.response;
    const params=new URL(request.url).searchParams;
    const month=params.get('month')??schoolToday().slice(0,7);
    const profileId=params.get('profileId')??undefined;
    if (profileId !== undefined && (!profileId || profileId.length > 180)) return fail('Sélection invalide.',400);
    if (params.get('view') === 'years') return good({ years: await listTeacherAttendanceYears(guard.supabase) });
    if (params.has('yearId')) {
      const year = (await listTeacherAttendanceYears(guard.supabase)).find(item => item.id === params.get('yearId'));
      if (!year) return fail('Année scolaire introuvable.',404);
      const report = await loadTeacherAnnualAttendance(guard.supabase, guard.schoolId, year, profileId);
      if (profileId && !report.teachers.length) return fail('Enseignant introuvable dans votre école.',404);
      return good(report);
    }
    if (!isMonth(month)) return fail('Sélection invalide.',400);
    const report=await loadTeacherAttendance(guard.supabase,guard.schoolId,month,profileId);
    if(profileId&&!report.teachers.length) return fail('Enseignant introuvable dans votre école.',404);
    return good(report);
  }catch{
    return fail('Impossible de charger les relevés. Vérifiez que la migration SQL est appliquée.',500);
  }
}

export async function POST(request:Request){
  try{
    const guard=await context(request);
    if(!guard.ok) return guard.response;
    const body=await request.json().catch(()=>null);
    const today=schoolToday();
    const audit={updated_by:guard.userId,updated_at:new Date().toISOString()};
    if(body?.action==='rule'){
      if(!validRuleBody(body)) return fail('Le seuil et le montant doivent être des nombres entiers valides.',400);
      const result=await guard.supabase.from('teacher_attendance_rules').upsert({
        school_id:guard.schoolId,effective_from:today,cadence:body.cadence,absence_threshold:body.threshold,
        amount_fcfa:body.amount,enabled:body.enabled,...audit,
      },{onConflict:'school_id,effective_from'});
      return result.error?fail("Impossible d'enregistrer la règle.",500):good({effectiveFrom:today});
    }
    if(body?.action==='mark'){
      const {profileId,date,status}=body;
      const note=typeof body.note==='string'?body.note.trim():'';
      if(typeof profileId!=='string'||!profileId||profileId.length>180||!isDay(date)||date>today
        ||!['present','late','absent','excused','unrecorded'].includes(status)||note.length>300
        ||(status==='absent' && (!note || date===today)))
        return fail('Pour confirmer une absence, saisissez un motif et choisissez une journée terminée.',400);
      const legacy=await attendanceAllowsUnassigned(guard.supabase,guard.schoolId);
      let profile=guard.supabase.from('teacher_profiles').select('id').eq('id',profileId).eq('staff_role','teacher');
      profile=legacy?profile.or('school_id.is.null,school_id.eq.'+JSON.stringify(guard.schoolId)):profile.eq('school_id',guard.schoolId);
      const found=await profile.maybeSingle();
      if(found.error) return fail("Impossible de vérifier l’enseignant.",500);
      if(!found.data) return fail('Enseignant introuvable dans votre école.',404);
      const result=await guard.supabase.from('teacher_attendance_marks').upsert({
        school_id:guard.schoolId,teacher_profile_id:profileId,local_date:date,status,
        note:status==='unrecorded'?null:note||null,...audit,
      },{onConflict:'school_id,teacher_profile_id,local_date'});
      return result.error?fail("Impossible d'enregistrer ce pointage.",500):good({date});
    }
    return fail('Action inconnue.',400);
  }catch{
    return fail("Impossible d'enregistrer. Vérifiez la migration SQL.",500);
  }
}
