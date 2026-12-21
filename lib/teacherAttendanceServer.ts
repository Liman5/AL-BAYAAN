import { attendanceMonths } from '@/lib/studentAttendanceReport';
import { summarizeTeacherYear, type TeacherAnnualData, type TeacherSchoolYear } from '@/lib/teacherAnnualAttendance';
import { loginTeachingRoles } from '@/lib/teacher';
import type { SupabaseClient } from '@supabase/supabase-js';
import { buildDays, isDay, monthBounds, proposePenalties, schoolToday, shiftDate, totals, type Mark, type Report, type Rule, type Scan } from '@/lib/teacherAttendanceReport';

async function pages<T>(query: (from:number,to:number)=>PromiseLike<{data:T[]|null;error:unknown}>) {
  const result:T[]=[];
  for (let offset=0;;offset+=350) {
    const page=await query(offset,offset+349);
    if (page.error || !page.data) throw new Error('Impossible de charger le relevé. Vérifiez que la migration est appliquée.');
    result.push(...page.data);
    if (page.data.length<350) return result;
  }
}
export async function resolveAttendanceSchool(supabase: SupabaseClient, schoolId: string|null): Promise<string|null> {
  if (schoolId) return schoolId;
  const {data,error}=await supabase.from('schools').select('id').limit(2);
  if (error) throw new Error('Impossible de vérifier le rattachement à une école.');
  return data?.length===1 ? data[0].id as string : null;
}
export async function attendanceAllowsUnassigned(supabase: SupabaseClient, schoolId: string): Promise<boolean> {
  const {data,error}=await supabase.from('schools').select('id').limit(2);
  if(error) throw new Error('Impossible de vérifier le périmètre des dossiers.');
  return data?.length===1 && data[0].id===schoolId;
}
async function loadAttendanceWindow(supabase: SupabaseClient, schoolId: string, start: string, end: string, profileId?: string, includeTeachingDirector = false) {
  const earliest=shiftDate(start,-6);
  const today=schoolToday();
  const legacy=await attendanceAllowsUnassigned(supabase,schoolId);
  const [profiles, ruleRows]=await Promise.all([
    pages<any>((from,to)=>{
      let q=supabase.from('teacher_profiles').select('id,user_id,matricule,users(first_name,last_name)');
      q = profileId && includeTeachingDirector ? q.in('staff_role', loginTeachingRoles) : q.eq('staff_role', 'teacher');
      q=legacy ? q.or('school_id.is.null,school_id.eq.'+JSON.stringify(schoolId)) : q.eq('school_id',schoolId);
      if (profileId) q=q.eq('id',profileId);
      return q.order('id').range(from,to);
    }),
    pages<any>((from,to)=>supabase.from('teacher_attendance_rules').select('effective_from,cadence,absence_threshold,amount_fcfa,enabled').eq('school_id',schoolId).lte('effective_from',today).order('effective_from',{ascending:false}).range(from,to)),
  ]);
  const rules: Rule[]=ruleRows.map(row=>({effectiveFrom:row.effective_from,cadence:row.cadence,enabled:row.enabled,threshold:row.absence_threshold,amount:row.amount_fcfa}));
  const identity=new Map(profiles.map(row=>[row.user_id,row.id]));
  const scans=new Map<string,Scan[]>();
  const marks=new Map<string,Mark[]>();
  const push=<T,>(map:Map<string,T[]>,id:string,item:T)=>{
    const list=map.get(id);
    if(list) list.push(item); else map.set(id,[item]);
  };
  const stop=end<today?end:today;
  for(let i=0;i<profiles.length && earliest<=stop;i+=60){
    const group=profiles.slice(i,i+60);
    const users=group.map(p=>p.user_id).filter(Boolean) as string[];
    const ids=group.map(p=>p.id) as string[];
    const [rawScans,rawMarks]=await Promise.all([
      users.length?pages<any>((from,to)=>{
        let q=supabase.from('terminal_attendance_events').select('id,staff_user_id,local_date,session,status,scanned_at').eq('person_type','staff');
        q=legacy ? q.or('school_id.is.null,school_id.eq.'+JSON.stringify(schoolId)) : q.eq('school_id',schoolId);
        return q.in('staff_user_id',users).gte('local_date',earliest).lte('local_date',stop).order('local_date').order('id').range(from,to);
      }):[],
      pages<any>((from,to)=>supabase.from('teacher_attendance_marks').select('teacher_profile_id,local_date,status,note')
        .eq('school_id',schoolId).in('teacher_profile_id',ids).gte('local_date',earliest).lte('local_date',stop)
        .order('local_date').order('teacher_profile_id').range(from,to)),
    ]);
    for(const row of rawScans){
      const id=identity.get(row.staff_user_id);
      if(id) push(scans,id,{date:row.local_date,session:row.session,status:row.status,scannedAt:row.scanned_at});
    }
    for(const row of rawMarks) push(marks,row.teacher_profile_id,{date:row.local_date,status:row.status,note:row.note??''});
  }
  const records = profiles.map(row => {
    const all = buildDays(scans.get(row.id) ?? [], marks.get(row.id) ?? []);
    const users = Array.isArray(row.users) ? row.users[0] : row.users;
    const name = [users?.first_name, users?.last_name].filter(Boolean).join(' ') || row.matricule || 'Enseignant';
    return { id: String(row.id), name, matricule: String(row.matricule ?? ''), all };
  });
  records.sort((a, b) => a.name.localeCompare(b.name, 'fr') || a.id.localeCompare(b.id));
  return { records, rules, today };
}

