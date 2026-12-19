import type { SupabaseClient } from '@supabase/supabase-js';
import { attendanceMonths, mergeAttendanceDays, type AttendanceYear } from '@/lib/studentAttendanceReport';

type AttendanceRecord = { date: string; status: string };
type AttendanceScan = { local_date: string; status: string };
type Page<T> = { data: T[] | null; error: unknown };
async function allPages<T>(query: (from: number, to: number) => PromiseLike<Page<T>>) {
  const result: T[] = [];
  const size = 400;
  for (let offset = 0; ; offset += size) {
    const page = await query(offset, offset + size - 1);
    if (page.error || !page.data) throw new Error('Impossible de charger toutes les présences.');
    result.push(...page.data);
    if (page.data.length < size) return result;
  }
}
export async function loadStudentAttendanceReport(supabase: SupabaseClient, studentId: string, yearId?: string | null, preferredYear?: string | null) {
  const yearsResult = await supabase.from('academic_years')
    .select('id,name,start_date,end_date,is_active').order('start_date', { ascending: false });
  if (yearsResult.error) throw new Error('Impossible de charger les années scolaires.');
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Lome', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const years = (yearsResult.data ?? []).map((row) => ({
    id: String(row.id), name: String(row.name), from: String(row.start_date).slice(0, 10),
    to: String(row.end_date).slice(0, 10), active: row.is_active === true,
  })).filter((row) => attendanceMonths(row).length);
  const selected: AttendanceYear | undefined = yearId
    ? years.find((year) => year.id === yearId)
    : years.find((year) => year.name === preferredYear)
      ?? years.find((year) => year.from <= today && today <= year.to)
      ?? years.find((year) => year.active) ?? years[0];
  if (!selected) return { years, selected: null, days: [] };
  const [records, scans] = await Promise.all([
    allPages<AttendanceRecord>((from, to) => supabase.from('attendance_records')
      .select('date,status').eq('student_id', studentId).eq('academic_year_id', selected.id)
      .gte('date', selected.from).lte('date', selected.to)
      .order('date').order('id').range(from, to)),
    allPages<AttendanceScan>((from, to) => supabase.from('terminal_attendance_events')
      .select('local_date,status').eq('student_id', studentId)
      .gte('local_date', selected.from).lte('local_date', selected.to)
      .order('local_date').order('id').range(from, to)),
  ]);
  return { years, selected, days: mergeAttendanceDays(records, scans) };
}
