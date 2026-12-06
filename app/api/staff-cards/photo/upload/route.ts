import { promises as fs } from 'fs';
import path from 'path';
import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminGuard';
import { getAdminClient, hasSupabaseAdminConfig } from '@/lib/terminalAuth';

// ============================================================
// API — Téléversement d'une photo de carte d'identité
//
// * Administration : peut changer la photo de n'importe qui
//   (champ `profileId`).
// * Enseignant : peut changer UNIQUEMENT sa propre photo.
//
// Le fichier est écrit dans `data/staff-photos/` et l'URL renvoyée
// est enregistrée par l'appelant via PATCH (une seule écriture en
// base, donc aucune incohérence si l'utilisateur annule).
// ============================================================

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PHOTO_DIR = path.join(process.cwd(), 'data', 'staff-photos');
const MAX_BYTES = 6 * 1024 * 1024;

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
    const cookieStore = await cookies();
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

  try {
    await fs.mkdir(PHOTO_DIR, { recursive: true });
    await fs.writeFile(path.join(PHOTO_DIR, filename), buffer);
    return NextResponse.json({
      success: true,
      url: `/api/staff-cards/photo/${filename}`,
    });
  } catch {
    return NextResponse.json(
      { success: false, message: 'Impossible d’enregistrer la photo sur le serveur.' },
      { status: 500 },
    );
  }
}
