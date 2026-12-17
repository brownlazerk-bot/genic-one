import { Router, type Response } from 'express';
import {
  createAdminSupabaseClient,
  createUserSupabaseClient,
} from '../lib/supabase.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { memoryPreferencesUpdateSchema } from '../validation/memorySchema.ts';

const router = Router();

router.use(requireAuth);

const DEFAULT_MEMORY_PREFS = {
  memory_enabled: true,
  auto_save_enabled: false,
  require_confirmation: true,
};

function isMissingTableError(error: { code?: string } | null): boolean {
  return Boolean(error && (error.code === 'PGRST205' || error.code === '42P01'));
}

router.get('/', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const accessToken = req.accessToken!;

  try {
    const userClient = createUserSupabaseClient(accessToken);
    const { data: existing, error: fetchError } = await userClient
      .from('memory_preferences')
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle();

    if (fetchError) {
      if (isMissingTableError(fetchError)) {
        res.status(503).json({
          code: 'MIGRATION_REQUIRED',
          error:
            'Database table memory_preferences has not been created yet. Apply supabase/migrations/002_create_memory_and_personalization.sql.',
        });
        return;
      }
      res.status(500).json({ error: 'Unable to load memory preferences.' });
      return;
    }

    if (existing) {
      res.json({ preferences: existing });
      return;
    }

    const initialPayload = {
      user_id: user.id,
      ...DEFAULT_MEMORY_PREFS,
    };

    const { data: inserted, error: insertErr } = await userClient
      .from('memory_preferences')
      .insert(initialPayload)
      .select('*')
      .single();

    if (!insertErr && inserted) {
      res.json({ preferences: inserted });
      return;
    }

    const adminClient = createAdminSupabaseClient();
    if (adminClient) {
      const { data: adminInserted, error: adminErr } = await adminClient
        .from('memory_preferences')
        .upsert(initialPayload, { onConflict: 'user_id' })
        .select('*')
        .single();

      if (!adminErr && adminInserted) {
        res.json({ preferences: adminInserted });
        return;
      }
    }

    res.status(500).json({ error: 'Unable to initialize memory preferences.' });
  } catch {
    res.status(500).json({ error: 'Unexpected error loading memory preferences.' });
  }
});

router.patch('/', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const accessToken = req.accessToken!;

  const parsed = memoryPreferencesUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid memory preference payload.',
    });
    return;
  }

  if (Object.keys(parsed.data).length === 0) {
    res.status(400).json({ error: 'No fields provided for update.' });
    return;
  }

  try {
    const userClient = createUserSupabaseClient(accessToken);

    const { data: existing, error: fetchErr } = await userClient
      .from('memory_preferences')
      .select('id')
      .eq('user_id', user.id)
      .maybeSingle();

    if (fetchErr) {
      if (isMissingTableError(fetchErr)) {
        res.status(503).json({
          code: 'MIGRATION_REQUIRED',
          error:
            'Database table memory_preferences has not been created yet. Apply supabase/migrations/002_create_memory_and_personalization.sql.',
        });
        return;
      }
      res.status(500).json({ error: 'Unable to verify memory preferences.' });
      return;
    }

    if (!existing) {
      const { data: created, error: createErr } = await userClient
        .from('memory_preferences')
        .insert({
          user_id: user.id,
          ...DEFAULT_MEMORY_PREFS,
          ...parsed.data,
        })
        .select('*')
        .single();

      if (createErr || !created) {
        res.status(400).json({ error: 'Unable to save memory preferences.' });
        return;
      }

      res.json({ preferences: created });
      return;
    }

    const { data: updated, error: updateErr } = await userClient
      .from('memory_preferences')
      .update(parsed.data)
      .eq('user_id', user.id)
      .select('*')
      .single();

    if (updateErr || !updated) {
      res.status(400).json({ error: 'Unable to update memory preferences.' });
      return;
    }

    res.json({ preferences: updated });
  } catch {
    res.status(500).json({ error: 'Unexpected error updating memory preferences.' });
  }
});

export default router;
