import { NextRequest, NextResponse } from 'next/server';
import { detectSiteImage, isSiteImageFilename, PUBLIC_IMAGE_CACHE, readSiteImage } from '@/lib/siteImageStorage';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const failure = (message: string, status: number) =>
  new NextResponse(message, { status, headers: { 'Cache-Control': 'no-store' } });

export async function GET(_request: NextRequest, { params }: { params: Promise<{ filename: string }> }) {
  const { filename } = await params;
  if (!isSiteImageFilename(filename)) return failure('Image introuvable.', 404);
  try {
    const bytes = await readSiteImage(filename);
    const format = bytes && detectSiteImage(bytes);
    if (!bytes || !format) return failure('Image introuvable.', 404);

    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        'Content-Type': format.contentType,
        'Content-Length': String(bytes.byteLength),
        'Cache-Control': PUBLIC_IMAGE_CACHE,
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return failure('Image momentanément indisponible.', 503);
  }
}
