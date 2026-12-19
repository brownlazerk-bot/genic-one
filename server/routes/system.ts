import { Router, type Request, type Response } from 'express';
import { getServerConfig } from '../config/env.ts';
import {
  createAdminSupabaseClient,
  createPublicSupabaseClient,
  isSupabaseAdminConfigured,
  isSupabaseConfigured,
} from '../lib/supabase.ts';
import { isWebPushConfigured } from '../services/pushService.ts';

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
  let financeTablesReady = false;
  let musicTablesReady = false;
  let browserTablesReady = false;
  let goalsTablesReady = false;
  let activityTablesReady = false;
  let pushTablesReady = false;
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
        finTxRes,
        finBudRes,
        finGoalsRes,
        musicPrefsRes,
        musicPlayRes,
        musicQueueRes,
        musicRecentRes,
        browserPrefsRes,
        browserConnsRes,
        browserActionsRes,
        goalsRes,
        milestonesRes,
        goalLinksRes,
        activityPrefsRes,
        activityLogsRes,
        pushSubsRes,
        pushPrefsRes,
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
        adminClient.from('finance_transactions').select('id').limit(1),
        adminClient.from('finance_budgets').select('id').limit(1),
        adminClient.from('savings_goals').select('id').limit(1),
        adminClient.from('music_preferences').select('user_id').limit(1),
        adminClient.from('music_playlists').select('id').limit(1),
        adminClient.from('music_queue_items').select('id').limit(1),
        adminClient.from('music_recent_items').select('id').limit(1),
        adminClient.from('browser_preferences').select('user_id').limit(1),
        adminClient.from('browser_connections').select('id').limit(1),
        adminClient.from('browser_actions').select('id').limit(1),
        adminClient.from('user_goals').select('id').limit(1),
        adminClient.from('goal_milestones').select('id').limit(1),
        adminClient.from('goal_links').select('id').limit(1),
        adminClient.from('activity_preferences').select('user_id').limit(1),
        adminClient.from('user_activity_logs').select('id').limit(1),
        adminClient.from('push_subscriptions').select('id').limit(1),
        adminClient.from('push_preferences').select('user_id').limit(1),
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

      if (
        !finTxRes.error &&
        !finBudRes.error &&
        !finGoalsRes.error &&
        finTxRes.status >= 200 &&
        finTxRes.status < 300 &&
        finBudRes.status >= 200 &&
        finBudRes.status < 300 &&
        finGoalsRes.status >= 200 &&
        finGoalsRes.status < 300
      ) {
        financeTablesReady = true;
      } else if (!healthMessage) {
        healthMessage =
          'Phase 5 finance tables not found yet. Apply supabase/migrations/005_create_finance_modules.sql.';
      }
      if (
        !musicPrefsRes.error &&
        !musicPlayRes.error &&
        !musicQueueRes.error &&
        !musicRecentRes.error &&
        musicPrefsRes.status >= 200 &&
        musicPrefsRes.status < 300 &&
        musicPlayRes.status >= 200 &&
        musicPlayRes.status < 300 &&
        musicQueueRes.status >= 200 &&
        musicQueueRes.status < 300 &&
        musicRecentRes.status >= 200 &&
        musicRecentRes.status < 300
      ) {
        musicTablesReady = true;
      } else if (!healthMessage) {
        healthMessage =
          'Phase 6 YouTube music tables not found yet. Apply supabase/migrations/006_create_music_and_devices.sql.';
      }
      if (
        !browserPrefsRes.error &&
        !browserConnsRes.error &&
        !browserActionsRes.error &&
        browserPrefsRes.status >= 200 &&
        browserPrefsRes.status < 300 &&
        browserConnsRes.status >= 200 &&
        browserConnsRes.status < 300 &&
        browserActionsRes.status >= 200 &&
        browserActionsRes.status < 300
      ) {
        browserTablesReady = true;
      } else if (!healthMessage) {
        healthMessage =
          'Phase 7 browser automation tables not found yet. Apply supabase/migrations/007_create_browser_automation.sql.';
      }
      if (
        !goalsRes.error &&
        !milestonesRes.error &&
        !goalLinksRes.error &&
        goalsRes.status >= 200 &&
        goalsRes.status < 300 &&
        milestonesRes.status >= 200 &&
        milestonesRes.status < 300 &&
        goalLinksRes.status >= 200 &&
        goalLinksRes.status < 300
      ) {
        goalsTablesReady = true;
      } else if (!healthMessage) {
        healthMessage =
          'Phase 8 personal goals tables not found yet. Apply supabase/migrations/008_create_goals_and_activity.sql.';
      }
      if (
        !activityPrefsRes.error &&
        !activityLogsRes.error &&
        activityPrefsRes.status >= 200 &&
        activityPrefsRes.status < 300 &&
        activityLogsRes.status >= 200 &&
        activityLogsRes.status < 300
      ) {
        activityTablesReady = true;
      } else if (!healthMessage) {
        healthMessage =
          'Phase 8 activity log tables not found yet. Apply supabase/migrations/008_create_goals_and_activity.sql.';
      }
      if (
        !pushSubsRes.error &&
        !pushPrefsRes.error &&
        pushSubsRes.status >= 200 &&
        pushSubsRes.status < 300 &&
        pushPrefsRes.status >= 200 &&
        pushPrefsRes.status < 300
      ) {
        pushTablesReady = true;
      } else if (!healthMessage) {
        healthMessage =
          'Phase 9 push notification tables not found yet. Apply supabase/migrations/009_create_push_notifications.sql.';
      }
    } catch {
      userProfilesReady = false;
      memoryTablesReady = false;
      personalizationColumnReady = false;
      assistantTablesReady = false;
      productivityTablesReady = false;
      financeTablesReady = false;
      musicTablesReady = false;
      browserTablesReady = false;
      goalsTablesReady = false;
      activityTablesReady = false;
      pushTablesReady = false;
    }
  }

  const cfg = getServerConfig();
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
    financeTablesReady,
    musicTablesReady,
    browserTablesReady,
    goalsTablesReady,
    activityTablesReady,
    pushTablesReady,
    pushConfigured: isWebPushConfigured(),
    pwaManifestConfigured: true,
    accountExportAvailable: true,
    accountDeletionConfigured: adminConfigured,
    youtubeSearchConfigured: Boolean(cfg.youtubeApiKey),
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
