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
  const supabaseConfigured = isSupabaseConfigured();
  const adminConfigured = isSupabaseAdminConfigured();

  let authReachable = false;
  let userProfilesReady = false;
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
    } catch {
      userProfilesReady = false;
    }
  }

  res.json({
    ok: true,
    supabaseConfigured,
    adminConfigured,
    authReachable,
    userProfilesReady,
    healthMessage,
  });
});

router.get('/public-config', (_req: Request, res: Response) => {
  const { supabaseUrl, supabaseAnonKey } = getServerConfig();
  res.json({
    supabaseUrl,
    supabaseAnonKey,
    configured: Boolean(supabaseUrl && supabaseAnonKey),
  });
});

export default router;
