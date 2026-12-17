import { createHash, createHmac } from 'crypto';

// ============================================================
// AL-BAYAAN — Stockage objet Cloudflare R2 (API compatible S3)
//
// Les photos des cartes d'identité sont écrites dans un bucket R2
// dès que les variables R2_* sont présentes (R2_ACCOUNT_ID,
// R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME).
// Sinon, elles restent sur le disque local (data/staff-photos) —
// pratique en développement, mais un hébergement serverless
// (Vercel…) a un disque en lecture seule : le téléversement échoue
// alors avec « Impossible d'enregistrer la photo sur le serveur ».
//
// Aucune dépendance supplémentaire : la signature AWS SigV4 est
// calculée avec `crypto` (module natif de Node).
// ============================================================

export class R2Error extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = 'R2Error';
  }
}

function envValue(...names: string[]): string {
  for (const name of names) {
    const value = (process.env[name] || '').trim();
    if (value) return value;
  }
  return '';
}

export interface R2Config {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  host: string;
}

/** Configuration R2 lue dans l'environnement (null si incomplète). */
export function getR2Config(): R2Config | null {
  const accountId = envValue('R2_ACCOUNT_ID', 'CLOUDFLARE_R2_ACCOUNT_ID');
  const accessKeyId = envValue('R2_ACCESS_KEY_ID', 'CLOUDFLARE_R2_ACCESS_KEY_ID');
  const secretAccessKey = envValue('R2_SECRET_ACCESS_KEY', 'CLOUDFLARE_R2_SECRET_ACCESS_KEY');
  const bucket = envValue('R2_BUCKET_NAME', 'R2_BUCKET', 'CLOUDFLARE_R2_BUCKET_NAME');

  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) return null;

  return {
    accountId,
    accessKeyId,
    secretAccessKey,
    bucket,
    host: `${accountId}.r2.cloudflarestorage.com`,
  };
}

export function hasR2Config(): boolean {
  return getR2Config() !== null;
}

/** Préfixe des photos de cartes dans le bucket (défaut : « staff-cards/ »). */
export function r2StaffPhotoPrefix(): string {
  const raw = envValue('R2_PHOTO_PREFIX') || 'staff-cards';
  const trimmed = raw.replace(/^\/+|\/+$/g, '');
  return trimmed ? `${trimmed}/` : '';
}

/** Clé R2 d'une photo de carte (`<préfixe>/<fichier>`). */
export function r2StaffPhotoKey(filename: string): string {
  return `${r2StaffPhotoPrefix()}${filename}`;
}

// ------------------------------------------------------------
// Signature AWS Signature Version 4
// ------------------------------------------------------------

const EMPTY_SHA256 = createHash('sha256').update('').digest('hex');

function sha256Hex(data: string | Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

function hmac(key: string | Buffer, data: string): Buffer {
  return createHmac('sha256', key).update(data).digest();
}

/** Encodage RFC 3986 d'un segment de chemin (comme le fait AWS S3). */
function encodeSegment(segment: string): string {
  return encodeURIComponent(segment).replace(/[!'()*]/g, (char) => {
    return `%${char.charCodeAt(0).toString(16).toUpperCase()}`;
  });
}

/**
 * Chemin « path-style » : /<bucket>/<clé> (R2 accepte ce format).
 * Le « / » final est conservé : une clé comme « staff-cards/ » est
 * l'objet marqueur du dossier éponyme dans la console R2.
 */
function canonicalUri(bucket: string, key: string): string {
  const encodedKey = key.split('/').map(encodeSegment).join('/');
  const prefix = bucket ? `/${encodeSegment(bucket)}` : '';
  return `${prefix}/${encodedKey}`;
}

/** Date au format `AAAAMMJJTHHMMSSZ` (UTC). */
function formatAmzDate(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
  );
}

function deriveSigningKey(
  secret: string,
  dateStamp: string,
  region: string,
  service: string,
): Buffer {
  const dateKey = hmac(`AWS4${secret}`, dateStamp);
  const regionKey = hmac(dateKey, region);
  const serviceKey = hmac(regionKey, service);
  return hmac(serviceKey, 'aws4_request');
}


export interface SignR2Options {
  method: 'GET' | 'PUT' | 'DELETE';
  key: string;
  /** SHA-256 hexadécimal du corps (vide pour un GET). */
  payloadHash?: string;
  /** En-têtes supplémentaires à signer (ex. content-type, range). */
  headers?: Record<string, string>;
  // Surcharges réservées aux tests de conformité (vecteurs AWS).
  host?: string;
  bucket?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  region?: string;
  service?: string;
  date?: Date;
}

export interface SignedR2Request {
  url: string;
  headers: Record<string, string>;
}

