import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminGuard';
import { getAdminClient } from '@/lib/terminalAuth';
import {
  formatAcademicYearLabel,
  isIsoDate,
  normaliseIdYearSuffix,
  resolveStaffCardSettings,
} from '@/lib/staffCardSettings';

// ============================================================
// API — Réglages du verso des cartes d'identité
//
// GET   → année scolaire imprimée, date d'expiration, série d'ID
// PATCH → enregistre les réglages (administration uniquement)
//
// Les deux textes du verso ne sont plus dans l'image : ils sont
// rendus par la carte, donc modifiables sans refaire le modèle.
// ============================================================

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MISSING_TABLE_HINT =
  'Table des réglages absente : exécutez « npm run db:sql prisma/sql/34-staff-card-settings.sql ».';

function isMissingTable(message?: string): boolean {
  const text = String(message || '');
  return (
    text.includes('does not exist') ||
    text.includes('schema cache') ||
    text.includes('PGRST205') ||
    text.includes('relation')
  );
}

export async function GET() {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  try {
    const settings = await resolveStaffCardSettings(getAdminClient());
    return NextResponse.json({ success: true, data: { settings } });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err?.message || 'Erreur serveur.' },
      { status: 500 },
    );
  }
}

export async function PATCH(request: Request) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  try {
    const supabase = getAdminClient();
    const body = await request.json().catch(() => ({}));

    const updates: Record<string, unknown> = {};

    if ('academicYearLabel' in body) {
      const label = formatAcademicYearLabel(body.academicYearLabel);
      if (!label) {
        return NextResponse.json(
          { success: false, message: 'Année scolaire invalide (ex. « 2026–2027 »).' },
          { status: 400 },
        );
      }
      updates.academic_year_label = label;
    }

    if ('expiresOn' in body) {
      if (!isIsoDate(body.expiresOn)) {
        return NextResponse.json(
          { success: false, message: 'Date d’expiration invalide (AAAA-MM-JJ attendu).' },
          { status: 400 },
        );
      }
      updates.expires_on = body.expiresOn;
    }

    if ('idYearSuffix' in body) {
      const suffix = normaliseIdYearSuffix(body.idYearSuffix);
      if (!suffix) {
        return NextResponse.json(
          { success: false, message: 'Année de série invalide (2 chiffres, ex. « 25 »).' },
          { status: 400 },
        );
      }
      updates.id_year_suffix = suffix;
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json(
        { success: false, message: 'Aucun réglage à enregistrer.' },
        { status: 400 },
      );
    }

    updates.updated_at = new Date().toISOString();

    const { error } = await supabase
      .from('staff_card_settings')
      .upsert({ id: 'global', ...updates }, { onConflict: 'id' });

    if (error) {
      return NextResponse.json(
        {
          success: false,
          message: isMissingTable(error.message) ? MISSING_TABLE_HINT : error.message,
        },
        { status: 400 },
      );
    }

    const settings = await resolveStaffCardSettings(supabase);
    return NextResponse.json({
      success: true,
      message: 'Réglages des cartes enregistrés.',
      data: { settings },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err?.message || 'Erreur serveur.' },
      { status: 500 },
    );
  }
}
