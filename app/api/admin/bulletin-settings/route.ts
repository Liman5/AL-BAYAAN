import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminGuard';
import { getAdminClient, hasSupabaseAdminConfig } from '@/lib/terminalAuth';
import {
  BULLETIN_SUBJECT_IDS,
  normaliseAppreciationMode,
  normaliseDistinction,
  normalisePeriod,
  toText,
} from '@/lib/bulletins';
import {
  BULLETIN_SETTINGS_MIGRATION_HINT,
  isMissingColumnError,
  isMissingTableError,
  loadBulletinSettings,
} from '@/lib/bulletinsServer';

// ============================================================
// API — Configuration globale du bulletin (administration)
//
// GET ?classId=&academicYearId=&period=semestre1
// PUT { classId, academicYearId?, period, config }
//
// La configuration est enregistrée pour la classe + l'année + la
// période et s'applique à TOUS les bulletins (tous les élèves) :
//   * appréciations de matières : remplies automatiquement ou
//     laissées vides (écriture manuscrite), surcharge par matière ;
//   * distinction par défaut ;
//   * appréciation de la moyenne générale (auto / texte / vide) ;
//   * « Fait à … / le … » par défaut.
// Les réglages individuels (par élève) restent prioritaires.
// ============================================================

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function resolveYearId(
  supabase: ReturnType<typeof getAdminClient>,
  requested: string | null | undefined,
  classYearId: string | null,
): Promise<string | null> {
  for (const candidate of [requested, classYearId]) {
    if (!candidate) continue;
    const { data } = await supabase.from('academic_years').select('id').eq('id', candidate).maybeSingle();
    if (data?.id) return String(data.id);
  }
  const { data } = await supabase
    .from('academic_years')
    .select('id, is_active, start_date')
    .order('start_date', { ascending: false });
  const years = (data || []) as Array<{ id: string; is_active?: boolean }>;
  const active = years.find((year) => year.is_active) || years[0];
  return active ? String(active.id) : null;
}

export async function GET(request: NextRequest) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;
  if (!hasSupabaseAdminConfig()) {
    return NextResponse.json(
      { success: false, message: 'Configuration Supabase manquante.' },
      { status: 500 },
    );
  }

  const url = new URL(request.url);
  const classId = (url.searchParams.get('classId') || '').trim();
  if (!classId) {
    return NextResponse.json({ success: false, message: 'Classe non précisée.' }, { status: 400 });
  }

  const supabase = getAdminClient();
  const { data: classRow } = await supabase
    .from('classes')
    .select('id, academic_year_id')
    .eq('id', classId)
    .maybeSingle();
  if (!classRow) {
    return NextResponse.json({ success: false, message: 'Classe introuvable.' }, { status: 404 });
  }

  const period = normalisePeriod(url.searchParams.get('period'));
  const yearId = await resolveYearId(supabase, url.searchParams.get('academicYearId'), classRow.academic_year_id);
  if (!yearId) {
    return NextResponse.json(
      { success: false, message: 'Année scolaire introuvable.' },
      { status: 400 },
    );
  }

  const settings = await loadBulletinSettings(supabase, classId, yearId, period);
  return NextResponse.json({
    success: true,
    data: {
      config: settings.config,
      rowExists: settings.rowExists,
      migrationRequired: settings.migrationRequired,
      message: settings.migrationRequired ? BULLETIN_SETTINGS_MIGRATION_HINT : null,
    },
  });
}

export async function PUT(request: NextRequest) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;
  if (!hasSupabaseAdminConfig()) {
    return NextResponse.json(
      { success: false, message: 'Configuration Supabase manquante.' },
      { status: 500 },
    );
  }

  let body: any;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, message: 'Requête invalide.' }, { status: 400 });
  }

  const classId = String(body?.classId || '').trim();
  if (!classId) {
    return NextResponse.json({ success: false, message: 'Classe non précisée.' }, { status: 400 });
  }
  const input = body?.config && typeof body.config === 'object' ? body.config : {};
  const period = normalisePeriod(body?.period);

  const supabase = getAdminClient();
  const { data: classRow, error: classError } = await supabase
    .from('classes')
    .select('id, academic_year_id')
    .eq('id', classId)
    .maybeSingle();
  if (classError) {
    return NextResponse.json({ success: false, message: classError.message }, { status: 400 });
  }
  if (!classRow) {
    return NextResponse.json({ success: false, message: 'Classe introuvable.' }, { status: 404 });
  }

  const yearId = await resolveYearId(supabase, body?.academicYearId, classRow.academic_year_id);
  if (!yearId) {
    return NextResponse.json(
      { success: false, message: 'Année scolaire introuvable.' },
      { status: 400 },
    );
  }

  const validSubjectIds = new Set(BULLETIN_SUBJECT_IDS);

  const subjectModes: Record<string, string> = {};
  const rawModes = input.subjectAppreciationModes;
  if (rawModes && typeof rawModes === 'object') {
    for (const [subjectId, value] of Object.entries(rawModes as Record<string, unknown>)) {
      if (!validSubjectIds.has(subjectId)) continue;
      const raw = String(value ?? '').trim().toLowerCase();
      if (!raw || raw === 'inherit' || raw === 'default') continue; // suit le réglage global
      subjectModes[subjectId] = normaliseAppreciationMode(raw);
    }
  }

  const subjectTexts: Record<string, string> = {};
  const rawTexts = input.subjectAppreciations;
  if (rawTexts && typeof rawTexts === 'object') {
    for (const [subjectId, value] of Object.entries(rawTexts as Record<string, unknown>)) {
      if (!validSubjectIds.has(subjectId)) continue;
      const text = toText(value);
      if (text) subjectTexts[subjectId] = text;
    }
  }

  const generalMode = normaliseAppreciationMode(input.generalAppreciationMode);

  const row = {
    id: `bset|${classId}|${yearId}|${period}`,
    class_id: classId,
    academic_year_id: yearId,
    period,
    default_appreciation_mode: normaliseAppreciationMode(input.defaultAppreciationMode),
    subject_appreciation_modes: subjectModes,
    subject_appreciations: subjectTexts,
    default_distinction: normaliseDistinction(input.defaultDistinction),
    general_appreciation_mode: generalMode,
    general_appreciation: generalMode === 'custom' ? toText(input.generalAppreciation) : null,
    lieu_edition: toText(input.lieuEdition),
    date_edition: toText(input.dateEdition),
    updated_at: new Date().toISOString(),
  };

  const { error } = await supabase
    .from('bulletin_settings')
    .upsert([row], { onConflict: 'class_id,academic_year_id,period' });

  if (error) {
    const migrationRequired = isMissingTableError(error) || isMissingColumnError(error);
    return NextResponse.json(
      {
        success: false,
        message: migrationRequired ? BULLETIN_SETTINGS_MIGRATION_HINT : error.message,
      },
      { status: 400 },
    );
  }

  return NextResponse.json({
    success: true,
    message: 'Configuration du bulletin enregistrée — appliquée à tous les bulletins de la classe.',
  });
}

