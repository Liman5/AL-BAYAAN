import { loginTeachingRoles } from '@/lib/teacher';
import type { SupabaseClient } from '@supabase/supabase-js';
import { buildDays, monthBounds, proposePenalties, schoolToday, shiftDate, totals, type Mark, type Report, type Rule, type Scan } from '@/lib/teacherAttendanceReport';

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
export async function loadTeacherAttendance(supabase: SupabaseClient, schoolId: string, month: string, profileId?: string, includeTeachingDirector = false): Promise<Report> {
  const {start,end}=monthBounds(month);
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
  const teachers:Report['teachers']=[];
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
  for(const row of profiles){
    const all=buildDays(scans.get(row.id)??[],marks.get(row.id)??[]);
    const days=all.filter(day=>day.date>=start&&day.date<=end);
    const name=[row.users?.first_name,row.users?.last_name].filter(Boolean).join(' ')||row.matricule||'Enseignant';
    teachers.push({id:row.id,name,matricule:row.matricule??'',days,totals:totals(days),penalties:proposePenalties(month,rules,all,today)});
  }
  teachers.sort((a,b)=>a.name.localeCompare(b.name,'fr')||a.id.localeCompare(b.id));
  return {month,teachers,rule:rules[0]??null};
}
