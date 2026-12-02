import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { resolveAdminAccessFromToken } from '@/lib/server/admin-auth';
import { alertEnvFromProcess } from '@/lib/alerts/channels';
import { ensureTelegramWebhook, telegramStatus } from '@/lib/alerts/notifier';

export const dynamic = 'force-dynamic';

async function isAdmin(request: NextRequest): Promise<boolean> {
  const authHeader = request.headers.get('authorization');
  const tokenFromHeader = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  const tokenFromCookie = (await cookies()).get('sb-access-token')?.value ?? null;
  return Boolean(await resolveAdminAccessFromToken(tokenFromHeader || tokenFromCookie));
}

/** GET: estado del bot de alertas (qué bot es el token y cómo está su webhook). Sin secretos. */
export async function GET(request: NextRequest) {
  if (!(await isAdmin(request))) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  return NextResponse.json(await telegramStatus(alertEnvFromProcess()), { headers: { 'Cache-Control': 'no-store' } });
}

/** POST: registra el webhook ahora (sin esperar al cron horario) y devuelve el estado. */
export async function POST(request: NextRequest) {
  if (!(await isAdmin(request))) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  const env = alertEnvFromProcess();
  const result = await ensureTelegramWebhook(env);
  return NextResponse.json({ result, ...(await telegramStatus(env)) }, { headers: { 'Cache-Control': 'no-store' } });
}
