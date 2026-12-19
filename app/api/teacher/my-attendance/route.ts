import { NextResponse } from 'next/server';
import { getAdminClient, hasSupabaseAdminConfig } from '@/lib/terminalAuth';
import { loadTeacherAttendance, resolveAttendanceSchool } from '@/lib/teacherAttendanceServer';
import { isMonth, schoolToday } from '@/lib/teacherAttendanceReport';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const fail=(message:string,status:number)=>NextResponse.json({success:false,message},{status});

export async function GET(request:Request){
  try{
    if(!hasSupabaseAdminConfig()) return fail('Configuration Supabase manquante.',500);
    const token=request.headers.get('authorization')?.match(/^Bearer ([^\s]+)$/i)?.[1];
    if(!token) return fail('Reconnectez-vous à votre espace enseignant.',401);
    const supabase=getAdminClient();
    const identity=await supabase.auth.getUser(token);
    if(identity.error || !identity.data.user) return fail('Session expirée.',401);
    const month=new URL(request.url).searchParams.get('month')??schoolToday().slice(0,7);
    if(!isMonth(month)) return fail('Mois invalide.',400);
    const {data,error}=await supabase.from('teacher_profiles').select('id,school_id,users!inner(status)')
      .eq('user_id',identity.data.user.id).eq('users.status','active').eq('staff_role','teacher').maybeSingle();
    if(error) return fail('Impossible de vérifier le compte enseignant.',500);
    if(!data) return fail('Aucun dossier enseignant actif.',403);
    const schoolId=await resolveAttendanceSchool(supabase,data.school_id);
    if(!schoolId) return fail('Aucun dossier enseignant actif rattaché à une école.',403);
    const report=await loadTeacherAttendance(supabase,schoolId,month,data.id);
    if(!report.teachers.length) return fail('Dossier introuvable.',404);
    return NextResponse.json({success:true,data:report},{headers:{'Cache-Control':'private, no-store'}});
  }catch{
    return fail('Impossible de charger votre relevé de présence.',500);
  }
}