/**
 * Construit l'URL et les en-têtes signés (AWS4-HMAC-SHA256) d'une requête R2.
 * Cloudflare R2 utilise la région `auto` et le service `s3`.
 */
export function signR2Request(options: SignR2Options): SignedR2Request {
  const config = getR2Config();
  const host = options.host ?? config?.host ?? '';
  const bucket = options.bucket ?? config?.bucket ?? '';
  const accessKeyId = options.accessKeyId ?? config?.accessKeyId ?? '';
  const secretAccessKey = options.secretAccessKey ?? config?.secretAccessKey ?? '';

  if (!host || !accessKeyId || !secretAccessKey) {
    throw new R2Error('Stockage Cloudflare R2 non configuré (variables R2_* manquantes).');
  }

  const region = options.region ?? 'auto';
  const service = options.service ?? 's3';
  const payloadHash = options.payloadHash ?? EMPTY_SHA256;
  const date = options.date ?? new Date();
  const amzDate = formatAmzDate(date);
  const dateStamp = amzDate.slice(0, 8);
  const uri = canonicalUri(bucket, options.key);

  // En-têtes signés : toujours host, x-amz-content-sha256 et x-amz-date,
  // plus ceux demandés par l'appelant (content-type, cache-control…).
  const signedValues: Record<string, string> = {};
  for (const [name, value] of Object.entries(options.headers ?? {})) {
    signedValues[name.toLowerCase()] = value.trim().replace(/\s+/g, ' ');
  }
  signedValues.host = host;
  signedValues['x-amz-content-sha256'] = payloadHash;
  signedValues['x-amz-date'] = amzDate;

  const signedHeaderNames = Object.keys(signedValues).sort();
  const canonicalHeaders = signedHeaderNames
    .map((name) => `${name}:${signedValues[name]}\n`)
    .join('');
  const signedHeaders = signedHeaderNames.join(';');

  const canonicalRequest = [
    options.method.toUpperCase(),
    uri,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const scope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256Hex(canonicalRequest)].join('\n');
  const signingKey = deriveSigningKey(secretAccessKey, dateStamp, region, service);
  const signature = createHmac('sha256', signingKey).update(stringToSign).digest('hex');

  const headers: Record<string, string> = {};
  for (const [name, value] of Object.entries(options.headers ?? {})) {
    headers[name] = value;
  }
  headers['x-amz-content-sha256'] = payloadHash;
  headers['x-amz-date'] = amzDate;
  headers.Authorization =
    `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  // `host` n'est pas posé à la main : fetch le déduit de l'URL (même valeur).
  return { url: `https://${host}${uri}`, headers };
}


// ------------------------------------------------------------
// Opérations sur les objets
// ------------------------------------------------------------

function errorDetail(response: Response, body: string): string {
  const trimmed = body.trim();
  if (trimmed) return `HTTP ${response.status} — ${trimmed.slice(0, 240)}`;
  return `HTTP ${response.status}`;
}

/** Envoie un objet dans le bucket R2. Lève une R2Error en cas d'échec. */
export async function r2PutObject(options: {
  key: string;
  body: Uint8Array;
  contentType: string;
  cacheControl?: string;
}): Promise<void> {
  const payloadHash = sha256Hex(options.body);
  const extraHeaders: Record<string, string> = { 'content-type': options.contentType };
  if (options.cacheControl) extraHeaders['cache-control'] = options.cacheControl;

  const signed = signR2Request({
    method: 'PUT',
    key: options.key,
    payloadHash,
    headers: extraHeaders,
  });

  let response: Response;
  try {
    response = await fetch(signed.url, {
      method: 'PUT',
      headers: signed.headers,
      body: Buffer.from(options.body) as unknown as BodyInit,
    });
  } catch (err: any) {
    throw new R2Error(`Connexion au stockage R2 impossible : ${err?.message || err}`);
  }

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new R2Error(`R2 a refusé l’envoi (${errorDetail(response, detail)}).`, response.status);
  }
}

/** Lit un objet du bucket R2 (null si absent). Lève une R2Error si R2 échoue. */
export async function r2GetObject(
  key: string,
): Promise<{ body: Uint8Array; contentType: string } | null> {
  const signed = signR2Request({ method: 'GET', key });

  let response: Response;
  try {
    response = await fetch(signed.url, {
      method: 'GET',
      headers: signed.headers,
      cache: 'no-store',
    });
  } catch (err: any) {
    throw new R2Error(`Connexion au stockage R2 impossible : ${err?.message || err}`);
  }

  if (response.status === 404) return null;

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new R2Error(`R2 a refusé la lecture (${errorDetail(response, detail)}).`, response.status);
  }

  const body = new Uint8Array(await response.arrayBuffer());
  return {
    body,
    contentType: response.headers.get('content-type') || 'application/octet-stream',
  };
}

