import { createHash } from 'node:crypto';
import { getR2Config, r2GetObject, R2Error, signR2Request } from '../lib/r2';
import { SITE_IMAGE_SLOTS, type SiteImageMap } from '../lib/siteImages';
import { detectSiteImage, PUBLIC_IMAGE_CACHE, SITE_IMAGE_MAX_BYTES } from '../lib/siteImageStorage';

const CONFIG_KEY = 'site-images-v1/config/overrides.json';
const PREFIX = 'site-images-v1/assets/';
const ALLOWED_SOURCES = new Set([
  'https://images.unsplash.com/photo-1557804506-669a67965ba0?auto=format&fit=crop&w=1600&q=80',
  'https://images.unsplash.com/photo-1503676260728-1c00da094a0b?auto=format&fit=crop&w=1600&q=80',
  'https://images.unsplash.com/photo-1580582932707-520aed937b7b?auto=format&fit=crop&w=1600&q=80',
]);

const sha = (body: Uint8Array) => createHash('sha256').update(body).digest('hex');

async function loadIllustration(source: string): Promise<Buffer> {
  if (!ALLOWED_SOURCES.has(source)) throw new Error('Source publique non autorisée par ce script.');
  const res = await fetch(source, { redirect: 'error', signal: AbortSignal.timeout(15_000) });
  if (!res.ok || !res.body || Number(res.headers.get('content-length')) > SITE_IMAGE_MAX_BYTES) {
    throw new Error('Impossible de récupérer une illustration dans la taille permise.');
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > SITE_IMAGE_MAX_BYTES) throw new Error('Illustration trop volumineuse.');
      chunks.push(value);
    }
  } finally { await reader.cancel().catch(() => undefined); }
  return Buffer.concat(chunks);
}

async function putIfAbsent(key: string, body: Uint8Array, contentType: string, cacheControl: string) {
  const request = signR2Request({
    method: 'PUT', key, payloadHash: sha(body),
    headers: { 'if-none-match': '*', 'content-type': contentType, 'cache-control': cacheControl },
  });
  const res = await fetch(request.url, {
    method: 'PUT', headers: request.headers, body: new Uint8Array(body),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok && res.status !== 412) {
    throw new R2Error(`Écriture conditionnelle R2 refusée (HTTP ${res.status}).`, res.status);
  }
  return res.ok;
}

async function main() {
  const args = process.argv.slice(2);
  if (args.some(arg => arg !== '--apply') || args.length > 1) {
    throw new Error('Usage : node --env-file=.env.local --import tsx scripts/seed-public-site-images.ts [--apply]');
  }
  const apply = args.includes('--apply');
  if (!getR2Config()) throw new Error('R2 n’est pas configuré.');

  // L’existence du moindre manifeste, même vide, désactive l’amorçage.
  if (await r2GetObject(CONFIG_KEY)) throw new Error('La configuration R2 existe déjà ; aucune écriture effectuée.');

  const catalogue = new Map<string, { filename: string; bytes: Uint8Array; type: string }>();
  const references: SiteImageMap = {};
  const sites = SITE_IMAGE_SLOTS.filter(slot => slot.key !== 'logo' && ALLOWED_SOURCES.has(slot.defaultSrc));
  for (const slot of sites) {
    let photo = catalogue.get(slot.defaultSrc);
    if (!photo) {
      const bytes = await loadIllustration(slot.defaultSrc);
      const format = detectSiteImage(bytes);
      if (!format) throw new Error('Une illustration publique n’est pas un JPEG, PNG ou WebP reconnu.');
      photo = {
        filename: `illustration-${sha(bytes)}.${format.extension}`,
        bytes,
        type: format.contentType,
      };
      catalogue.set(slot.defaultSrc, photo);
    }
    references[slot.key] = '/api/site-images/file/' + photo.filename;
  }
  if (catalogue.size !== ALLOWED_SOURCES.size || sites.length !== SITE_IMAGE_SLOTS.length - 1) {
    throw new Error('Les illustrations publiques de référence ont changé ; contrôler les emplacements.');
  }
  if (!apply) {
    console.log(`Simulation seule : ${catalogue.size} fichiers publics validés pour ${sites.length} emplacements ; aucune écriture.`);
    return;
  }

  for (const item of catalogue.values()) {
    const key = PREFIX + item.filename;
    await putIfAbsent(key, item.bytes, item.type, PUBLIC_IMAGE_CACHE);
    const stored = await r2GetObject(key);
    if (!stored || stored.body.byteLength !== item.bytes.byteLength || sha(stored.body) !== sha(item.bytes)) {
      throw new Error('La vérification d’un objet R2 a échoué ; aucune référence publiée.');
    }
  }

  const manifest = Buffer.from(JSON.stringify(references), 'utf8');
  if (!await putIfAbsent(CONFIG_KEY, manifest, 'application/json', 'no-store')) {
    throw new Error('Une configuration a été publiée entre-temps. Elle n’a pas été remplacée.');
  }
  const confirmed = await r2GetObject(CONFIG_KEY);
  if (!confirmed || sha(confirmed.body) !== sha(manifest)) {
    throw new Error('La carte a changé après l’écriture ou sa relecture a échoué : vérifier avant une nouvelle action.');
  }
  console.log(`R2 vérifié : ${catalogue.size} illustrations publiques copiées, ${sites.length} références publiées ; logo inchangé.`);
}

void main().catch(error => {
  // Never log signed headers, environment values or arbitrary response contents.
  const safe = error instanceof R2Error
    ? `Échec de la lecture/écriture R2${error.status ? ` (HTTP ${error.status})` : ''}.`
    : error instanceof Error && !/fetch failed|aborted|network/i.test(error.message)
      ? error.message
      : 'Échec de connexion avant publication confirmée.';
  console.error(safe);
  process.exitCode = 1;
});
