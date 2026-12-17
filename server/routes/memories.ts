import { Router, type Response } from 'express';
import { createUserSupabaseClient } from '../lib/supabase.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { retrieveRelevantMemoriesForUser } from '../services/memoryRetrieval.ts';
import {
  createMemorySchema,
  memoryIdParamSchema,
  relevantMemoriesQuerySchema,
  updateMemorySchema,
} from '../validation/memorySchema.ts';

const router = Router();

router.use(requireAuth);

function isMissingTableError(error: { code?: string } | null): boolean {
  return Boolean(error && (error.code === 'PGRST205' || error.code === '42P01'));
}

router.get('/', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const accessToken = req.accessToken!;

  const search =
    typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 120) : '';
  const category =
    typeof req.query.category === 'string' ? req.query.category.trim().slice(0, 80) : '';
  const activeFilter =
    typeof req.query.active === 'string' ? req.query.active.trim() : 'all';
  const importanceFilter =
    typeof req.query.importance === 'string' ? req.query.importance.trim() : 'all';

  try {
    const userClient = createUserSupabaseClient(accessToken);
    const { data: allRows, error } = await userClient
      .from('user_memories')
      .select('*')
      .eq('user_id', user.id)
      .order('updated_at', { ascending: false });

    if (error) {
      if (isMissingTableError(error)) {
        res.status(503).json({
          code: 'MIGRATION_REQUIRED',
          error:
            'Database table user_memories has not been created yet. Apply supabase/migrations/002_create_memory_and_personalization.sql.',
        });
        return;
      }
      res.status(500).json({ error: 'Unable to load memories.' });
      return;
    }

    const rows = allRows || [];
    const categories = Array.from(
      new Set(rows.map((item) => item.category).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b));

    const stats = {
      total: rows.length,
      active: rows.filter((item) => item.is_active).length,
      inactive: rows.filter((item) => !item.is_active).length,
    };

    const searchLower = search.toLowerCase();
    const filtered = rows.filter((item) => {
      if (activeFilter === 'true' && !item.is_active) return false;
      if (activeFilter === 'false' && item.is_active) return false;
      if (
        importanceFilter !== 'all' &&
        ['low', 'medium', 'high'].includes(importanceFilter) &&
        item.importance !== importanceFilter
      ) {
        return false;
      }
      if (category && category !== 'all' && item.category !== category) {
        return false;
      }
      if (searchLower) {
        const matches =
          item.title.toLowerCase().includes(searchLower) ||
          item.content.toLowerCase().includes(searchLower) ||
          item.category.toLowerCase().includes(searchLower);
        if (!matches) return false;
      }
      return true;
    });

    res.json({
      memories: filtered,
      categories,
      stats,
    });
  } catch {
    res.status(500).json({ error: 'Unexpected error loading memories.' });
  }
});

router.post('/', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const accessToken = req.accessToken!;

  const parsed = createMemorySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid memory payload.',
    });
    return;
  }

  try {
    const userClient = createUserSupabaseClient(accessToken);

    const { data: prefs, error: prefsErr } = await userClient
      .from('memory_preferences')
      .select('memory_enabled, require_confirmation')
      .eq('user_id', user.id)
      .maybeSingle();

    if (prefsErr && isMissingTableError(prefsErr)) {
      res.status(503).json({
        code: 'MIGRATION_REQUIRED',
        error:
          'Database memory tables are not created yet. Apply supabase/migrations/002_create_memory_and_personalization.sql.',
      });
      return;
    }

    if (prefs && prefs.memory_enabled === false) {
      res.status(409).json({
        code: 'MEMORY_DISABLED',
        error:
          'Personal Memory is currently disabled in your privacy consent settings. Re-enable memory to save new items.',
      });
      return;
    }

    const requireConfirmation = prefs ? prefs.require_confirmation !== false : true;
    if (
      parsed.data.source === 'assistant_confirmed' &&
      requireConfirmation &&
      parsed.data.confirmed !== true
    ) {
      res.status(409).json({
        code: 'CONFIRMATION_REQUIRED',
        error:
          'User confirmation is required before saving assistant-suggested memories.',
      });
      return;
    }

    const { data: created, error: insertError } = await userClient
      .from('user_memories')
      .insert({
        user_id: user.id,
        title: parsed.data.title,
        content: parsed.data.content,
        category: parsed.data.category,
        source: parsed.data.source,
        importance: parsed.data.importance,
        is_active: parsed.data.is_active,
      })
      .select('*')
      .single();

    if (insertError) {
      if (isMissingTableError(insertError)) {
        res.status(503).json({
          code: 'MIGRATION_REQUIRED',
          error:
            'Database table user_memories has not been created yet. Apply supabase/migrations/002_create_memory_and_personalization.sql.',
        });
        return;
      }
      res.status(400).json({ error: 'Unable to save memory.' });
      return;
    }

    res.status(201).json({ memory: created });
  } catch {
    res.status(500).json({ error: 'Unexpected error creating memory.' });
  }
});

