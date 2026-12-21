import { getAdminClient } from '@/lib/terminalAuth';
import { activeAssignment, officialSubjectForAssignment } from '@/lib/teacherBulletinGrades';
import { assignmentSubjectKey } from '@/lib/teacherSubjects';

type Db = ReturnType<typeof getAdminClient>;
type ClassRow = { id: string; name: string; academic_year_id: string; level?: string; [key: string]: unknown };
type Assignment = {
  id: string; class_id: string; academic_year_id: string; subject: string;
  start_date: string | null; end_date: string | null;
  classes: ClassRow; academic_years: unknown;
};

export const teacherResponseHeaders = { 'Cache-Control': 'private, no-store' };
export const isoDate = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
};
const subjectKey = (label: string) => officialSubjectForAssignment(label)?.id ?? assignmentSubjectKey(label);
export function sameTeacherSubject(left: unknown, right: unknown) {
  return typeof left === 'string' && typeof right === 'string' && left.trim() !== ''
    && subjectKey(left) === subjectKey(right);
}
export async function loadTeacherClassScope(db: Db, teacherId: string, classId?: string) {
  let query = db.from('class_assignments')
    .select('id,class_id,academic_year_id,subject,start_date,end_date,classes!inner(id,name,level,academic_year_id),academic_years(id,name)')
    .eq('teacher_id', teacherId);
  if (classId) query = query.eq('class_id', classId);
  const { data, error } = await query;
  if (error) throw error;
  return ((data ?? []) as unknown as Assignment[]).filter(row =>
    row.classes?.academic_year_id === row.academic_year_id && activeAssignment(row.start_date, row.end_date));
}

export async function loadActiveClassStudents(db: Db, classId: string, yearId: string) {
  const { data, error } = await db.from('student_enrollments')
    .select('student_id').eq('class_id', classId).eq('academic_year_id', yearId)
    .or('status.eq.active,status.is.null');
  if (error) throw error;
  return [...new Set((data ?? []).map(row => row.student_id as string))];
}
