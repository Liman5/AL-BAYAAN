import { NextResponse } from 'next/server';
import { loadStaffAttendance } from '@/lib/staffAttendance';
import { requireVerifiedTeacher } from '@/lib/verifiedTeacher';
import { loadTeacherClassScope, sameTeacherSubject, teacherResponseHeaders } from '@/lib/teacherClassScope';

const respond = (body: object, status = 200) => NextResponse.json(body, { status, headers: teacherResponseHeaders });
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const guard = await requireVerifiedTeacher(request);
    if (!guard.ok) return guard.response;
    const { supabase: db, teacherId, userId } = guard;
    // Personal staff attendance is independent of the classroom scope. Start
    // it now, but do not let it postpone the classroom queries.
    const staffAttendanceTask = loadStaffAttendance(db, userId).then(
      value => ({ ok: true as const, value }),
      error => ({ ok: false as const, error }),
    );
    const finishStaffAttendance = async () => {
      const result = await staffAttendanceTask;
      if (!result.ok) throw result.error;
      return result.value;
    };
    const [teacherResult, assignments] = await Promise.all([
      db.from('teacher_profiles').select('id,gender,matricule,photo_url,staff_role,users(first_name,last_name,avatar_url)')
        .eq('id', teacherId).single(),
      loadTeacherClassScope(db, teacherId),
    ]);
    if (teacherResult.error) throw teacherResult.error;
    const classes = [...new Map(assignments.map(row => [row.class_id, {
      ...row.classes, academic_years: row.academic_years,
    }])).values()];
    const classIds = classes.map(row => row.id);
    const teacherUser = Array.isArray(teacherResult.data.users) ? teacherResult.data.users[0] : teacherResult.data.users;
    const teacher = { ...teacherResult.data, photo_url: teacherResult.data.photo_url || teacherUser?.avatar_url || null, subjects: [...new Set(assignments.map(row => row.subject))] };
    if (!classIds.length) return respond({ success: true, data: {
      teacher, staffAttendance: await finishStaffAttendance(), sections: [], classes, assignments, students: [], homeworks: [],
      grades: [], attendance: [], submissions: [], notifications: [],
    }});
    const [enrollments, homeworksResult, gradesResult, attendanceResult, sectionsResult] = await Promise.all([
      db.from('student_enrollments')
        .select('student_id,class_id,academic_year_id,students!inner(id,matricule,users(first_name,last_name,first_name_ar,last_name_ar))')
        .in('class_id', classIds).or('status.eq.active,status.is.null'),
      db.from('homeworks').select('*,classes(id,name)').eq('teacher_id', teacherId)
        .in('class_id', classIds).order('due_date', { ascending: false }),
      db.from('student_grades').select('*').eq('teacher_id', teacherId)
        .in('class_id', classIds).order('grade_date', { ascending: false }),
      db.from('attendance_records').select('student_id,class_id,academic_year_id,date,status')
        .eq('teacher_id', teacherId).in('class_id', classIds).order('date', { ascending: false }),
      db.from('class_sections').select('class_id,sections(id,code,name,color)').in('class_id', classIds),
    ]);
    for (const result of [enrollments, homeworksResult, gradesResult, attendanceResult]) {
      if (result.error) throw result.error;
    }
    const classesById = new Map(classes.map(row => [row.id, row]));
    const sectionsByClass = new Map<string, any[]>();
    for (const row of sectionsResult.data ?? []) {
      const section = Array.isArray(row.sections) ? row.sections[0] : row.sections;
      if (!section) continue;
      const rows = sectionsByClass.get(row.class_id) ?? [];
      sectionsByClass.set(row.class_id, [...rows, section]);
    }
    const sections = [...new Map([...sectionsByClass.values()].flat().map(row => [row.id, row])).values()];
    const roster = new Set<string>();
    const rosterKey = (classId: string, studentId: string) => JSON.stringify([classId, studentId]);
    const students = (enrollments.data ?? []).flatMap(row => {
      const cls = classesById.get(row.class_id);
      const student = Array.isArray(row.students) ? row.students[0] : row.students;
      const key = rosterKey(row.class_id, row.student_id);
      if (!cls || !student || row.academic_year_id !== cls.academic_year_id || roster.has(key)) return [];
      roster.add(key);
      const memberships = sectionsByClass.get(row.class_id) ?? [];
      return [{ ...student, classId: cls.id, className: cls.name, sections: memberships,
        sectionIds: memberships.map(item => item.id) }];
    });
    const withinSubject = (row: {class_id: string; academic_year_id: string; subject: string}) =>
      assignments.some(assignment => row.class_id === assignment.class_id
        && row.academic_year_id === assignment.academic_year_id && sameTeacherSubject(assignment.subject, row.subject));
    const homeworks = (homeworksResult.data ?? []).filter(withinSubject);
    const visible = (row: { class_id: string; student_id: string; academic_year_id: string }) =>
      classesById.get(row.class_id)?.academic_year_id === row.academic_year_id && roster.has(rosterKey(row.class_id, row.student_id));
    const studentsByClass = new Map(students.map(row => [rosterKey(row.classId, row.id), row]));
    const grades = (gradesResult.data ?? []).filter(row => withinSubject(row) && visible(row)).map(row => {
      const pupil = studentsByClass.get(rosterKey(row.class_id, row.student_id));
      return { ...row, students: pupil ? { id: pupil.id, users: pupil.users } : null };
    });
    const attendance = (attendanceResult.data ?? []).filter(visible);
    const homeworkById = new Map(homeworks.map(row => [row.id, row]));
    const submissionsResult = homeworks.length ? await db.from('homework_submissions')
      .select('id,submitted_at,status,homework_id,student_id,students(id,users(first_name,last_name)),homeworks(id,title)')
      .in('homework_id', [...homeworkById.keys()]).order('submitted_at', { ascending: false }).limit(15) : null;
    const submissions = (submissionsResult?.data ?? []).filter(row => {
      const hw = homeworkById.get(row.homework_id);
      return hw && roster.has(rosterKey(hw.class_id, row.student_id));
    });
    const notifications = submissions.filter(row => row.status === 'submitted').map((row, index) => {
      const student = Array.isArray(row.students) ? row.students[0] : row.students;
      const name = Array.isArray(student?.users) ? student.users[0] : student?.users;
      const homework = homeworkById.get(row.homework_id);
      return {
        id: index + 1, message: `${name ? [name.first_name, name.last_name].filter(Boolean).join(' ') : 'Un élève'} a remis son devoir : ${homework?.title ?? ''}`,
        time: row.submitted_at ? new Date(row.submitted_at).toLocaleDateString('fr-FR', { timeZone: 'Africa/Lome' }) : '',
      };
    });
    return respond({ success: true, data: {
      teacher, staffAttendance: await finishStaffAttendance(), sections, classes, assignments, students, homeworks, grades,
      attendance, submissions, notifications,
    }});
  } catch {
    return respond({ success: false, message: 'Impossible de charger votre espace enseignant.' }, 500);
  }
}
