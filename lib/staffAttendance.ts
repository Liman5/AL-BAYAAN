import type { SupabaseClient } from '@supabase/supabase-js';

// ============================================================
// AL-BAYAAN — Présence du personnel (pointages scanner)
//
// Les pointages des enseignants / de l'administration sont stockés
// dans `terminal_attendance_events` avec :
//   person_type   = 'staff'
//   staff_user_id = users.id de la personne
//
// Aucune table supplémentaire n'est nécessaire : on réutilise les
// scans déjà remontés par les terminaux.
// ============================================================

export type StaffScanStatus = 'present' | 'late';

export interface StaffAttendanceScan {
  id: string;
  localDate: string;
  session: string;
  status: string;
  scannedAt: string;
}

export interface StaffAttendanceSummary {
  today: {
    date: string;
    status: string | null;
    session: string | null;
    scannedAt: string | null;
  };
  /** Fenêtre = année scolaire active (ou 1er janvier à défaut). */
  period: { from: string; to: string };
  year: {
    present: number;
    late: number;
    total: number;
    lastDate: string | null;
  };
  recent: StaffAttendanceScan[];
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Début de l'année scolaire active (ou 1er janvier). */
export async function attendancePeriodStart(supabase: SupabaseClient): Promise<string> {
  const { data } = await supabase
    .from('academic_years')
    .select('start_date, is_active')
    .eq('is_active', true)
    .maybeSingle();

  const start = data?.start_date ? String(data.start_date).slice(0, 10) : null;
  if (start) return start;
  return `${new Date().getFullYear()}-01-01`;
}

/**
 * Résumé de présence d'un membre du personnel :
 *  - aujourd'hui (dernier scan du jour) ;
 *  - totaux de l'année scolaire en cours (présences / retards) ;
 *  - 12 derniers pointages.
 */
export async function loadStaffAttendance(
  supabase: SupabaseClient,
  staffUserId: string,
  options?: { periodFrom?: string; recentLimit?: number },
): Promise<StaffAttendanceSummary> {
  const today = todayIso();
  const from = options?.periodFrom || (await attendancePeriodStart(supabase));
  const recentLimit = options?.recentLimit ?? 12;

  const [todayResult, periodResult] = await Promise.all([
    supabase
      .from('terminal_attendance_events')
      .select('id, local_date, session, status, scanned_at')
      .eq('person_type', 'staff')
      .eq('staff_user_id', staffUserId)
      .eq('local_date', today)
      .order('scanned_at', { ascending: false })
      .limit(5),
    supabase
      .from('terminal_attendance_events')
      .select('id, local_date, session, status, scanned_at')
      .eq('person_type', 'staff')
      .eq('staff_user_id', staffUserId)
      .gte('local_date', from)
      .order('scanned_at', { ascending: false })
      .limit(2000),
  ]);

  const todayRows = (todayResult.data || []) as any[];
  const periodRows = (periodResult.data || []) as any[];

  const present = periodRows.filter((row) => row.status === 'present').length;
  const late = periodRows.filter((row) => row.status === 'late').length;

  return {
    today: {
      date: today,
      status: todayRows[0]?.status ?? null,
      session: todayRows[0]?.session ?? null,
      scannedAt: todayRows[0]?.scanned_at ?? null,
    },
    period: { from, to: today },
    year: {
      present,
      late,
      total: present + late,
      lastDate: periodRows[0]?.local_date ?? null,
    },
    recent: periodRows.slice(0, recentLimit).map((row) => ({
      id: String(row.id),
      localDate: String(row.local_date ?? '').slice(0, 10),
      session: String(row.session ?? ''),
      status: String(row.status ?? ''),
      scannedAt: String(row.scanned_at ?? ''),
    })),
  };
}
