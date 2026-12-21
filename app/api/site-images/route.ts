import { NextRequest, NextResponse } from 'next/server';
import { requireVerifiedAdmin } from '@/lib/verifiedAdmin';
import {
  readSiteImageOverrides, SiteImageConfigurationError,
  validateSiteImageOverrides, writeSiteImageOverrides,
} from '@/lib/siteImageStorage';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const noStore = { 'Cache-Control': 'no-store' };

export async function GET() {
  try {
    return NextResponse.json(
      { success: true, images: await readSiteImageOverrides() },
      { headers: noStore },
    );
  } catch {
    return NextResponse.json(
      { success: false, message: 'Les images personnalisées sont momentanément indisponibles.' },
      { status: 503, headers: noStore },
    );
  }
}

export async function POST(request: NextRequest) {
  const admin = await requireVerifiedAdmin(request);
  if (!admin.ok) return admin.response;
  if (Number(request.headers.get('content-length')) > 40 * 1024) {
    return NextResponse.json({ success: false, message: 'Configuration trop lourde.' }, { status: 413 });
  }

  const images = validateSiteImageOverrides(await request.json().catch(() => null));
  if (!images) {
    return NextResponse.json({
      success: false,
      message: 'Configuration invalide. Indiquez un fichier public du site ou une URL HTTPS, pas des données d’image.',
    }, { status: 400 });
  }

  try {
    await writeSiteImageOverrides(images);
    return NextResponse.json({ success: true, images }, { headers: noStore });
  } catch (error) {
    return NextResponse.json({
      success: false,
      message: error instanceof SiteImageConfigurationError ? error.message : 'Impossible de publier les images du site.',
    }, { status: 503, headers: noStore });
  }
}
