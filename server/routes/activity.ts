import { Router, type Response } from 'express';
import { createUserSupabaseClient } from '../lib/supabase.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import {
  ensureActivityPreferences,
  getUserActivitySummary,
  isMissingActivityTableError,
  listUserActivityLogs,
  purgeUserActivityLogs,
} from '../services/activityService.ts';
import {
  listActivityQuerySchema,
  purgeActivitySchema,
  updateActivityPreferencesSchema,
  uuidParamSchema,
} from '../validation/goalsActivitySchema.ts';

const router = Router();
router.use(requireAuth);

function handleActivityError(res: Response, err: unknown, fallback: string): void {
  if (err && typeof err === 'object' && isMissingActivityTableError(err as { code?: string })) {
    res.status(503).json({
      code: 'MIGRATION_REQUIRED',
      error:
        'Unified Activity Log tables are not created yet. Apply supabase/migrations/008_create_goals_and_activity.sql.',
    });
    return;
  }
  console.error('[activityRoute]', fallback, err);
  res.status(500).json({ error: fallback });
}

function parseDateBound(raw: string | undefined, endOfDay: boolean): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return `${trimmed}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`;
  }
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return undefined;
  return d.toISOString();
}

router.get('/preferences', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userClient = createUserSupabaseClient(req.accessToken!);
    const preferences = await ensureActivityPreferences(userClient, req.authUser!.id);
    res.json({ preferences });
  } catch (err) {
    handleActivityError(res, err, 'Unable to load activity preferences.');
  }
});

router.patch('/preferences', async (req: AuthenticatedRequest, res: Response) => {
  const parsed = updateActivityPreferencesSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid activity preferences.' });
    return;
  }
  try {
    const userClient = createUserSupabaseClient(req.accessToken!);
    const userId = req.authUser!.id;
    await ensureActivityPreferences(userClient, userId);

    const { data, error } = await userClient
      .from('activity_preferences')
      .update(parsed.data)
      .eq('user_id', userId)
      .select('*')
      .single();
    if (error) throw error;

    res.json({ preferences: data });
  } catch (err) {
    handleActivityError(res, err, 'Unable to update activity preferences.');
  }
});

router.get('/summary', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userClient = createUserSupabaseClient(req.accessToken!);
    const daysRaw = Number(req.query.days);
    const days = Number.isFinite(daysRaw) ? Math.min(365, Math.max(1, Math.round(daysRaw))) : 30;
    const summary = await getUserActivitySummary({
      userClient,
      userId: req.authUser!.id,
      days,
    });
    res.json({ summary });
  } catch (err) {
    handleActivityError(res, err, 'Unable to load activity summary.');
  }
});

router.get('/', async (req: AuthenticatedRequest, res: Response) => {
  const parsed = listActivityQuerySchema.safeParse(req.query ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid activity filter query.' });
    return;
  }
  try {
    const userClient = createUserSupabaseClient(req.accessToken!);
    const userId = req.authUser!.id;
    const [logs, summary, preferences] = await Promise.all([
      listUserActivityLogs({
        userClient,
        userId,
        module: parsed.data.module,
        eventType: parsed.data.event_type,
        fromIso: parseDateBound(parsed.data.from, false),
        toIso: parseDateBound(parsed.data.to, true),
        page: parsed.data.page,
        limit: parsed.data.limit,
      }),
      getUserActivitySummary({ userClient, userId, days: 30 }),
      ensureActivityPreferences(userClient, userId),
    ]);

    res.json({
      ...logs,
      summary,
      preferences,
    });
  } catch (err) {
    handleActivityError(res, err, 'Unable to load activity history.');
  }
});

router.post('/purge', async (req: AuthenticatedRequest, res: Response) => {
  const parsed = purgeActivitySchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid purge request.' });
    return;
  }
  try {
    const userClient = createUserSupabaseClient(req.accessToken!);
    const result = await purgeUserActivityLogs({
      userClient,
      userId: req.authUser!.id,
      mode: parsed.data.mode,
      days: parsed.data.days,
    });
    res.json(result);
  } catch (err) {
    handleActivityError(res, err, 'Unable to delete activity records.');
  }
});

router.delete('/:id', async (req: AuthenticatedRequest, res: Response) => {
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid activity record ID.' });
    return;
  }
  try {
    const userClient = createUserSupabaseClient(req.accessToken!);
    const { data, error } = await userClient
      .from('user_activity_logs')
      .delete()
      .eq('id', idParsed.data)
      .eq('user_id', req.authUser!.id)
      .select('id')
      .maybeSingle();
    if (error) throw error;
    if (!data) {
      res.status(404).json({ error: 'Activity record not found.' });
      return;
    }
    res.json({ deletedId: data.id });
  } catch (err) {
    handleActivityError(res, err, 'Unable to delete activity record.');
  }
});

export default router;
