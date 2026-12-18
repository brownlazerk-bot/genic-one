import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { getServerConfig } from '../config/env.ts';
import { createAdminSupabaseClient } from '../lib/supabase.ts';
import { syncAllDueNotificationsCron } from '../services/productivityService.ts';

const router = Router();

function safeTokenEquals(expected: string, provided: string): boolean {
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  if (a.length === 0 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

router.get('/reminders', async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  const { cronSecret } = getServerConfig();

  if (!cronSecret) {
    res.status(503).json({
      error: 'CRON_SECRET is not configured on the server.',
    });
    return;
  }

  const authHeader = req.headers.authorization || '';
  const bearerToken = authHeader.startsWith('Bearer ')
    ? authHeader.slice('Bearer '.length).trim()
    : '';

  if (!safeTokenEquals(cronSecret, bearerToken)) {
    res.status(401).json({ error: 'Unauthorized cron request.' });
    return;
  }

  const adminClient = createAdminSupabaseClient();
  if (!adminClient) {
    res.status(503).json({
      error: 'Supabase admin client is not configured.',
    });
    return;
  }

  try {
    const result = await syncAllDueNotificationsCron(adminClient);
    res.json({
      ok: true,
      ...result,
      ranAt: new Date().toISOString(),
    });
  } catch {
    res.status(500).json({ error: 'Cron reminder sweep failed.' });
  }
});

export default router;
