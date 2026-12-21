import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { SITE_IMAGE_SLOTS } from '@/lib/siteImages';
import { requireVerifiedAdmin } from '@/lib/verifiedAdmin';
import {
  detectSiteImage, SiteImageConfigurationError, SITE_IMAGE_MAX_BYTES, writeSiteImage,
} from '@/lib/siteImageStorage';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ALLOWED_SLOTS = new Set(SITE_IMAGE_SLOTS.map(slot => slot.key));
const fail = (message: string, status: number) => NextResponse.json({ success: false, message }, { status });

export async function POST(request: NextRequest) {
  const admin = await requireVerifiedAdmin(request);
  if (!admin.ok) return admin.response;

  if (Number(request.headers.get('content-length')) > SITE_IMAGE_MAX_BYTES + 16 * 1024) {
    return fail('Image trop lourde (4 Mo maximum après recadrage).', 413);
  }
  const form = await request.formData().catch(() => null);
  if (!form) return fail('Requête invalide.', 400);
  const file = form.get('file');
  const slot = String(form.get('slot') || '');

  if (!(file instanceof File) || !file.size) return fail('Aucun fichier reçu.', 400);
  if (!ALLOWED_SLOTS.has(slot)) return fail('Emplacement inconnu.', 400);
  if (file.size > SITE_IMAGE_MAX_BYTES) return fail('Image trop lourde (4 Mo maximum après recadrage).', 413);

  const bytes = new Uint8Array(await file.arrayBuffer());
  const format = detectSiteImage(bytes);
  if (!format || (file.type && file.type !== format.contentType)) {
    return fail('Format d’image non reconnu (JPEG, PNG ou WebP).', 400);
  }
  const filename = `${slot}-${randomUUID()}.${format.extension}`;

  try {
    const storage = await writeSiteImage(filename, bytes, format.contentType);
    return NextResponse.json({ success: true, path: `/api/site-images/file/${filename}`, storage });
  } catch (error) {
    return fail(error instanceof SiteImageConfigurationError ? error.message : 'Le stockage des images est momentanément indisponible.', 503);
  }
}
