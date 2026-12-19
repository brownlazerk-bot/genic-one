import { Router, type Response } from 'express';
import { z } from 'zod';
import {
  createAdminSupabaseClient,
  createUserSupabaseClient,
  isSupabaseAdminConfigured,
} from '../lib/supabase.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import {
  deleteUserAccountLifecycle,
  exportUserAccountData,
  getAccountPrivacySummary,
} from '../services/accountPrivacyService.ts';

const router = Router();
router.use(requireAuth);

// Simple per-user rate limiter to protect export/deletion endpoints
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const entry = rateBuckets.get(key);
  if (!entry || now >= entry.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    if (rateBuckets.size > 2000) {
      for (const [k, v] of rateBuckets.entries()) {
        if (now >= v.resetAt) rateBuckets.delete(k);
      }
    }
    return true;
  }
  if (entry.count >= maxRequests) return false;
  entry.count += 1;
  return true;
}

const deleteAccountSchema = z.object({
  confirmation: z.string().trim().min(1).max(32),
  email: z.string().trim().max(254).default(''),
});

router.get('/summary', async (req: AuthenticatedRequest, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  const user = req.authUser!;
  const userClient = createUserSupabaseClient(req.accessToken!);

  try {
    const summary = await getAccountPrivacySummary(userClient, user.id, {
      accountDeletionAvailable: isSupabaseAdminConfigured(),
    });
    res.json({ summary });
  } catch {
    res.status(500).json({ error: 'Unable to load account privacy summary.' });
  }
});

router.post('/export', async (req: AuthenticatedRequest, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  const user = req.authUser!;

  if (!checkRateLimit(`export:${user.id}`, 5, 10 * 60_000)) {
    res.status(429).json({
      error: 'Too many data export requests. Please wait a few minutes before exporting again.',
    });
    return;
  }

  const userClient = createUserSupabaseClient(req.accessToken!);
  try {
    const payload = await exportUserAccountData(userClient, {
      id: user.id,
      email: user.email,
    });
    const dateStamp = new Date().toISOString().slice(0, 10);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="genic-data-export-${dateStamp}.json"`
    );
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.status(200).send(JSON.stringify(payload, null, 2));
  } catch {
    res.status(500).json({ error: 'Unable to generate your personal data export right now.' });
  }
});

router.post('/delete', async (req: AuthenticatedRequest, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  const user = req.authUser!;

  if (!checkRateLimit(`delete:${user.id}`, 5, 10 * 60_000)) {
    res.status(429).json({
      error: 'Too many deletion attempts. Please wait a few minutes and try again.',
    });
    return;
  }

  const parsed = deleteAccountSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid account deletion confirmation payload.' });
    return;
  }

  const adminClient = createAdminSupabaseClient();
  try {
    const result = await deleteUserAccountLifecycle({
      userId: user.id,
      email: user.email,
      accessToken: req.accessToken,
      confirmationText: parsed.data.confirmation,
      confirmationEmail: parsed.data.email,
      adminClient,
    });
    res.json(result);
  } catch (err) {
    const typed = err as Error & { status?: number };
    const status = typeof typed.status === 'number' ? typed.status : 500;
    res.status(status).json({
      error:
        status < 500
          ? typed.message
          : 'Unable to complete account deletion right now. Please try again or contact support.',
    });
  }
});

export default router;
