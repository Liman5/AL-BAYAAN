import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminGuard';
import { getAdminClient } from '@/lib/terminalAuth';
import { loadStaffAttendance } from '@/lib/staffAttendance';
import { mapStaffCardRow, staffCardMigrationError } from '@/lib/staffCards';

// ============================================================
// API — Dossier d'un membre du personnel (administration)
//
// GET ?profileId=<teacher_profiles.id>
//   → fiche de la personne (identité, carte, rôle, statut)
//   → présence : aujourd'hui + totaux de l'année scolaire + derniers scans
//   → paiements : rémunération prévue / perçue + transactions de l'année
//   → badge QR (actif / révoqué)
//   → `canManage` : true si l'administrateur connecté est super admin
// ============================================================

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  try {
    const supabase = getAdminClient();
    const url = new URL(request.url);
    const profileId = (url.searchParams.get('profileId') || '').trim();

    if (!profileId) {
      return NextResponse.json(
        { success: false, message: 'Personne introuvable.' },
        { status: 400 },
      );
    }

    const { data: profile, error } = await supabase
      .from('teacher_profiles')
      .select(
        'id, user_id, matricule, status, gender, id_number, date_of_birth, profession, address, ' +
          'staff_role, photo_url, school_id, subjects, specializations, notes, hire_date, ' +
          'users (first_name, last_name, email, phone, avatar_url, status)',
      )
      .eq('id', profileId)
      .maybeSingle();

    if (error) {
      return NextResponse.json(
        { success: false, message: staffCardMigrationError(error.message) || error.message },
        { status: 400 },
      );
    }
    if (!profile) {
      return NextResponse.json(
        { success: false, message: 'Profil du personnel introuvable.' },
        { status: 404 },
      );
    }

    const person = mapStaffCardRow(profile);
    const userStatus = String((profile as any).users?.status || '');

    // ---------- Présence ----------
    const attendance = person.userId ? await loadStaffAttendance(supabase, person.userId) : null;

    // ---------- Paiements (année scolaire active) ----------
    const { data: activeYear } = await supabase
      .from('academic_years')
      .select('id, name')
      .eq('is_active', true)
      .maybeSingle();

    let paymentsQuery = supabase
      .from('teacher_payments')
      .select(
        'id, expected_salary, paid_amount, status, academic_year_id, created_at, academic_years (id, name)',
      )
      .eq('teacher_id', profileId);

    if (activeYear?.id) paymentsQuery = paymentsQuery.eq('academic_year_id', activeYear.id);

    const { data: paymentRows, error: paymentsError } = await paymentsQuery;
    if (paymentsError) {
      return NextResponse.json(
        { success: false, message: paymentsError.message },
        { status: 400 },
      );
    }

    const paymentIds = (paymentRows || []).map((row: any) => row.id);
    let transactions: any[] = [];
    if (paymentIds.length > 0) {
      const { data: transactionRows } = await supabase
        .from('payment_transactions')
        .select('id, amount, date, reference, method, period, teacher_payment_id')
        .in('teacher_payment_id', paymentIds)
        .order('date', { ascending: false })
        .limit(60);
      transactions = transactionRows || [];
    }


    const payments = (paymentRows || []).map((row: any) => ({
      id: row.id,
      expectedSalary: Number(row.expected_salary || 0),
      paidAmount: Number(row.paid_amount || 0),
      status: String(row.status || 'unpaid'),
      academicYearId: row.academic_year_id,
      academicYearName: row.academic_years?.name || activeYear?.name || null,
      transactions: transactions
        .filter((transaction) => transaction.teacher_payment_id === row.id)
        .map((transaction) => ({
          id: transaction.id,
          amount: Number(transaction.amount || 0),
          date: transaction.date,
          reference: transaction.reference,
          method: transaction.method,
          period: transaction.period,
        })),
    }));

    const totals = payments.reduce(
      (acc, payment) => ({
        expected: acc.expected + payment.expectedSalary,
        paid: acc.paid + payment.paidAmount,
      }),
      { expected: 0, paid: 0 },
    );

    // ---------- Badge QR ----------
    let badge: {
      status: string;
      tokenPrefix: string | null;
      issuedAt: string | null;
      lastPrintedAt: string | null;
    } | null = null;

    if (person.userId) {
      const { data: badgeRow } = await supabase
        .from('staff_badges')
        .select('status, token_prefix, issued_at, last_printed_at')
        .eq('user_id', person.userId)
        .order('issued_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (badgeRow) {
        badge = {
          status: String(badgeRow.status),
          tokenPrefix: badgeRow.token_prefix || null,
          issuedAt: badgeRow.issued_at || null,
          lastPrintedAt: badgeRow.last_printed_at || null,
        };
      }
    }

    return NextResponse.json({
      success: true,
      data: {
        person,
        accountStatus: userStatus || 'active',
        subjects: Array.isArray((profile as any).subjects) ? (profile as any).subjects : [],
        specializations: Array.isArray((profile as any).specializations)
          ? (profile as any).specializations
          : [],
        hireDate: (profile as any).hire_date || null,
        attendance,
        payments,
        totals,
        academicYearName: activeYear?.name ?? null,
        badge,
        canManage: guard.admin.adminLevel === 'super_admin',
        adminLevel: guard.admin.adminLevel,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err?.message || 'Erreur serveur.' },
      { status: 500 },
    );
  }
}
