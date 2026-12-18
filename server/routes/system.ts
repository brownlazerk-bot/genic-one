import { Router, type Request, type Response } from 'express';
import { getServerConfig } from '../config/env.ts';
import {
  createAdminSupabaseClient,
  createPublicSupabaseClient,
  isSupabaseAdminConfigured,
  isSupabaseConfigured,
} from '../lib/supabase.ts';

const router = Router();

router.get('/health', async (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  const supabaseConfigured = isSupabaseConfigured();
  const adminConfigured = isSupabaseAdminConfigured();
  const { geminiApiKey } = getServerConfig();
  const geminiConfigured = Boolean(
    geminiApiKey && geminiApiKey !== 'MY_GEMINI_API_KEY'
  );

  let authReachable = false;
  let userProfilesReady = false;
  let memoryTablesReady = false;
  let personalizationColumnReady = false;
  let assistantTablesReady = false;
  let productivityTablesReady = false;
  let healthMessage: string | null = null;

  if (supabaseConfigured) {
    try {
      const publicClient = createPublicSupabaseClient();
      const { error: authErr } = await publicClient.auth.getSession();
      authReachable = !authErr;
    } catch {
      authReachable = false;
    }
  }

  const adminClient = createAdminSupabaseClient();
  if (adminClient) {
    try {
      const { error: dbErr, status: dbStatus } = await adminClient
        .from('user_profiles')
        .select('id')
        .limit(1);

      if (!dbErr && dbStatus >= 200 && dbStatus < 300) {
        userProfilesReady = true;
      } else {
        userProfilesReady = false;
        healthMessage =
          dbErr?.code === 'PGRST205' || dbErr?.code === '42P01' || dbStatus === 404
            ? 'Table public.user_profiles not found. Apply supabase/migrations/001_create_user_profiles.sql.'
            : dbErr?.message || `Database check returned status ${dbStatus}`;
      }

      const [
        memRes,
        prefRes,
        persColRes,
        convRes,
        msgRes,
        tasksRes,
        eventsRes,
        remindersRes,
        notifsRes,
      ] = await Promise.all([
        adminClient.from('user_memories').select('id').limit(1),
        adminClient.from('memory_preferences').select('id').limit(1),
        adminClient
          .from('user_profiles')
          .select('id, personalization_preferences')
          .limit(1),
        adminClient.from('ai_conversations').select('id').limit(1),
        adminClient.from('ai_messages').select('id').limit(1),
        adminClient.from('user_tasks').select('id').limit(1),
        adminClient.from('calendar_events').select('id').limit(1),
        adminClient.from('user_reminders').select('id').limit(1),
        adminClient.from('user_notifications').select('id').limit(1),
      ]);

      if (
        !persColRes.error &&
        persColRes.status >= 200 &&
        persColRes.status < 300
      ) {
        personalizationColumnReady = true;
      }

      if (
        !memRes.error &&
        !prefRes.error &&
        memRes.status >= 200 &&
        memRes.status < 300 &&
        prefRes.status >= 200 &&
        prefRes.status < 300
      ) {
        memoryTablesReady = true;
      } else if (!healthMessage) {
        healthMessage =
          'Phase 2 memory tables not found yet. Apply supabase/migrations/002_create_memory_and_personalization.sql.';
      }

      if (
        !convRes.error &&
        !msgRes.error &&
        convRes.status >= 200 &&
        convRes.status < 300 &&
        msgRes.status >= 200 &&
        msgRes.status < 300
      ) {
        assistantTablesReady = true;
      } else if (!healthMessage) {
        healthMessage =
          'Phase 3 conversation tables not found yet. Apply supabase/migrations/003_create_ai_conversations.sql.';
      }

      if (
        !tasksRes.error &&
        !eventsRes.error &&
        !remindersRes.error &&
        !notifsRes.error &&
        tasksRes.status >= 200 &&
        tasksRes.status < 300 &&
        eventsRes.status >= 200 &&
        eventsRes.status < 300 &&
        remindersRes.status >= 200 &&
        remindersRes.status < 300 &&
        notifsRes.status >= 200 &&
        notifsRes.status < 300
      ) {
        productivityTablesReady = true;
      } else if (!healthMessage) {
        healthMessage =
          'Phase 4 productivity tables not found yet. Apply supabase/migrations/004_create_productivity_modules.sql.';
      }
    } catch {
      userProfilesReady = false;
      memoryTablesReady = false;
      personalizationColumnReady = false;
      assistantTablesReady = false;
      productivityTablesReady = false;
    }
  }

  res.json({
    ok: true,
    supabaseConfigured,
    adminConfigured,
    geminiConfigured,
    authReachable,
    userProfilesReady,
    memoryTablesReady,
    personalizationColumnReady,
    assistantTablesReady,
    productivityTablesReady,
    healthMessage,
  });
});

router.get('/public-config', (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  const { supabaseUrl, supabaseAnonKey } = getServerConfig();
  res.json({
    supabaseUrl,
    supabaseAnonKey,
    configured: Boolean(supabaseUrl && supabaseAnonKey),
  });
});

export default router;
