import { NextResponse } from 'next/server';
import { requireVerifiedTeacher } from '@/lib/verifiedTeacher';
import { listTeacherAttendanceYears, loadTeacherAnnualAttendance, loadTeacherAttendance, resolveAttendanceSchool } from '@/lib/teacherAttendanceServer';
import { isMonth, schoolToday } from '@/lib/teacherAttendanceReport';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const fail=(message:string,status:number)=>NextResponse.json({success:false,message},{status});

export async function GET(request:Request){
  try{
    const teacher = await requireVerifiedTeacher(request);
    if (!teacher.ok) return teacher.response;
    const { supabase } = teacher;
    const params = new URL(request.url).searchParams;
    const month = params.get('month') ?? schoolToday().slice(0,7);
    if(!isMonth(month)) return fail('Mois invalide.',400);
    const schoolId=await resolveAttendanceSchool(supabase,teacher.schoolId);
    if(!schoolId) return fail('Aucun dossier enseignant actif rattaché à une école.',403);
    const respond = (data: unknown) => NextResponse.json({ success: true, data }, { headers: { 'Cache-Control': 'private, no-store' } });
    if (params.get('view') === 'years') return respond({ years: await listTeacherAttendanceYears(supabase) });
    if (params.has('yearId')) {
      const year = (await listTeacherAttendanceYears(supabase)).find(item => item.id === params.get('yearId'));
      if (!year) return fail('Année scolaire introuvable.',404);
      const report = await loadTeacherAnnualAttendance(supabase, schoolId, year, teacher.teacherId, true);
      if (!report.teachers.length) return fail('Dossier introuvable.',404);
      return respond(report);
    }
    const report=await loadTeacherAttendance(supabase,schoolId,month,teacher.teacherId,true);
    if(!report.teachers.length) return fail('Dossier introuvable.',404);
    return NextResponse.json({success:true,data:report},{headers:{'Cache-Control':'private, no-store'}});
  }catch{
    return fail('Impossible de charger votre relevé de présence.',500);
  }
}
