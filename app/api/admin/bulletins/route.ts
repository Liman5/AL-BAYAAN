import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminGuard';
import { getAdminClient, hasSupabaseAdminConfig } from '@/lib/terminalAuth';
import {
  BULLETIN_PERIODS,
  BULLETIN_SUBJECTS,
  BULLETIN_SUBJECT_IDS,
  normaliseAppreciationMode,
  normaliseDistinction,
  normalisePeriod,
  toNote,
  toText,
} from '@/lib/bulletins';
import {
  BULLETIN_MIGRATION_HINT,
  BULLETIN_OVERRIDES_MIGRATION_HINT,
  isMissingColumnError,
  isMissingTableError,
  loadBulletinData,
} from '@/lib/bulletinsServer';

// ============================================================
// API — Bulletins officiels (administration)
//
// GET  ?classId=&academicYearId=&period=semestre1
//      → élèves de la classe, notes brutes, vie scolaire,
//        rangs et statistiques calculés + objets window.BULLETINS.
// PUT  { classId, academicYearId, period, studentId, grades, summary }
//      → enregistre les notes (3 interros, devoir, composition)
//        et la vie scolaire d'un élève.
//
// Accès : administrateur uniquement (requireAdmin).
// ============================================================

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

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

  const result = await loadBulletinData({
    supabase: getAdminClient(),
    classId,
    academicYearId: url.searchParams.get('academicYearId'),
    period: url.searchParams.get('period'),
  });

  if (!result.ok) {
    return NextResponse.json(
      { success: false, message: result.message || 'Bulletins indisponibles.' },
      { status: result.status || 400 },
    );
  }

  return NextResponse.json({
    success: true,
    data: {
      period: result.period,
      periodLabel: BULLETIN_PERIODS[result.period].label,
      documentLabel: BULLETIN_PERIODS[result.period].documentLabel,
      academicYear: result.academicYear,
      class: result.classInfo,
      subjects: BULLETIN_SUBJECTS,
      students: result.rows.map((row, index) => ({
        id: row.student.id,
        matricule: row.student.matricule || '',
        firstName: row.student.firstName,
        lastName: row.student.lastName,
        gender: row.student.gender || '',
        dateOfBirth: row.student.dateOfBirth || '',
        status: row.student.status || '',
        moyenne: row.moyenne,
        rang: row.rang,
        grades: row.grades,
        summary: row.summary,
        bulletinIndex: index,
      })),
      classStats: result.classStats,
      bulletins: result.bulletins,
      migrationRequired: Boolean(result.migrationRequired),
      message: result.message || null,
      overridesMigrationRequired: Boolean(result.overridesMigrationRequired),
      overridesMessage: result.overridesMessage || null,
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
  const studentId = String(body?.studentId || '').trim();
  const period = normalisePeriod(body?.period);

  if (!classId || !studentId) {
    return NextResponse.json(
      { success: false, message: 'Classe ou élève manquant.' },
      { status: 400 },
    );
  }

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

  let yearId = String(body?.academicYearId || classRow.academic_year_id || '').trim();
  if (!yearId) {
    const { data: years } = await supabase
      .from('academic_years')
      .select('id, is_active, start_date')
      .order('start_date', { ascending: false });
    const list = (years || []) as Array<{ id: string; is_active?: boolean }>;
    const active = list.find((year) => year.is_active) || list[0];
    yearId = active ? String(active.id) : '';
  }
  if (!yearId) {
    return NextResponse.json(
      { success: false, message: 'Année scolaire introuvable.' },
      { status: 400 },
    );
  }

  const { data: enrollment } = await supabase
    .from('student_enrollments')
    .select('id')
    .eq('student_id', studentId)
    .eq('class_id', classId)
    .eq('academic_year_id', yearId)
    .maybeSingle();
  if (!enrollment) {
    return NextResponse.json(
      { success: false, message: 'Cet élève n’est pas inscrit dans cette classe pour cette année.' },
      { status: 400 },
    );
  }

  const now = new Date().toISOString();
  const validSubjectIds = new Set(BULLETIN_SUBJECT_IDS);
  let overridesWarning = false;

  const gradesInput =
    body?.grades && typeof body.grades === 'object' ? (body.grades as Record<string, any>) : {};
  const gradeRows = Object.entries(gradesInput)
    .filter(([subjectId]) => validSubjectIds.has(subjectId))
    .map(([subjectId, values]) => ({
      id: `bg|${studentId}|${period}|${subjectId}`,
      student_id: studentId,
      class_id: classId,
      academic_year_id: yearId,
      period,
      subject_id: subjectId,
      inter1: toNote(values?.inter1),
      inter2: toNote(values?.inter2),
      inter3: toNote(values?.inter3),
      dev: toNote(values?.dev),
      compo: toNote(values?.compo),
      professeur: toText(values?.professeur),
      appreciation: toText(values?.appreciation),
      appreciation_mode: normaliseAppreciationMode(values?.appreciationMode),
      updated_at: now,
    }));

  if (gradeRows.length > 0) {
    let upsertError: any = (
      await supabase
        .from('bulletin_grades')
        .upsert(gradeRows, { onConflict: 'student_id,class_id,academic_year_id,period,subject_id' })
    ).error;

    // Migration 39 pas encore appliquée : on enregistre quand même les notes
    // (sans le mode d'appréciation) et on le signale à l'appelant.
    if (upsertError && isMissingColumnError(upsertError)) {
      overridesWarning = true;
      const rowsWithoutMode = gradeRows.map(({ appreciation_mode, ...rest }) => rest);
      upsertError = (
        await supabase
          .from('bulletin_grades')
          .upsert(rowsWithoutMode, {
            onConflict: 'student_id,class_id,academic_year_id,period,subject_id',
          })
      ).error;
    }

    if (upsertError) {
      return NextResponse.json(
        {
          success: false,
          message: isMissingTableError(upsertError) ? BULLETIN_MIGRATION_HINT : upsertError.message,
        },
        { status: 400 },
      );
    }
  }

  const summaryInput =
    body?.summary && typeof body.summary === 'object' ? (body.summary as Record<string, any>) : null;
  if (summaryInput) {
    const toCount = (value: unknown, integer: boolean): number | null => {
      if (value === '' || value === null || value === undefined) return null;
      const parsed = Number(String(value).replace(',', '.'));
      if (!Number.isFinite(parsed)) return null;
      const clamped = Math.max(0, parsed);
      return integer ? Math.round(clamped) : Math.round(clamped * 100) / 100;
    };

    const summaryRow = {
      id: `bs|${studentId}|${period}`,
      student_id: studentId,
      class_id: classId,
      academic_year_id: yearId,
      period,
      retards: toCount(summaryInput.retards, true),
      absences: toCount(summaryInput.absences, false),
      sanctions: toText(summaryInput.sanctions),
      observations: toText(summaryInput.observations),
      travail: toText(summaryInput.travail),
      conduite: toText(summaryInput.conduite),
      assiduite: toText(summaryInput.assiduite),
      lieu_edition: toText(summaryInput.lieuEdition),
      date_edition: toText(summaryInput.dateEdition),
      distinction: normaliseDistinction(summaryInput.distinction),
      general_appreciation_mode: normaliseAppreciationMode(summaryInput.generalAppreciationMode),
      general_appreciation: toText(summaryInput.generalAppreciation),
      updated_at: now,
    };

    let summaryUpsertError: any = (
      await supabase
        .from('bulletin_summaries')
        .upsert([summaryRow], { onConflict: 'student_id,class_id,academic_year_id,period' })
    ).error;

    if (summaryUpsertError && isMissingColumnError(summaryUpsertError)) {
      overridesWarning = true;
      const {
        distinction,
        general_appreciation_mode,
        general_appreciation,
        ...summaryWithoutOverrides
      } = summaryRow;
      summaryUpsertError = (
        await supabase
          .from('bulletin_summaries')
          .upsert([summaryWithoutOverrides], {
            onConflict: 'student_id,class_id,academic_year_id,period',
          })
      ).error;
    }

    if (summaryUpsertError) {
      return NextResponse.json(
        {
          success: false,
          message: isMissingTableError(summaryUpsertError)
            ? BULLETIN_MIGRATION_HINT
            : summaryUpsertError.message,
        },
        { status: 400 },
      );
    }
  }

  return NextResponse.json({
    success: true,
    message: overridesWarning
      ? `Notes enregistrées. ${BULLETIN_OVERRIDES_MIGRATION_HINT}`
      : 'Notes du bulletin enregistrées.',
  });
}

