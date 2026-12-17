import { promises as fs } from 'fs';
import path from 'path';
import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminGuard';
import { getAdminClient, hasSupabaseAdminConfig } from '@/lib/terminalAuth';
import { hasR2Config, r2PutObject, r2StaffPhotoKey } from '@/lib/r2';

// ============================================================
// API — Téléversement d'une photo de carte d'identité
//
// * Administration : peut changer la photo de n'importe qui
//   (champ `profileId`).
// * Enseignant : peut changer UNIQUEMENT sa propre photo.
//
// Stockage :
//   1. Cloudflare R2 dès que les variables R2_* sont configurées
//      (stockage persistant — indispensable sur un hébergement
//      serverless dont le disque est en lecture seule) ;
//   2. sinon `data/staff-photos/` (développement local).
//
// Dans les deux cas l'URL renvoyée est `/api/staff-cards/photo/<fichier>`
// (même origine → aucun problème CORS pour l'export PDF canvas), et
// elle est enregistrée par l'appelant via PATCH (une seule écriture
// en base, donc aucune incohérence si l'utilisateur annule).
// ============================================================

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PHOTO_DIR = path.join(process.cwd(), 'data', 'staff-photos');
const MAX_BYTES = 6 * 1024 * 1024;

/** Rôles qui doivent recevoir l'erreur exacte de la garde admin. */
const ADMIN_ROLES = new Set([
  'admin',
  'administrateur',
  'super_admin',
  'super-admin',
  'school_admin',
  'school-admin',
  'superadmin',
  'schooladmin',
]);

function contentTypeFor(extension: string): string {
  return extension === 'png' ? 'image/png' : extension === 'webp' ? 'image/webp' : 'image/jpeg';
}

function detectExtension(buffer: Buffer): string | null {
  if (buffer[0] === 0xff && buffer[1] === 0xd8) return 'jpg';
  if (
    buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'png';
  }
  if (buffer.subarray(0, 4).toString() === 'RIFF' && buffer.subarray(8, 12).toString() === 'WEBP') {
    return 'webp';
  }
  return null;
}

function slugify(value: unknown, fallback: string): string {
  const slug = String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || fallback;
}

export async function POST(request: NextRequest) {
  if (!hasSupabaseAdminConfig()) {
    return NextResponse.json(
      { success: false, message: 'Configuration Supabase manquante.' },
      { status: 500 },
    );
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ success: false, message: 'Requête invalide.' }, { status: 400 });
  }

  const file = form.get('file');
  const requestedProfileId = String(form.get('profileId') || '').trim();

  if (!(file instanceof File)) {
    return NextResponse.json({ success: false, message: 'Aucun fichier reçu.' }, { status: 400 });
  }
  if (!file.type.startsWith('image/')) {
    return NextResponse.json(
      { success: false, message: 'Le fichier doit être une image.' },
      { status: 400 },
    );
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json(
      { success: false, message: 'Image trop lourde (6 Mo maximum).' },
      { status: 413 },
    );
  }

  const supabase = getAdminClient();
  const cookieStore = await cookies();
  const role = (cookieStore.get('userRole')?.value || '').trim().toLowerCase();
  let profileId = '';

  const adminGuard = await requireAdmin();
  if (adminGuard.ok) {
    profileId = requestedProfileId;
    if (!profileId) {
      return NextResponse.json(
        { success: false, message: 'Personne cible introuvable.' },
        { status: 400 },
      );
    }
  } else {
    // Rôle administrateur mais garde refusée (session expirée, profil admin
    // absent…) : on renvoie l'erreur exacte plutôt que « aucune carte
    // associée à ce compte », qui masquait la vraie cause.
    if (ADMIN_ROLES.has(role)) return adminGuard.response;

    const userId = cookieStore.get('userId')?.value;
    if (!userId) {
      return NextResponse.json(
        { success: false, message: 'Session introuvable. Reconnectez-vous.' },
        { status: 401 },
      );
    }
    const { data: ownProfile } = await supabase
      .from('teacher_profiles')
      .select('id')
      .eq('user_id', userId)
      .maybeSingle();

    if (!ownProfile?.id) {
      return NextResponse.json(
        { success: false, message: 'Aucune carte associée à ce compte.' },
        { status: 403 },
      );
    }
    profileId = ownProfile.id;
  }

  const { data: profile } = await supabase
    .from('teacher_profiles')
    .select('id, id_number')
    .eq('id', profileId)
    .maybeSingle();

  if (!profile) {
    return NextResponse.json(
      { success: false, message: 'Profil du personnel introuvable.' },
      { status: 404 },
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const extension = detectExtension(buffer);
  if (!extension) {
    return NextResponse.json(
      { success: false, message: 'Format d’image non reconnu (JPEG, PNG ou WebP).' },
      { status: 400 },
    );
  }

  const slug = slugify(profile.id_number || profile.id, 'staff');
  const filename = `${slug}-${Date.now()}.${extension}`;
  const contentType = contentTypeFor(extension);

  // 1) Cloudflare R2 — stockage persistant (production).
  if (hasR2Config()) {
    try {
      await r2PutObject({
        key: r2StaffPhotoKey(filename),
        body: buffer,
        contentType,
        cacheControl: 'public, max-age=31536000, immutable',
      });
      return NextResponse.json({
        success: true,
        url: `/api/staff-cards/photo/${filename}`,
        storage: 'r2',
      });
    } catch (err: any) {
      const detail = err?.message || 'erreur inconnue';
      return NextResponse.json(
        {
          success: false,
          message: `Téléversement vers Cloudflare R2 impossible : ${detail}`,
        },
        { status: 502 },
      );
    }
  }

  // 2) Disque local — développement uniquement (non persistant en serverless).
  try {
    await fs.mkdir(PHOTO_DIR, { recursive: true });
    await fs.writeFile(path.join(PHOTO_DIR, filename), buffer);
    return NextResponse.json({
      success: true,
      url: `/api/staff-cards/photo/${filename}`,
      storage: 'local',
    });
  } catch (err: any) {
    const code = err?.code ? ` (${err.code})` : '';
    return NextResponse.json(
      {
        success: false,
        message:
          `Impossible d’enregistrer la photo sur le serveur${code}. ` +
          'Configurez Cloudflare R2 (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, ' +
          'R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME) pour activer le stockage en ligne.',
      },
      { status: 500 },
    );
  }
}
