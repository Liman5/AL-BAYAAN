import { promises as fs } from 'node:fs';
import path from 'node:path';
import { hasR2Config, r2GetObject, r2PutObject } from '@/lib/r2';
import { SITE_IMAGE_SLOTS, type SiteImageMap } from '@/lib/siteImages';

// This namespace contains public site assets only. Do not map staff-card
// objects, full IDs or private school records through this storage.
const CONFIG_KEY = 'site-images-v1/config/overrides.json';
const FILES_PREFIX = 'site-images-v1/assets/';
const DATA_DIR = path.join(process.cwd(), 'data');
const CONFIG_FILE = path.join(DATA_DIR, 'site-images.json');
const LOCAL_FILES = path.join(DATA_DIR, 'site-uploads');
const FILENAME = /^[a-z0-9][a-z0-9-]{0,159}\.(?:jpe?g|png|webp)$/i;
const slots = new Set(SITE_IMAGE_SLOTS.map(slot => slot.key));
const MAX_CONFIG_BYTES = 40 * 1024;
export const SITE_IMAGE_MAX_BYTES = 4 * 1024 * 1024;
export const PUBLIC_IMAGE_CACHE = 'public, max-age=31536000, immutable';

export class SiteImageConfigurationError extends Error {
  constructor() {
    super('Configurez le stockage Cloudflare R2 pour publier les images du site.');
  }
}

export function isSiteImageFilename(value: string): boolean {
  return FILENAME.test(value);
}

function isPublicPath(pathname: string): boolean {
  if (pathname.startsWith('/api/site-images/file/')) {
    return isSiteImageFilename(pathname.slice('/api/site-images/file/'.length));
  }
  return /^\/image\/(?:[a-z0-9_-]+\/)*[a-z0-9_.-]+\.(?:avif|gif|jpe?g|png|svg|webp)$/i.test(pathname)
    && !pathname.includes('..');
}

export function normalizeSiteImageUrl(value: string): string | null {
  const candidate = value.trim();
  if (!candidate || candidate.length > 2048 || /[\\\u0000-\u0020]/.test(candidate)) return null;
  if (candidate.startsWith('/')) return isPublicPath(candidate) ? candidate : null;
  let url: URL;
  try { url = new URL(candidate); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password) return null;
  // Never let this public feature link to a staff-card or school API.
  if (url.pathname.startsWith('/api/')) {
    if (url.hostname !== 'al-bayaan.vercel.app' || url.port || url.search || url.hash
      || !isPublicPath(url.pathname)) return null;
    return url.pathname;
  }
  return url.href;
}

function parseMap(raw: unknown, strict = false): SiteImageMap | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return strict ? null : {};
  const clean: SiteImageMap = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!slots.has(key) || typeof value !== 'string') {
      if (strict) return null;
      continue;
    }
    if (!value.trim()) continue;
    const url = normalizeSiteImageUrl(value);
    if (url) clean[key] = url;
    else if (strict) return null;
  }
  return clean;
}

export function validateSiteImageOverrides(payload: unknown): SiteImageMap | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  const raw = 'images' in payload ? payload.images : payload;
  return parseMap(raw, true);
}

function parseSavedMap(body: Uint8Array): SiteImageMap {
  if (body.byteLength > MAX_CONFIG_BYTES) throw new Error('Invalid public image configuration size');
  const map = JSON.parse(new TextDecoder().decode(body)) as unknown;
  if (!map || typeof map !== 'object' || Array.isArray(map)) throw new Error('Invalid public image configuration');
  return parseMap(map) || {};
}

export async function readSiteImageOverrides(): Promise<SiteImageMap> {
  if (hasR2Config()) {
    const object = await r2GetObject(CONFIG_KEY);
    if (object) return parseSavedMap(object.body);
  }
  // Missing R2 configuration/manifest only: preserve the legacy read path.
  // Do not pretend a failed configured R2 read is a valid empty manifest.
  try { return parseSavedMap(await fs.readFile(CONFIG_FILE)); }
  catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
    return {};
  }
}

export async function writeSiteImageOverrides(images: SiteImageMap) {
  const body = Buffer.from(JSON.stringify(images), 'utf8');
  if (hasR2Config()) {
    await r2PutObject({ key: CONFIG_KEY, body, contentType: 'application/json', cacheControl: 'no-store' });
    return;
  }
  if (process.env.NODE_ENV === 'production') throw new SiteImageConfigurationError();
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(CONFIG_FILE, body);
}

export function detectSiteImage(bytes: Uint8Array) {
  const buf = Buffer.from(bytes);
  if (buf.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) {
    return { extension: 'jpg', contentType: 'image/jpeg' };
  }
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { extension: 'png', contentType: 'image/png' };
  }
  if (buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP') {
    return { extension: 'webp', contentType: 'image/webp' };
  }
  return null;
}

export async function writeSiteImage(filename: string, bytes: Uint8Array, contentType: string) {
  if (!isSiteImageFilename(filename)) throw new Error('Invalid public image filename');
  if (hasR2Config()) {
    await r2PutObject({ key: FILES_PREFIX + filename, body: bytes, contentType, cacheControl: PUBLIC_IMAGE_CACHE });
    return 'r2' as const;
  }
  if (process.env.NODE_ENV === 'production') throw new SiteImageConfigurationError();
  await fs.mkdir(LOCAL_FILES, { recursive: true });
  await fs.writeFile(path.join(LOCAL_FILES, filename), bytes);
  return 'local' as const;
}

export async function readSiteImage(filename: string): Promise<Uint8Array | null> {
  if (!isSiteImageFilename(filename)) return null;
  if (hasR2Config()) {
    const object = await r2GetObject(FILES_PREFIX + filename);
    if (object) return object.body;
  }
  try { return await fs.readFile(path.join(LOCAL_FILES, filename)); }
  catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
    return null;
  }
}
