import { promises as fs } from 'fs';
import path from 'path';
import { NextRequest, NextResponse } from 'next/server';
import { hasR2Config, r2GetObject, r2StaffPhotoKey } from '@/lib/r2';

// ============================================================
// API — Photos des cartes d'identité du personnel
//
// 1. fichiers importés présents dans `data/staff-photos/` ;
// 2. sinon objets du bucket Cloudflare R2 (`R2_PHOTO_PREFIX`,
//    défaut « staff-cards/ ») — c'est là que sont écrites les
//    photos téléversées depuis l'interface.
//
// Servir via cette route (même origine que l'application) évite
// tout problème CORS lors du rendu canvas (export PDF aplati).
// Aucun nom de fichier arbitraire n'est accepté.
// ============================================================

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PHOTO_DIR = path.join(process.cwd(), 'data', 'staff-photos');
const SAFE_NAME = /^[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp)$/;

function contentTypeFor(extension: string): string {
  return extension === 'png' ? 'image/png' : extension === 'webp' ? 'image/webp' : 'image/jpeg';
}

function imageHeaders(contentType: string, length: number) {
  return {
    'Content-Type': contentType,
    'Content-Length': String(length),
    'Cache-Control': 'public, max-age=31536000, immutable',
  };
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ filename: string }> },
) {
  const { filename } = await params;
  const safeName = path.basename(filename);

  if (safeName !== filename || !SAFE_NAME.test(safeName)) {
    return new NextResponse('Image introuvable.', { status: 404 });
  }

  const extension = path.extname(safeName).slice(1).toLowerCase();

  // 1) Disque local (photos importées / développement).
  try {
    const file = await fs.readFile(path.join(PHOTO_DIR, safeName));
    return new NextResponse(new Uint8Array(file), {
      headers: imageHeaders(contentTypeFor(extension), file.byteLength),
    });
  } catch {
    // Absent du disque → on tente Cloudflare R2.
  }

  // 2) Cloudflare R2 (photos téléversées depuis l'interface).
  if (hasR2Config()) {
    try {
      const object = await r2GetObject(r2StaffPhotoKey(safeName));
      if (object) {
        return new NextResponse(new Uint8Array(object.body), {
          headers: imageHeaders(
            object.contentType || contentTypeFor(extension),
            object.body.byteLength,
          ),
        });
      }
    } catch {
      // R2 indisponible → 404 ci-dessous.
    }
  }

  return new NextResponse('Image introuvable.', { status: 404 });
}
