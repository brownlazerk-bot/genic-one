import { Router, type Response } from 'express';
import {
  createAdminSupabaseClient,
  createUserSupabaseClient,
} from '../lib/supabase.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import {
  avatarUploadRequestSchema,
  profileUpdateSchema,
} from '../validation/profileSchema.ts';

const router = Router();

const DEFAULT_PRIVACY = {
  allow_memory_personalization: true,
  activity_history_enabled: true,
  analytics_opt_in: false,
};

const DEFAULT_NOTIFICATIONS = {
  email_digest: true,
  security_alerts: true,
  product_updates: false,
  task_reminders: true,
  event_reminders: true,
  reminder_notifications: true,
  finance_alerts: true,
};

const DEFAULT_PERSONALIZATION = {
  response_language: 'en',
  response_style: 'balanced',
  response_length: 'medium',
  interests: [] as string[],
  additional_preferences: '',
};

function normalizeProfileRecord<T extends Record<string, unknown>>(row: T): T {
  return {
    ...row,
    privacy_preferences: {
      ...DEFAULT_PRIVACY,
      ...((row.privacy_preferences as Record<string, unknown>) || {}),
    },
    notification_preferences: {
      ...DEFAULT_NOTIFICATIONS,
      ...((row.notification_preferences as Record<string, unknown>) || {}),
    },
    personalization_preferences: {
      ...DEFAULT_PERSONALIZATION,
      ...((row.personalization_preferences as Record<string, unknown>) || {}),
    },
  };
}

router.use(requireAuth);

router.get('/', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const accessToken = req.accessToken!;

  try {
    const userClient = createUserSupabaseClient(accessToken);
    const { data: existing, error: fetchError } = await userClient
      .from('user_profiles')
      .select('*')
      .eq('id', user.id)
      .maybeSingle();

    if (fetchError) {
      if (fetchError.code === 'PGRST205' || fetchError.code === '42P01') {
        res.status(503).json({
          code: 'MIGRATION_REQUIRED',
          error:
            'Database table user_profiles has not been created yet. Apply supabase/migrations/001_create_user_profiles.sql in Supabase SQL Editor.',
        });
        return;
      }
      res.status(500).json({ error: 'Unable to load profile.' });
      return;
    }

    if (existing) {
      res.json({ profile: normalizeProfileRecord(existing) });
      return;
    }

    const fallbackName =
      user.displayNameMeta ||
      (user.email ? user.email.split('@')[0] : '') ||
      'GENIC User';

    const newProfilePayload = {
      id: user.id,
      display_name: fallbackName.slice(0, 80),
      language: 'en',
      theme: 'system',
      timezone: 'Africa/Kigali',
      onboarding_completed: false,
      privacy_preferences: DEFAULT_PRIVACY,
      notification_preferences: DEFAULT_NOTIFICATIONS,
    };

    const { data: inserted, error: insertError } = await userClient
      .from('user_profiles')
      .insert(newProfilePayload)
      .select('*')
      .single();

    if (!insertError && inserted) {
      res.json({ profile: normalizeProfileRecord(inserted) });
      return;
    }

    const adminClient = createAdminSupabaseClient();
    if (adminClient) {
      const { data: adminInserted, error: adminError } = await adminClient
        .from('user_profiles')
        .upsert(newProfilePayload, { onConflict: 'id' })
        .select('*')
        .single();

      if (!adminError && adminInserted) {
        res.json({ profile: normalizeProfileRecord(adminInserted) });
        return;
      }
    }

    res.status(500).json({ error: 'Profile record could not be initialized.' });
  } catch {
    res.status(500).json({ error: 'Unexpected error loading profile.' });
  }
});

router.patch('/', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const accessToken = req.accessToken!;

  const parsed = profileUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid profile update payload.',
    });
    return;
  }

  const updates = parsed.data;
  if (Object.keys(updates).length === 0) {
    res.status(400).json({ error: 'No valid fields provided for update.' });
    return;
  }

  try {
    const userClient = createUserSupabaseClient(accessToken);
    const { data: current, error: fetchError } = await userClient
      .from('user_profiles')
      .select('*')
      .eq('id', user.id)
      .maybeSingle();

    if (fetchError) {
      if (fetchError.code === 'PGRST205' || fetchError.code === '42P01') {
        res.status(503).json({
          code: 'MIGRATION_REQUIRED',
          error:
            'Database table user_profiles has not been created yet. Apply supabase/migrations/001_create_user_profiles.sql in Supabase SQL Editor.',
        });
        return;
      }
      res.status(500).json({ error: 'Unable to verify existing profile.' });
      return;
    }

    const mergedPayload: Record<string, unknown> = { ...updates };

    if (updates.privacy_preferences) {
      mergedPayload.privacy_preferences = {
        ...DEFAULT_PRIVACY,
        ...(current?.privacy_preferences || {}),
        ...updates.privacy_preferences,
      };
    }

    if (updates.notification_preferences) {
      mergedPayload.notification_preferences = {
        ...DEFAULT_NOTIFICATIONS,
        ...(current?.notification_preferences || {}),
        ...updates.notification_preferences,
      };
    }

    if (updates.personalization_preferences) {
      mergedPayload.personalization_preferences = {
        ...DEFAULT_PERSONALIZATION,
        ...(current?.personalization_preferences || {}),
        ...updates.personalization_preferences,
      };
    }

    const { data: updated, error: updateError } = await userClient
      .from('user_profiles')
      .update(mergedPayload)
      .eq('id', user.id)
      .select('*')
      .single();

    if (updateError || !updated) {
      if (updateError?.code === 'PGRST204' || updateError?.code === '42703') {
        res.status(503).json({
          code: 'MIGRATION_REQUIRED',
          error:
            'Personalization schema column not found. Apply supabase/migrations/002_create_memory_and_personalization.sql in Supabase SQL Editor.',
        });
        return;
      }
      res.status(400).json({ error: 'Unable to save profile changes.' });
      return;
    }

    res.json({ profile: normalizeProfileRecord(updated) });
  } catch {
    res.status(500).json({ error: 'Unexpected error updating profile.' });
  }
});

router.post('/avatar-upload-url', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const parsed = avatarUploadRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid avatar upload request.',
    });
    return;
  }

  const adminClient = createAdminSupabaseClient();
  if (!adminClient) {
    res.status(503).json({
      error: 'Server storage signing is not configured. Ensure SUPABASE_SERVICE_ROLE_KEY is set.',
    });
    return;
  }

  const extMap: Record<string, string> = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/webp': 'webp',
  };
  const ext = extMap[parsed.data.contentType];
  const objectPath = `${user.id}/avatar-${Date.now()}.${ext}`;

  try {
    const { data, error } = await adminClient.storage
      .from('avatars')
      .createSignedUploadUrl(objectPath);

    if (error || !data) {
      res.status(500).json({ error: 'Unable to create avatar upload URL.' });
      return;
    }

    res.json({
      path: objectPath,
      signedUrl: data.signedUrl,
      token: data.token,
    });
  } catch {
    res.status(500).json({ error: 'Unexpected error preparing avatar upload.' });
  }
});

export default router;
