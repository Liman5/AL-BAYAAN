
import { requireVerifiedAdmin } from '@/lib/verifiedAdmin';
import { loadStudentAttendanceReport } from '@/lib/studentAttendanceServer';
import { NextResponse } from 'next/server';

// ============================================================
// API — Détail complet élève (pour StudentDossier admin)
// GET → notes, présences, devoirs, paiement DEPUIS LA BASE
// Utilise service_role (bypass RLS) — vérité unique
// ============================================================

export const runtime = 'nodejs';

export async function GET(request: Request) {
  try {
    const guard = await requireVerifiedAdmin(request);
    if (!guard.ok) return guard.response;
    const supabaseAdmin = guard.supabase;

    const url = new URL(request.url);
    const studentId = url.searchParams.get('studentId');
    const classId = url.searchParams.get('classId');

    if (!studentId) {
      return NextResponse.json({ success: false, message: 'studentId manquant.' }, { status: 400 });
    }

    const report = url.searchParams.get('report') === 'attendance';
    const { data: student, error: studentError } = await supabaseAdmin
      .from('students')
      .select('id,school_id,matricule,status,date_of_birth,registration_date,address,parent_id,users(first_name,last_name,email,phone,school_id)')
      .eq('id', studentId)
      .maybeSingle();
    if (studentError) throw new Error('Impossible de charger le dossier élève.');
    const profile = student?.users as { first_name?: string; last_name?: string; email?: string; school_id?: string } | null;
    const school = student?.school_id || profile?.school_id;

    if (!student || (guard.schoolId && school !== guard.schoolId)) {
      return NextResponse.json({ success: false, message: 'Élève introuvable.' }, { status: 404 });
    }

    if (report) {
      const data = await loadStudentAttendanceReport(supabaseAdmin, studentId, url.searchParams.get('yearId'), url.searchParams.get('preferredYear'));
      return NextResponse.json({ success: true, data }, { headers: { 'Cache-Control': 'private, no-store' } });
    }

    // 1b. Charger le parent manuellement via parent_id (plus fiable que la jointure FK)
    let studentParent = null;
    if (student.parent_id) {
      const { data: parentData } = await supabaseAdmin
        .from('parents')
        .select('full_name,phone,email')
        .eq('id', student.parent_id)
        .maybeSingle();
      studentParent = parentData;
    }

    // Fallback 1 : chercher un parent dont l'email correspond à celui de l'élève
    if (!studentParent) {
      const studentEmail = profile?.email;
      if (studentEmail) {
        const { data: parentByEmail } = await supabaseAdmin
          .from('parents')
          .select('full_name,phone,email')
          .eq('email', studentEmail)
          .maybeSingle();
        if (parentByEmail) {
          studentParent = parentByEmail;
        }
      }
    }

    // Fallback 2 : chercher un parent dont le nom contient le nom de famille de l'élève
    if (!studentParent) {
      const lastName = profile?.last_name;
      if (lastName) {
        const { data: parentByLastName } = await supabaseAdmin
          .from('parents')
          .select('full_name,phone,email')
          .ilike('full_name', '%' + lastName + '%')
          .maybeSingle();
        if (parentByLastName) {
          studentParent = parentByLastName;
        }
      }
    }


    // 2. Notes / Présences / Paiement / Soumissions en parallèle
    const [gradesRes, paymentRes, submissionsRes] = await Promise.all([
      supabaseAdmin
        .from('student_grades')
        .select('*')
        .eq('student_id', studentId)
        .order('grade_date', { ascending: false }),
      supabaseAdmin
        .from('student_payments')
        .select('*')
        .eq('student_id', studentId)
        .maybeSingle(),
      supabaseAdmin
        .from('homework_submissions')
        .select('*')
        .eq('student_id', studentId)
        .order('submitted_at', { ascending: false }),
    ]);

    // 3. Transactions du paiement de CET élève (filtré par student_payment_id)
    let transactions: any[] = [];
    if (paymentRes.data?.id) {
      const { data } = await supabaseAdmin
        .from('payment_transactions')
        .select('*')
        .eq('student_payment_id', paymentRes.data.id)
        .order('date', { ascending: false });
      transactions = data || [];
    }

    // 4. Devoirs de la classe (si classId fourni)
    let homeworks: any[] = [];
    if (classId) {
      const { data } = await supabaseAdmin
        .from('homeworks')
        .select('*')
        .eq('class_id', classId)
        .order('due_date', { ascending: false });
      homeworks = data || [];
    }

    return NextResponse.json({
      success: true,
      data: {
        student: { ...student, parents: studentParent },
        grades: gradesRes.data || [],
        payment: paymentRes.data || null,
        homeworks,
        submissions: submissionsRes.data || [],
        transactions,
      },
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, message: err?.message || 'Erreur serveur.' }, { status: 500 });
  }
}