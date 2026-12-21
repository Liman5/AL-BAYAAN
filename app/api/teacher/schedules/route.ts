import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { requireVerifiedTeacher } from '@/lib/verifiedTeacher';
import { loadTeacherClassScope, sameTeacherSubject, teacherResponseHeaders } from '@/lib/teacherClassScope';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: teacherResponseHeaders });
const validTime = (v: unknown): v is string => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

export async function POST(request: Request) {
  try {
    const guard = await requireVerifiedTeacher(request);
    if (!guard.ok) return guard.response;
    const body = await request.json().catch(() => null);
    if (!body) return reply({ success: false, message: 'Données invalides.' }, 400);
    const { supabase: db, teacherId } = guard;
    const assignments = await loadTeacherClassScope(db, teacherId);
    if (body.action === 'create') {
      const { day_of_week, start_time, end_time, room_number, class_id, subject, academic_year_id } = body.schedule ?? {};
      if (!['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'].includes(day_of_week)
        || !validTime(start_time) || !validTime(end_time) || start_time >= end_time
        || (room_number != null && (typeof room_number !== 'string' || room_number.length > 80))) {
        return reply({ success: false, message: 'Jour ou horaires invalides.' }, 400);
      }
      const assignment = assignments.find(row => row.class_id === class_id
        && (!academic_year_id || academic_year_id === row.academic_year_id) && sameTeacherSubject(row.subject, subject));
      if (!assignment) return reply({ success: false, message: 'Cette matière ne vous est pas attribuée dans cette classe.' }, 403);
      const { data, error } = await db.from('course_schedules').insert({
        id: `schedule-${randomUUID()}`, day_of_week, start_time, end_time, room_number: room_number || null,
        class_id, teacher_id: teacherId, subject: assignment.subject, academic_year_id: assignment.academic_year_id,
      }).select().single();
      if (error) throw error;
      return reply({ success: true, data });
    }
    if (!assignments.length) return reply({ success: true, data: [] });
    const { data, error } = await db.from('course_schedules').select('*,classes(id,name),academic_years(id,name)')
      .eq('teacher_id', teacherId).in('class_id', [...new Set(assignments.map(row => row.class_id))]).order('day_of_week');
    if (error) throw error;
    return reply({ success: true, data: (data ?? []).filter(row => assignments.some(assignment =>
      row.class_id === assignment.class_id && row.academic_year_id === assignment.academic_year_id
      && sameTeacherSubject(assignment.subject, row.subject))) });
  } catch {
    return reply({ success: false, message: 'Impossible de charger ou d’enregistrer votre emploi du temps.' }, 500);
  }
}
