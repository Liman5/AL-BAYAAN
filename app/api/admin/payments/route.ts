import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { attendanceAllowsUnassigned, loadTeacherAttendance, resolveAttendanceSchool } from '@/lib/teacherAttendanceServer';
import { requireVerifiedAdmin } from '@/lib/verifiedAdmin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const failure = (message: string, status = 400) => NextResponse.json({ success: false, message }, { status });
const ok = (data?: unknown) => NextResponse.json({ success: true, data });
const missingPayrollSql = 'Installez la migration SQL 42 pour activer les retenues et les nouveaux versements.';
async function readAll<T>(fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: {code: string} | null }>) {
  const rows: T[] = [];
  for (let offset = 0; ; offset += 350) {
    const {data, error} = await fetchPage(offset, offset + 349);
    if (error) return {data: null, error};
    if (!data) throw new Error('Réponse de paiement vide.');
    rows.push(...data);
    if (data.length < 350) return {data: rows, error: null};
  }
}

const validMonth = /^\d{4}-(0[1-9]|1[0-2])$/;
const validDate = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const methods = new Set(['cash', 'check', 'transfer', 'card']);
const amountIsValid = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v > 0 && v <= 1_000_000_000;

async function getContext(request: Request, requestedYear?: string | null) {
  const admin = await requireVerifiedAdmin(request);
  if (!admin.ok) return admin;
  const school = await resolveAttendanceSchool(admin.supabase, admin.schoolId);
  if (!school) return { ok: false as const, response: failure('Établissement administré introuvable.', 403) };
  let yearQuery = admin.supabase.from('academic_years').select('id,name,start_date,end_date');
  if (requestedYear) yearQuery = yearQuery.eq('id', requestedYear);
  const { data: year, error } = await yearQuery.order('is_active', { ascending: false })
    .order('start_date', { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  if (!year) return { ok: false as const, response: failure('Année scolaire introuvable.', 404) };
  const allowUnassigned = await attendanceAllowsUnassigned(admin.supabase, school);
  return { ok: true as const, db: admin.supabase, school, year, actor: admin.userId, allowUnassigned };
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const context = await getContext(request, url.searchParams.get('yearId'));
    if (!context.ok) return context.response;
    const { db, school, year, allowUnassigned } = context;
    const teacherId = url.searchParams.get('teacherId');
    const month = url.searchParams.get('month');
    const proposals = url.searchParams.get('view') === 'deductions';
    if (proposals && (!teacherId || !month || !validMonth.test(month))) {
      return failure('Choisissez un enseignant et un mois.');
    }
    let teacherQuery = db.from('teacher_payments')
      .select('*, teacher_profiles!inner(id,matricule,school_id,users(first_name,last_name))')
      .eq('academic_year_id', year.id)
      .order('created_at', { ascending: false }).order('id');
    teacherQuery = allowUnassigned
      ? teacherQuery.or('school_id.eq.' + JSON.stringify(school) + ',school_id.is.null', { referencedTable: 'teacher_profiles' })
      : teacherQuery.eq('teacher_profiles.school_id', school);
    if (proposals && teacherId) teacherQuery = teacherQuery.eq('teacher_id', teacherId);
    let studentQuery = db.from('student_payments')
      .select('*, students!inner(id,matricule,school_id,users(first_name,last_name))')
      .eq('academic_year_id', year.id).order('created_at', { ascending: false }).order('id');
    studentQuery = allowUnassigned
      ? studentQuery.or('school_id.eq.' + JSON.stringify(school) + ',school_id.is.null', { referencedTable: 'students' })
      : studentQuery.eq('students.school_id', school);
    const [teacherResult, studentResult] = await Promise.all([
      readAll((from, to) => teacherQuery.range(from, to)),
      proposals ? Promise.resolve({ data: [], error: null }) : readAll((from, to) => studentQuery.range(from, to)),
    ]);
    if (teacherResult.error) throw teacherResult.error;
    if (studentResult.error) throw studentResult.error;
    const teacherPayments = teacherResult.data ?? [];
    const ids = teacherPayments.map(p => p.id);
    const deductions: Array<{
      teacher_payment_id: string; period_start: string; period_end: string;
      absence_count: number; amount_fcfa: number; approved_at: string;
    }> = [];
    let deductionError: {code: string} | null = null;
    for (let offset = 0; offset < ids.length; offset += 100) {
      const result = await readAll((from, to) => db.from('teacher_payroll_deductions')
        .select('teacher_payment_id,period_start,period_end,absence_count,amount_fcfa,approved_at')
        .in('teacher_payment_id', ids.slice(offset, offset + 100)).order('period_start').order('id').range(from, to));
      if (result.error) { deductionError = result.error; break; }
      if (result.data) deductions.push(...result.data);
    }
    if (deductionError && !['42P01','PGRST205'].includes(deductionError.code)) throw deductionError;
    const migrationReady = !deductionError;
    if (proposals && !migrationReady) return failure(missingPayrollSql, 503);

    const payments = teacherPayments.map(payment => ({
      ...payment,
      deductionAmount: (deductions ?? []).filter(d => d.teacher_payment_id === payment.id)
        .reduce((total, d) => total + Number(d.amount_fcfa), 0),
    }));
    if (proposals && teacherId && month) {
      if (!payments.length) return failure('Initialisez la rémunération annuelle de cet enseignant avant de valider une retenue.', 404);
      const report = await loadTeacherAttendance(db, school, month, teacherId);
      const from = String(year.start_date).slice(0, 10), to = String(year.end_date).slice(0, 10);
      const proposed = (report.teachers[0]?.penalties ?? []).filter(p => p.periodEnd >= from && p.periodEnd <= to)
        .map(p => ({
          ...p,
          approvalState: (deductions ?? []).some(d => d.period_start === p.periodStart && d.period_end === p.periodEnd)
            ? 'approved'
            : (deductions ?? []).some(d => d.period_start <= p.periodEnd && d.period_end >= p.periodStart)
              ? 'overlap' : 'pending',
        }));
      const payment = payments[0];
      return ok({
        yearId: year.id, pending: proposed.filter(p => p.approvalState !== 'approved'),
        approved: (deductions ?? []).filter(d => d.period_end.startsWith(month)),
        remaining: Math.max(0, Number(payment.expected_salary) - Number(payment.paid_amount) - payment.deductionAmount),
      });
    }
    return ok({ yearId: year.id, yearName: year.name, studentPayments: studentResult.data ?? [], teacherPayments: payments, migrationReady });
  } catch (error) {
    console.error('admin payments read', error);
    return failure('Impossible de charger les paiements.', 500);
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body.action !== 'string') return failure('Action invalide.');
    const { action, studentId, teacherId, totalAmount, amount, method, reference, period,
      periodStart, periodEnd, absenceCount } = body;
    const context = await getContext(request, typeof body.yearId === 'string' ? body.yearId : null);
    if (!context.ok) return context.response;
    const { db, year, school, actor, allowUnassigned } = context;
    const isTeacher = ['init_teacher','pay_teacher','approve_teacher_deduction'].includes(action);
    const isStudent = ['init_student','pay_student'].includes(action);
    if (!isTeacher && !isStudent) return failure('Action inconnue.');
    const personId = isTeacher ? teacherId : studentId;
    if (typeof personId !== 'string' || !personId || personId.length > 150) return failure('Personne introuvable.', 404);
    let personQuery = db.from(isTeacher ? 'teacher_profiles' : 'students').select('id').eq('id', personId);
    personQuery = allowUnassigned
      ? personQuery.or('school_id.eq.' + JSON.stringify(school) + ',school_id.is.null')
      : personQuery.eq('school_id', school);
    if (action === 'approve_teacher_deduction') personQuery = personQuery.eq('staff_role', 'teacher');
    const { data: person, error: personError } = await personQuery.maybeSingle();
    if (personError) throw personError;
    if (!person) return failure('Personne introuvable dans cet établissement.', 404);

    if (action === 'approve_teacher_deduction') {
      if (!validDate.test(periodStart ?? '') || !validDate.test(periodEnd ?? '') ||
        !amountIsValid(amount) || !Number.isSafeInteger(absenceCount) || absenceCount < 1 || absenceCount > 31
      ) return failure('Retenue invalide.');
      const { data, error } = await db.rpc('approve_teacher_attendance_deduction', {
        p_school: school, p_actor: actor, p_teacher: personId, p_year: year.id,
        p_start: periodStart, p_end: periodEnd, p_expected_count: absenceCount, p_expected_amount: amount,
      });
      if (error) {
        if (['42883','PGRST202'].includes(error.code)) return failure(missingPayrollSql, 503);
        return failure(error.code === 'P0001' ? error.message : 'La retenue n’a pas été validée.', error.code === '42501' ? 403 : 409);
      }
      return ok(data);
    }

    const table = isTeacher ? 'teacher_payments' : 'student_payments';
    const link = isTeacher ? 'teacher_id' : 'student_id';
    if (action.startsWith('init_')) {
      if (!amountIsValid(totalAmount)) return failure('Le montant doit être un entier positif en FCFA.');
      const { data, error } = await db.from(table).insert({
        id: (isTeacher ? 'tp-' : 'sp-') + randomUUID(),
        [isTeacher ? 'expected_salary' : 'total_amount']: totalAmount,
        [link]: personId, academic_year_id: year.id, paid_amount: 0, status: 'unpaid',
      }).select().single();
      if (error) return failure(error.code === '23505' ? 'Ce dossier existe déjà pour cette année.' : 'Création impossible.', error.code === '23505' ? 409 : 400);
      return ok(data);
    }

    if (!amountIsValid(amount) || !methods.has(method ?? 'cash')) return failure('Montant ou méthode de paiement invalide.');
    if (reference != null && (typeof reference !== 'string' || reference.trim().length > 120)) return failure('Référence invalide.');
    if (period != null && (typeof period !== 'string' || period.trim().length > 120)) return failure('Période invalide.');
    const paymentReference = reference?.trim() || ('REF-' + randomUUID());
    if (isTeacher) {
      const { data, error } = await db.rpc('record_teacher_payroll_payment', {
        p_school: school, p_actor: actor, p_teacher: personId, p_year: year.id,
        p_amount: amount, p_method: method || 'cash', p_reference: paymentReference, p_period: period?.trim() || null,
      });
      if (error) {
        if (['42883','PGRST202'].includes(error.code)) return failure(missingPayrollSql, 503);
        return failure(error.code === 'P0001' ? error.message : 'Le paiement n’a pas été enregistré.', error.code === '42501' ? 403 : 409);
      }
      return ok(data);
    }

    const { data: payment, error: readError } = await db.from('student_payments').select('*')
      .eq('student_id', personId).eq('academic_year_id', year.id).maybeSingle();
    if (readError) throw readError;
    if (!payment) return failure('Paiement élève introuvable. Initialisez d’abord.', 404);
    const newPaid = Number(payment.paid_amount) + amount;
    const { error: updateError } = await db.from('student_payments').update({
      paid_amount: newPaid, status: newPaid >= payment.total_amount ? 'paid' : 'partial',
      updated_at: new Date().toISOString(),
    }).eq('id', payment.id);
    if (updateError) throw updateError;
    const { error: txError } = await db.from('payment_transactions').insert({
      id: 'tx-' + randomUUID(), amount, reference: paymentReference, method: method || 'cash', student_payment_id: payment.id,
    });
    if (txError) throw txError;
    return ok();
  } catch (error) {
    console.error('admin payments write', error);
    return failure('Impossible de traiter les paiements.', 500);
  }
}
