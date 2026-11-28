import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

// ============================================================
// GET /api/teacher/scan-attendance?classId=...&date=YYYY-MM-DD
//
// Renvoie les **pointages du scanner d'entrée** (terminal Android) pour
// les élèves d'une classe, à une date donnée. Permet à l'enseignant de :
//   - voir qui est déjà passé (présent / en retard, avec l'heure) ;
//   - repérer ceux qui ne sont pas encore scannés ;
//   - déclarer ensuite les absents / excusés (route attendance existante).
//
// Lecture seule : aucune écriture dans les événements du terminal.
// ============================================================

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL as string;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY as string;

export const runtime = 'nodejs';

export async function GET(request: Request) {
  try {
    if (!supabaseUrl || !serviceRoleKey) {
      return NextResponse.json(
        { success: false, message: 'Configuration Supabase manquante.' },
        { status: 500 },
      );
    }

    const url = new URL(request.url);
    const classId = url.searchParams.get('classId') || '';
    const date = url.searchParams.get('date') || '';

    if (!classId || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return NextResponse.json(
        { success: false, message: 'classId et date (YYYY-MM-DD) sont requis.' },
        { status: 400 },
      );
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // 1. Élèves inscrits dans la classe
    const { data: enrollments, error: enrollmentError } = await admin
      .from('student_enrollments')
      .select('student_id, status')
      .eq('class_id', classId);

    if (enrollmentError) {
      return NextResponse.json(
        { success: false, message: enrollmentError.message },
        { status: 400 },
      );
    }

    const studentIds = Array.from(
      new Set(
        (enrollments || [])
          .filter((row: any) => (row.status || 'active') === 'active')
          .map((row: any) => row.student_id)
          .filter(Boolean),
      ),
    );

    if (studentIds.length === 0) {
      return NextResponse.json({
        success: true,
        data: { scans: [], scannedCount: 0, lateCount: 0, studentIds: [] },
      });
    }

    // 2. Pointages du jour pour ces élèves
    const { data: events, error } = await admin
      .from('terminal_attendance_events')
      .select('id, student_id, student_code, scanned_at, status, session')
      .in('student_id', studentIds)
      .eq('local_date', date)
      .order('scanned_at', { ascending: true });

    if (error) {
      return NextResponse.json({ success: false, message: error.message }, { status: 400 });
    }

    const scans = (events || []).map((row: any) => ({
      studentId: row.student_id,
      studentCode: row.student_code,
      scannedAt: row.scanned_at,
      status: row.status,
      session: row.session,
    }));

    return NextResponse.json({
      success: true,
      data: {
        scans,
        scannedCount: scans.length,
        lateCount: scans.filter((scan) => scan.status === 'late').length,
        studentIds,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err?.message || 'Erreur serveur.' },
      { status: 500 },
    );
  }
}
