import { NextResponse } from 'next/server';
import { requireVerifiedAdmin } from '@/lib/verifiedAdmin';
import { SCANNER_SESSIONS, validateScannerSchedule } from '@/lib/scannerSessionSchedules';
import { getScannerSettings, SCANNER_SETTINGS_COLUMNS } from '@/lib/scannerConfig';

// ============================================================
// API — Paramètres centralisés du scanner
//
// GET   → configuration de l'établissement (crée les valeurs
//         restrictives par défaut si nécessaire)
// PATCH → mise à jour validée, avec incrément de `config_version`
//
// Les terminaux récupèrent cette configuration à chaque
// synchronisation : elle prime sur les réglages locaux.
// ============================================================

export const runtime = 'nodejs';

async function adminSchoolId(supabase: Extract<Awaited<ReturnType<typeof requireVerifiedAdmin>>, { ok: true }>['supabase'], assigned: string | null) {
  if (assigned) return assigned;
  const { data, error } = await supabase.from('schools').select('id').limit(2);
  if (error) throw new Error('Impossible de vérifier l’établissement.');
  return data.length === 1 ? data[0].id as string : null;
}

export async function GET(request: Request) {
  const guard = await requireVerifiedAdmin(request);
  if (!guard.ok) return guard.response;

  try {
    const { supabase } = guard;
    const schoolId = await adminSchoolId(supabase, guard.schoolId);

    if (!schoolId) {
      return NextResponse.json(
        { success: false, message: 'Aucun établissement configuré.' },
        { status: 409 },
      );
    }

    const settings = await getScannerSettings(supabase, schoolId);
    if (!settings) {
      return NextResponse.json(
        { success: false, message: 'Paramètres indisponibles (migration 30 non appliquée ?).' },
        { status: 409 },
      );
    }

    return NextResponse.json({
      success: true,
      data: { settings, schoolId, schedulesAvailable: settings.session_schedules !== undefined },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err?.message || 'Erreur serveur.' },
      { status: 500 },
    );
  }
}

export async function PATCH(request: Request) {
  const guard = await requireVerifiedAdmin(request);
  if (!guard.ok) return guard.response;

  try {
    const { supabase } = guard;
    const body = await request.json().catch(() => ({}));

    const schoolId = await adminSchoolId(supabase, guard.schoolId);

    if (!schoolId) {
      return NextResponse.json(
        { success: false, message: 'Établissement introuvable.' },
        { status: 400 },
      );
    }
    if (body?.schoolId && body.schoolId !== schoolId) {
      return NextResponse.json(
        { success: false, message: 'Établissement non autorisé.' },
        { status: 403 },
      );
    }

    const update: Record<string, unknown> = {};

    for (const key of [
      'show_photo',
      'show_matricule',
      'show_class_name',
      'show_school_name',
      'show_time',
      'notify_parents',
      'sync_photos',
    ] as const) {
      if (typeof body?.[key] === 'boolean') update[key] = body[key];
    }

    if (body?.session_schedules !== undefined) {
      try {
        const schedules = validateScannerSchedule(body.session_schedules);
        const primary = SCANNER_SESSIONS.find((session) => schedules[session.key])!.key;
        const first = schedules[primary]!;
        update.session_schedules = schedules;
        // Clients déjà installés continuent de recevoir une plage compatible.
        update.attendance_start_time = first.start;
        update.late_after_time = first.lateAfter;
        update.session = primary;
      } catch (error) {
        return NextResponse.json(
          { success: false, message: error instanceof Error ? error.message : 'Horaires invalides.' },
          { status: 400 },
        );
      }
    }

    if (typeof body?.timezone === 'string') {
      const tz = body.timezone.trim().slice(0, 64);
      try {
        new Intl.DateTimeFormat('fr-FR', { timeZone: tz });
        update.timezone = tz;
      } catch {
        return NextResponse.json(
          { success: false, message: 'Fuseau horaire invalide.' },
          { status: 400 },
        );
      }
    }

    if (body?.offline_grace_days !== undefined) {
      const days = Number(body.offline_grace_days);
      if (!Number.isInteger(days) || days < 1 || days > 365) {
        return NextResponse.json(
          { success: false, message: 'Tolérance hors ligne invalide (1 à 365 jours).' },
          { status: 400 },
        );
      }
      update.offline_grace_days = days;
    }

    if (Object.keys(update).length === 0) {
      return NextResponse.json({ success: false, message: 'Aucune modification.' }, { status: 400 });
    }

    const current = await getScannerSettings(supabase, schoolId);
    if (!current || current.session_schedules === undefined) {
      return NextResponse.json(
        { success: false, message: 'Appliquez la migration 43-scanner-session-schedules.sql avant d’enregistrer.' },
        { status: 409 },
      );
    }
    update.config_version = current.config_version + 1;
    update.updated_at = new Date().toISOString();

    const { data, error } = await supabase
      .from('scanner_settings')
      .update(update)
      .eq('school_id', schoolId)
      .eq('config_version', current.config_version)
      .select(SCANNER_SETTINGS_COLUMNS)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ success: false, message: error.message }, { status: 400 });
    }

    if (!data) return NextResponse.json(
      { success: false, message: 'Les paramètres ont changé. Rechargez la page avant de réessayer.' },
      { status: 409 },
    );

    return NextResponse.json({
      success: true,
      message: 'Paramètres enregistrés. Les terminaux les récupéreront à la prochaine synchronisation.',
      data: { settings: data },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err?.message || 'Erreur serveur.' },
      { status: 500 },
    );
  }
}
