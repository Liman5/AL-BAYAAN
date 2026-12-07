import { randomUUID } from 'crypto';
import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminGuard';
import { getAdminClient } from '@/lib/terminalAuth';

// ============================================================
// API — Affectation d'un élève / d'une classe / d'un enseignant
//       à une ou plusieurs sections
//
// POST /api/admin/sections/assign
//   { kind: 'student' | 'class' | 'teacher',
//     id: string,
//     sectionIds: string[] }
//
// Sémantique « remplacement » : les sections envoyées deviennent
// exactement celles du membre pour l'année active. Un élève peut
// donc suivre plusieurs sections, une classe appartenir à plusieurs
// sections (classe fusionnée), un enseignant couvrir plusieurs
// sections.
// ============================================================

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const KINDS = {
  student: { table: 'student_sections', fk: 'student_id' },
  class: { table: 'class_sections', fk: 'class_id' },
  teacher: { table: 'teacher_sections', fk: 'teacher_id' },
} as const;

type Kind = keyof typeof KINDS;

async function activeYearId(supabase: ReturnType<typeof getAdminClient>) {
  const { data } = await supabase
    .from('academic_years')
    .select('id, is_active, start_date')
    .order('start_date', { ascending: false });

  const years = data || [];
  const active = years.find((y: any) => y.is_active) || years[0] || null;
  return active?.id ? String(active.id) : null;
}

export async function POST(request: Request) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  try {
    const body = await request.json();
    const kind = String(body.kind || '') as Kind;
    const id = String(body.id || '').trim();
    const rawSections: unknown = body.sectionIds;

    if (!KINDS[kind]) {
      return NextResponse.json(
        { success: false, message: 'Type de membre inconnu.' },
        { status: 400 },
      );
    }
    if (!id) {
      return NextResponse.json(
        { success: false, message: 'Identifiant du membre requis.' },
        { status: 400 },
      );
    }
    if (!Array.isArray(rawSections)) {
      return NextResponse.json(
        { success: false, message: 'Liste de sections invalide.' },
        { status: 400 },
      );
    }

    const sectionIds = Array.from(
      new Set(rawSections.map((value) => String(value || '').trim()).filter(Boolean)),
    );

    const { table, fk } = KINDS[kind];
    const supabase = getAdminClient();
    const yearId = await activeYearId(supabase);

    // Les sections demandées doivent exister.
    if (sectionIds.length > 0) {
      const { data: validSections, error: sectionsError } = await supabase
        .from('sections')
        .select('id')
        .in('id', sectionIds);

      if (sectionsError) {
        return NextResponse.json(
          { success: false, message: sectionsError.message },
          { status: 400 },
        );
      }

      const validIds = new Set((validSections || []).map((s: any) => s.id));
      const unknown = sectionIds.filter((sectionId) => !validIds.has(sectionId));
      if (unknown.length > 0) {
        return NextResponse.json(
          { success: false, message: `Section introuvable : ${unknown.join(', ')}` },
          { status: 400 },
        );
      }
    }

    const { data: existing, error: existingError } = await supabase
      .from(table)
      .select('id, section_id, academic_year_id')
      .eq(fk, id);

    if (existingError) {
      return NextResponse.json(
        { success: false, message: existingError.message },
        { status: 400 },
      );
    }

    // Rattachements de l'année active + rattachements globaux.
    const current = (existing || []).filter(
      (row: any) => !row.academic_year_id || !yearId || row.academic_year_id === yearId,
    );
    const currentSectionIds = new Set(current.map((row: any) => row.section_id));
    const targetSectionIds = new Set(sectionIds);

    const toDelete = current.filter((row: any) => !targetSectionIds.has(row.section_id));
    const toAdd = sectionIds.filter((sectionId) => !currentSectionIds.has(sectionId));

    if (toDelete.length > 0) {
      const { error } = await supabase
        .from(table)
        .delete()
        .in(
          'id',
          toDelete.map((row: any) => row.id),
        );

      if (error) {
        return NextResponse.json({ success: false, message: error.message }, { status: 400 });
      }
    }

    if (toAdd.length > 0) {
      const rows = toAdd.map((sectionId) => ({
        id: `secm-${randomUUID()}`,
        [fk]: id,
        section_id: sectionId,
        academic_year_id: yearId,
        ...(kind === 'student' ? { status: 'active' } : {}),
      }));

      const { error } = await supabase.from(table).insert(rows);
      if (error) {
        return NextResponse.json({ success: false, message: error.message }, { status: 400 });
      }
    }

    return NextResponse.json({
      success: true,
      data: {
        kind,
        id,
        sectionIds,
        added: toAdd.length,
        removed: toDelete.length,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err?.message || 'Erreur serveur.' },
      { status: 500 },
    );
  }
}
