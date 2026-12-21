import { setTeacherStatus } from '@/lib/setTeacherStatus';
export const runtime = 'nodejs';
export const POST = (request: Request) => setTeacherStatus(request, false);