export async function loadTeacherAttendance(supabase: SupabaseClient, schoolId: string, month: string, profileId?: string, includeTeachingDirector = false): Promise<Report> {
  const { start, end } = monthBounds(month);
  const { records, rules, today } = await loadAttendanceWindow(supabase, schoolId, start, end, profileId, includeTeachingDirector);
  const teachers = records.map(({ all, ...person }) => {
    const days = all.filter(day => day.date >= start && day.date <= end);
    return { ...person, days, totals: totals(days), penalties: proposePenalties(month, rules, all, today) };
  });
  return { month, teachers, rule: rules[0] ?? null };
}

export async function listTeacherAttendanceYears(supabase: SupabaseClient): Promise<TeacherSchoolYear[]> {
  const rows = await pages<any>((from, to) => supabase.from('academic_years').select('id,name,start_date,end_date,is_active')
    .order('start_date', { ascending: false }).order('id').range(from, to));
  return rows.flatMap(row => {
    const from = String(row.start_date ?? '').slice(0, 10);
    const to = String(row.end_date ?? '').slice(0, 10);
    if (!isDay(from) || !isDay(to) || from > to) return [];
    // An official school year is at most thirteen named months, including a
    // partial starting and ending month when both boundaries share a month name.
    const span = (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12
      + Number(to.slice(5, 7)) - Number(from.slice(5, 7)) + 1;
    if (span < 1 || span > 13) return [];
    return [{ id: String(row.id), name: String(row.name), from, to, active: row.is_active === true }];
  });
}

export async function loadTeacherAnnualAttendance(
  supabase: SupabaseClient, schoolId: string, year: TeacherSchoolYear, profileId?: string, includeTeachingDirector = false,
): Promise<TeacherAnnualData> {
  const months = attendanceMonths(year);
  if (!months.length) throw new Error('Année scolaire invalide.');
  const start = monthBounds(months[0]).start;
  const end = monthBounds(months[months.length - 1]).end;
  const { records, rules, today } = await loadAttendanceWindow(supabase, schoolId, start, end, profileId, includeTeachingDirector);
  return { year, teachers: records.map(({ all, ...person }) => ({ ...person, ...summarizeTeacherYear(year, all, rules, today) })) };
}
