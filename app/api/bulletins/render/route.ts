import { promises as fs } from 'fs';
import path from 'path';
import { NextRequest, NextResponse } from 'next/server';
import { requireVerifiedAdmin } from '@/lib/verifiedAdmin';
import { getAdminClient, hasSupabaseAdminConfig } from '@/lib/terminalAuth';
import {
  buildDemoBulletin,
  injectBulletinData,
  normalisePeriod,
  type BulletinPayload,
} from '@/lib/bulletins';
import { loadBulletinData } from '@/lib/bulletinsServer';

// ============================================================
// API — Rendu du bulletin officiel (gabarit HTML autonome)
//
// GET /api/bulletins/render?classId=…&academicYearId=…&period=semestre1
//     &studentId=…   (optionnel : sinon toute la classe)
//     &demo=1        (élève fictif, pour vérifier le rendu)
//
// Le fichier `data/bulletins/bulletin-modele.html` est servi
// TEL QUEL : seule la ligne du marqueur `/* __DATA_HOOK__ */` est
// remplacée par `window.BULLETINS = [...]`. Design, couleurs, logo
// et mise en page restent strictement identiques.
//
// Accès : administrateur vérifié uniquement. Le rendu est conçu pour l'impression A4
// (@page A4, marges 0, arrière-plans/logo en filigrane activés).
// ============================================================

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const TEMPLATE_PATH = path.join(process.cwd(), 'data', 'bulletins', 'bulletin-modele.html');

export async function GET(request: NextRequest) {
  try {
    const url = new URL(request.url);
    const classId = (url.searchParams.get('classId') || '').trim();
    const academicYearId = url.searchParams.get('academicYearId');
    const period = normalisePeriod(url.searchParams.get('period'));
    const studentId = (url.searchParams.get('studentId') || '').trim();
    const studentIdsParam = (url.searchParams.get('studentIds') || '')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean);
    const demo = url.searchParams.get('demo') === '1';

    const adminGuard = await requireVerifiedAdmin(request);
    if (!adminGuard.ok) return adminGuard.response;

    let payloads: BulletinPayload[] = [];

    if (demo) {
      payloads = buildDemoBulletin({ period });
    } else {
      if (!classId) {
        return NextResponse.json(
          { success: false, message: 'Classe non précisée.' },
          { status: 400 },
        );
      }
      if (!hasSupabaseAdminConfig()) {
        return NextResponse.json(
          { success: false, message: 'Configuration Supabase manquante.' },
          { status: 500 },
        );
      }

      const result = await loadBulletinData({
        supabase: getAdminClient(),
        classId,
        academicYearId,
        period,
      });
      if (!result.ok) {
        return NextResponse.json(
          { success: false, message: result.message || 'Bulletins indisponibles.' },
          { status: result.status || 400 },
        );
      }

      if (studentIdsParam.length > 0) {
        // Sélection de plusieurs élèves (ordre de la classe conservé).
        const wanted = new Set(studentIdsParam);
        payloads = result.rows
          .map((row, index) => (wanted.has(row.student.id) ? result.bulletins[index] : null))
          .filter((bulletin): bulletin is BulletinPayload => bulletin !== null);
        if (payloads.length === 0) {
          return NextResponse.json(
            { success: false, message: 'Aucun élève sélectionné n’appartient à cette classe.' },
            { status: 404 },
          );
        }
      } else if (studentId) {
        const index = result.rows.findIndex((row) => row.student.id === studentId);
        if (index < 0) {
          return NextResponse.json(
            { success: false, message: 'Élève introuvable dans cette classe.' },
            { status: 404 },
          );
        }
        payloads = [result.bulletins[index]];
      } else {
        payloads = result.bulletins;
      }
    }

    const template = await fs.readFile(TEMPLATE_PATH, 'utf8');
    const html = injectBulletinData(template, payloads);

    return new NextResponse(html, {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: err?.message || 'Rendu du bulletin impossible.' },
      { status: 500 },
    );
  }
}
