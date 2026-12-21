import assert from 'node:assert/strict';
import test from 'node:test';
import {
  detectSiteImage, normalizeSiteImageUrl, readSiteImage, readSiteImageOverrides,
  validateSiteImageOverrides, writeSiteImage, writeSiteImageOverrides,
} from '../lib/siteImageStorage';

const JPEG = Uint8Array.of(0xff, 0xd8, 0xff, 0xe0, 1);
const FILE = 'hero-7c28525b-412d-47a5-8b00-535af36cf130.jpg';
const URL = '/api/site-images/file/' + FILE;

test('public map contains URL references only, never private site routes or embedded images', () => {
  for (const bad of [
    'data:image/jpeg;base64,AAAA', 'javascript:alert(1)', '//other.example/photo.jpg',
    '/api/staff-cards/photo/person.jpg', 'https://al-bayaan.vercel.app/api/staff-cards/photo/person.jpg',
    'https://u:p@example.com/photo.jpg', '/api/site-images/file/../private.jpg', '/image/../photo.jpg',
  ]) assert.equal(validateSiteImageOverrides({ images: { logo: bad } }), null, bad);
  assert.equal(validateSiteImageOverrides({ images: [] }), null);
  assert.equal(validateSiteImageOverrides({ images: { private: URL } }), null);
  assert.deepEqual(validateSiteImageOverrides({ images: { logo: '  ', hero: URL } }), { hero: URL });
  assert.equal(normalizeSiteImageUrl('https://al-bayaan.vercel.app' + URL), URL);
  assert.equal(normalizeSiteImageUrl('https://images.unsplash.com/photo-123?w=1600'), 'https://images.unsplash.com/photo-123?w=1600');
  assert.equal(normalizeSiteImageUrl('/image/galerie/photo.jpg'), '/image/galerie/photo.jpg');
  assert.deepEqual(detectSiteImage(JPEG), { extension: 'jpg', contentType: 'image/jpeg' });
  assert.equal(detectSiteImage(Buffer.from('<svg />')), null);
});

test('R2 stores image bytes and JSON references in distinct public-site keys', async t => {
  const env = {
    R2_ACCOUNT_ID: 'fixture', R2_ACCESS_KEY_ID: 'test-id',
    R2_SECRET_ACCESS_KEY: 'test-secret', R2_BUCKET_NAME: 'fixture-bucket',
  };
  const previous = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]));
  Object.assign(process.env, env);
  try {
    const objects = new Map<string, Buffer>();
    t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
      assert.equal(new globalThis.URL(url).hostname, 'fixture.r2.cloudflarestorage.com');
      const key = new globalThis.URL(url).pathname;
      assert.ok(key.startsWith('/fixture-bucket/site-images-v1/'));
      if (options.method === 'PUT') {
        const value = Buffer.from(options.body as Uint8Array);
        objects.set(key, value);
        return new Response(null, { status: 200 });
      }
      const value = objects.get(key);
      return value ? new Response(new Uint8Array(value), { status: 200 }) : new Response(null, { status: 404 });
    });
    assert.equal(await writeSiteImage(FILE, JPEG, 'image/jpeg'), 'r2');
    await writeSiteImageOverrides({ hero: URL });
    assert.deepEqual(await readSiteImage(FILE), JPEG);
    assert.deepEqual(await readSiteImageOverrides(), { hero: URL });
    assert.deepEqual([...objects.keys()], [
      '/fixture-bucket/site-images-v1/assets/' + FILE,
      '/fixture-bucket/site-images-v1/config/overrides.json',
    ]);
    assert.equal(objects.get('/fixture-bucket/site-images-v1/config/overrides.json')?.toString(),
      JSON.stringify({ hero: URL }));
    assert.equal(await readSiteImage('../staff-cards/private.jpg'), null);
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('authenticated upload and publication use R2; a cookie, non-admin and invalid images cannot write', async t => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://school.example';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'fixture-service-key';
  process.env.R2_ACCOUNT_ID = 'fixture';
  process.env.R2_ACCESS_KEY_ID = 'fixture-id';
  process.env.R2_SECRET_ACCESS_KEY = 'fixture-secret';
  process.env.R2_BUCKET_NAME = 'fixture-bucket';

  const { NextRequest } = await import('next/server');
  const upload = await import('../app/api/site-images/upload/route');
  const config = await import('../app/api/site-images/route');
  const file = await import('../app/api/site-images/file/[filename]/route');
  const values = new Map<string, Uint8Array>();

  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, options?: RequestInit) => {
    const requested = new globalThis.URL(String(input));
    if (requested.hostname === 'school.example') {
      if (requested.pathname === '/auth/v1/user') {
        const bearer = new Headers(options?.headers).get('authorization');
        return Response.json({ id: bearer === 'Bearer admin-session' ? 'admin' : 'teacher', aud: 'authenticated' });
      }
      assert.equal(requested.pathname, '/rest/v1/admins');
      assert.equal(requested.searchParams.get('users.status'), 'eq.active');
      return Response.json(requested.searchParams.get('user_id') === 'eq.admin' ? [{ school_id: 'school' }] : []);
    }
    assert.equal(requested.hostname, 'fixture.r2.cloudflarestorage.com');
    if (options?.method === 'PUT') {
      values.set(requested.pathname, new Uint8Array(options.body as Uint8Array));
      return new Response(null, { status: 200 });
    }
    const bytes = values.get(requested.pathname);
    return bytes ? new Response(new Uint8Array(bytes)) : new Response(null, { status: 404 });
  });

  function uploadRequest(bearer?: string, bytes: Uint8Array = JPEG) {
    const body = new FormData();
    body.set('file', new File([new Uint8Array(bytes)], 'test.jpg', { type: 'image/jpeg' }));
    body.set('slot', 'hero');
    return new NextRequest('https://site.example/api/site-images/upload', {
      method: 'POST', body, headers: {
        Cookie: 'userRole=school_admin; userId=admin',
        ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
      },
    });
  }
  const configure = (bearer: string, hero: string) => new NextRequest('https://site.example/api/site-images', {
    method: 'POST', headers: { Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ images: { hero } }),
  });

  assert.equal((await upload.POST(uploadRequest())).status, 401);
  assert.equal((await upload.POST(uploadRequest('teacher-session'))).status, 403);
  assert.equal((await upload.POST(uploadRequest('admin-session', Buffer.from('<svg/>')))).status, 400);
  assert.equal((await config.POST(configure('admin-session', 'data:image/jpeg;base64,AAAA'))).status, 400);
  assert.equal(values.size, 0);
  const response = await upload.POST(uploadRequest('admin-session'));
  assert.equal(response.status, 200);
  const uploaded = await response.json();
  assert.equal(uploaded.storage, 'r2');
  assert.match(uploaded.path, /^\/api\/site-images\/file\/hero-[a-f0-9-]+\.jpg$/);
  assert.equal((await config.POST(configure('admin-session', uploaded.path))).status, 200);
  assert.deepEqual((await (await config.GET()).json()).images, { hero: uploaded.path });

  const publicImage = await file.GET(new NextRequest(`https://site.example${uploaded.path}`), {
    params: Promise.resolve({ filename: uploaded.path.split('/').at(-1) }),
  });
  assert.equal(publicImage.headers.get('content-type'), 'image/jpeg');
  assert.equal(publicImage.headers.get('x-content-type-options'), 'nosniff');
  assert.match(publicImage.headers.get('cache-control') || '', /immutable/);
  assert.deepEqual(new Uint8Array(await publicImage.arrayBuffer()), JPEG);
  assert.equal(values.size, 2);
});
