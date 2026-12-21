import { NextResponse } from 'next/server';
import { ANDROID_PORTAL_RELEASE, androidPortalUpdate } from '@/lib/androidPortalRelease';

export const dynamic = 'force-dynamic';

export function GET(request: Request) {
  return NextResponse.json({
    ...ANDROID_PORTAL_RELEASE,
    ...androidPortalUpdate(request.headers.get('user-agent') ?? ''),
  }, { headers: { 'Cache-Control': 'private, no-store', Vary: 'User-Agent' } });
}