router.patch('/:id', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const accessToken = req.accessToken!;

  const idParsed = memoryIdParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid memory identifier.' });
    return;
  }

  const parsed = updateMemorySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid memory update payload.',
    });
    return;
  }

  if (Object.keys(parsed.data).length === 0) {
    res.status(400).json({ error: 'No fields provided for update.' });
    return;
  }

  try {
    const userClient = createUserSupabaseClient(accessToken);
    const { data: updated, error } = await userClient
      .from('user_memories')
      .update(parsed.data)
      .eq('id', idParsed.data)
      .eq('user_id', user.id)
      .select('*')
      .maybeSingle();

    if (error) {
      if (isMissingTableError(error)) {
        res.status(503).json({
          code: 'MIGRATION_REQUIRED',
          error:
            'Database table user_memories has not been created yet. Apply supabase/migrations/002_create_memory_and_personalization.sql.',
        });
        return;
      }
      res.status(400).json({ error: 'Unable to update memory.' });
      return;
    }

    if (!updated) {
      res.status(404).json({ error: 'Memory not found.' });
      return;
    }

    res.json({ memory: updated });
  } catch {
    res.status(500).json({ error: 'Unexpected error updating memory.' });
  }
});

router.delete('/:id', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const accessToken = req.accessToken!;

  const idParsed = memoryIdParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid memory identifier.' });
    return;
  }

  try {
    const userClient = createUserSupabaseClient(accessToken);
    const { data: deleted, error } = await userClient
      .from('user_memories')
      .delete()
      .eq('id', idParsed.data)
      .eq('user_id', user.id)
      .select('id')
      .maybeSingle();

    if (error) {
      if (isMissingTableError(error)) {
        res.status(503).json({
          code: 'MIGRATION_REQUIRED',
          error:
            'Database table user_memories has not been created yet. Apply supabase/migrations/002_create_memory_and_personalization.sql.',
        });
        return;
      }
      res.status(400).json({ error: 'Unable to delete memory.' });
      return;
    }

    if (!deleted) {
      res.status(404).json({ error: 'Memory not found.' });
      return;
    }

    res.json({ deletedId: deleted.id });
  } catch {
    res.status(500).json({ error: 'Unexpected error deleting memory.' });
  }
});

router.post('/relevant', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const accessToken = req.accessToken!;

  const parsed = relevantMemoriesQuerySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid retrieval query.',
    });
    return;
  }

  try {
    const userClient = createUserSupabaseClient(accessToken);
    const result = await retrieveRelevantMemoriesForUser(userClient, user.id, {
      query: parsed.data.query,
      limit: parsed.data.limit,
      categories: parsed.data.categories,
    });
    res.json(result);
  } catch (err) {
    const typed = err as { code?: string };
    if (isMissingTableError(typed)) {
      res.status(503).json({
        code: 'MIGRATION_REQUIRED',
        error:
          'Database memory tables are not created yet. Apply supabase/migrations/002_create_memory_and_personalization.sql.',
      });
      return;
    }
    res.status(500).json({ error: 'Unable to retrieve relevant memories.' });
  }
});

export default router;
