import { Router, type NextFunction, type Request, type Response } from 'express';
import { createAdminSupabaseClient, createUserSupabaseClient } from '../lib/supabase.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import {
  buildGoogleSearchUrl,
  validateSafeWebUrl,
} from '../services/browserSecurity.ts';
import {
  approveBrowserAction,
  authenticateExtensionBearerToken,
  cancelBrowserAction,
  createPairingCodeForUser,
  enqueueBrowserAction,
  ensureBrowserPreferences,
  exchangePairingCodeForToken,
  getBrowserOverview,
  isMissingBrowserTableError,
  type BrowserConnectionRecord,
} from '../services/browserService.ts';
import {
  createPairingCodeSchema,
  extensionActionResultSchema,
  extensionHeartbeatSchema,
  pairExtensionSchema,
  quickBrowserCommandSchema,
  updateBrowserPreferencesSchema,
  uuidParamSchema,
} from '../validation/browserSchema.ts';

const router = Router();

interface ExtensionRequest extends Request {
  extensionConnection?: BrowserConnectionRecord;
}

function handleBrowserError(res: Response, err: unknown, fallback: string): void {
  if (err && typeof err === 'object' && isMissingBrowserTableError(err as { code?: string })) {
    res.status(503).json({
      code: 'MIGRATION_REQUIRED',
      error:
        'Browser automation database tables are not created yet. Apply supabase/migrations/007_create_browser_automation.sql.',
    });
    return;
  }
  if (
    err &&
    typeof err === 'object' &&
    'status' in err &&
    'message' in err &&
    typeof (err as { status?: unknown }).status === 'number'
  ) {
    const typed = err as { status: number; code?: string; message: string };
    res.status(typed.status).json({ code: typed.code, error: typed.message });
    return;
  }
  console.error('[browserRoute]', fallback, err);
  res.status(500).json({ error: fallback });
}

// Scoped CORS exclusively for Chrome Extension MV3 requests to /api/browser/extension/*
function extensionCors(req: Request, res: Response, next: NextFunction): void {
  const origin = req.headers.origin;
  if (origin && origin.startsWith('chrome-extension://')) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Vary', 'Origin');
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
}

async function requireExtensionAuth(
  req: ExtensionRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const header = req.headers.authorization || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  const rawToken = match?.[1]?.trim() || '';
  if (!rawToken) {
    res.status(401).json({ error: 'Extension Bearer token is required.' });
    return;
  }
  try {
    const conn = await authenticateExtensionBearerToken(rawToken);
    if (!conn) {
      res.status(401).json({ error: 'Extension connection is invalid, expired, or revoked.' });
      return;
    }
    req.extensionConnection = conn;
    next();
  } catch (err) {
    handleBrowserError(res, err, 'Unable to verify extension connection.');
  }
}

// ============================================================================
// EXTENSION-TO-BACKEND ROUTES (Scoped chrome-extension:// CORS + Revocable Token)
// ============================================================================
router.use('/extension', extensionCors);

router.post('/extension/pair', async (req: Request, res: Response) => {
  const parsed = pairExtensionSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid pairing payload.' });
    return;
  }
  try {
    const result = await exchangePairingCodeForToken({
      pairingCode: parsed.data.pairing_code,
      browserName: parsed.data.browser_name,
      browserVersion: parsed.data.browser_version,
      extensionVersion: parsed.data.extension_version,
      deviceLabel: parsed.data.device_label,
      grantedPermissions: parsed.data.granted_permissions,
    });
    res.status(201).json({
      token: result.token,
      expiresAt: result.expiresAt,
      connection: result.connection,
    });
  } catch (err) {
    handleBrowserError(res, err, 'Unable to pair Chrome extension.');
  }
});

router.post('/extension/heartbeat', requireExtensionAuth, async (req: ExtensionRequest, res: Response) => {
  const parsed = extensionHeartbeatSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid heartbeat payload.' });
    return;
  }
  try {
    const admin = createAdminSupabaseClient();
    if (!admin) {
      res.status(503).json({ error: 'Backend service unavailable.' });
      return;
    }
    const conn = req.extensionConnection!;
    const patch: Record<string, unknown> = {
      last_seen_at: new Date().toISOString(),
    };
    if (parsed.data.browser_version !== undefined) patch.browser_version = parsed.data.browser_version;
    if (parsed.data.extension_version !== undefined) patch.extension_version = parsed.data.extension_version;
    if (parsed.data.granted_permissions !== undefined) {
      patch.granted_permissions = parsed.data.granted_permissions;
    }
    if (parsed.data.active_tab !== undefined) patch.active_tab_json = parsed.data.active_tab;
    if (parsed.data.open_tabs !== undefined) patch.open_tabs_json = parsed.data.open_tabs;

    const { error } = await admin
      .from('browser_connections')
      .update(patch)
      .eq('id', conn.id)
      .eq('user_id', conn.user_id);
    if (error) throw error;

    res.json({ ok: true, serverTime: new Date().toISOString() });
  } catch (err) {
    handleBrowserError(res, err, 'Unable to update extension heartbeat.');
  }
});

router.get('/extension/poll', requireExtensionAuth, async (req: ExtensionRequest, res: Response) => {
  try {
    const admin = createAdminSupabaseClient();
    if (!admin) {
      res.status(503).json({ error: 'Backend service unavailable.' });
      return;
    }
    const conn = req.extensionConnection!;
    const nowIso = new Date().toISOString();

    await admin
      .from('browser_connections')
      .update({ last_seen_at: nowIso })
      .eq('id', conn.id)
      .eq('user_id', conn.user_id);

    // Expire overdue queued/pending actions
    await admin
      .from('browser_actions')
      .update({ status: 'expired', error_message: 'Action expired before execution.' })
      .eq('user_id', conn.user_id)
      .in('status', ['queued', 'dispatched'])
      .lt('expires_at', nowIso);

    const [prefsRes, queuedRes, pendingRes] = await Promise.all([
      admin
        .from('browser_preferences')
        .select('extension_enabled, allow_page_inspection, allow_page_interaction, require_approval_sensitive, blocked_domains')
        .eq('user_id', conn.user_id)
        .maybeSingle(),
      admin
        .from('browser_actions')
        .select('*')
        .eq('connection_id', conn.id)
        .eq('user_id', conn.user_id)
        .eq('status', 'queued')
        .order('created_at', { ascending: true })
        .limit(5),
      admin
        .from('browser_actions')
        .select('id, action_type, summary, target_url, target_title, risk_level, payload_json, created_at, expires_at')
        .eq('user_id', conn.user_id)
        .eq('status', 'pending_approval')
        .order('created_at', { ascending: false })
        .limit(10),
    ]);

    const actions = (queuedRes.data || []) as Array<{ id: string }>;
    if (actions.length > 0) {
      await admin
        .from('browser_actions')
        .update({ status: 'dispatched' })
        .in(
          'id',
          actions.map((a) => a.id)
        )
        .eq('user_id', conn.user_id);
    }

    res.json({
      ok: true,
      extensionEnabled: prefsRes.data?.extension_enabled ?? true,
      preferences: prefsRes.data || null,
      actions: queuedRes.data || [],
      pendingApprovals: pendingRes.data || [],
    });
  } catch (err) {
    handleBrowserError(res, err, 'Unable to poll browser actions.');
  }
});

router.post('/extension/results', requireExtensionAuth, async (req: ExtensionRequest, res: Response) => {
  const parsed = extensionActionResultSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid result payload.' });
    return;
  }
  try {
    const admin = createAdminSupabaseClient();
    if (!admin) {
      res.status(503).json({ error: 'Backend service unavailable.' });
      return;
    }
    const conn = req.extensionConnection!;
    const nowIso = new Date().toISOString();

    const { data, error } = await admin
      .from('browser_actions')
      .update({
        status: parsed.data.ok ? 'completed' : 'failed',
        result_json: parsed.data.result || null,
        error_message: parsed.data.ok ? null : (parsed.data.error || 'Action failed in Chrome.'),
        executed_at: nowIso,
      })
      .eq('id', parsed.data.action_id)
      .eq('user_id', conn.user_id)
      .in('status', ['queued', 'dispatched'])
      .select('id, status')
      .maybeSingle();
    if (error) throw error;

    if (parsed.data.active_tab !== undefined || parsed.data.open_tabs !== undefined) {
      const connPatch: Record<string, unknown> = { last_seen_at: nowIso };
      if (parsed.data.active_tab !== undefined) connPatch.active_tab_json = parsed.data.active_tab;
      if (parsed.data.open_tabs !== undefined) connPatch.open_tabs_json = parsed.data.open_tabs;
      await admin
        .from('browser_connections')
        .update(connPatch)
        .eq('id', conn.id)
        .eq('user_id', conn.user_id);
    }

    res.json({ ok: true, updated: Boolean(data) });
  } catch (err) {
    handleBrowserError(res, err, 'Unable to record extension action result.');
  }
});

router.post(
  '/extension/approvals/:id/approve',
  requireExtensionAuth,
  async (req: ExtensionRequest, res: Response) => {
    const idParsed = uuidParamSchema.safeParse(req.params.id);
    if (!idParsed.success) {
      res.status(400).json({ error: 'Invalid approval identifier.' });
      return;
    }
    try {
      const admin = createAdminSupabaseClient();
      if (!admin) {
        res.status(503).json({ error: 'Backend service unavailable.' });
        return;
      }
      const conn = req.extensionConnection!;
      const { data, error } = await admin
        .from('browser_actions')
        .update({ status: 'queued', approved_at: new Date().toISOString() })
        .eq('id', idParsed.data)
        .eq('user_id', conn.user_id)
        .eq('status', 'pending_approval')
        .select('id, status')
        .maybeSingle();
      if (error) throw error;
      if (!data) {
        res.status(404).json({ error: 'Pending approval not found.' });
        return;
      }
      res.json({ ok: true, action: data });
    } catch (err) {
      handleBrowserError(res, err, 'Unable to approve browser action.');
    }
  }
);

router.post(
  '/extension/approvals/:id/cancel',
  requireExtensionAuth,
  async (req: ExtensionRequest, res: Response) => {
    const idParsed = uuidParamSchema.safeParse(req.params.id);
    if (!idParsed.success) {
      res.status(400).json({ error: 'Invalid approval identifier.' });
      return;
    }
    try {
      const admin = createAdminSupabaseClient();
      if (!admin) {
        res.status(503).json({ error: 'Backend service unavailable.' });
        return;
      }
      const conn = req.extensionConnection!;
      const { data, error } = await admin
        .from('browser_actions')
        .update({ status: 'cancelled', error_message: 'Cancelled by user from extension popup.' })
        .eq('id', idParsed.data)
        .eq('user_id', conn.user_id)
        .eq('status', 'pending_approval')
        .select('id, status')
        .maybeSingle();
      if (error) throw error;
      if (!data) {
        res.status(404).json({ error: 'Pending approval not found.' });
        return;
      }
      res.json({ ok: true, action: data });
    } catch (err) {
      handleBrowserError(res, err, 'Unable to cancel browser action.');
    }
  }
);

router.post('/extension/disconnect', requireExtensionAuth, async (req: ExtensionRequest, res: Response) => {
  try {
    const admin = createAdminSupabaseClient();
    if (!admin) {
      res.status(503).json({ error: 'Backend service unavailable.' });
      return;
    }
    const conn = req.extensionConnection!;
    await admin
      .from('browser_connections')
      .update({ status: 'disconnected' })
      .eq('id', conn.id)
      .eq('user_id', conn.user_id);
    res.json({ ok: true });
  } catch (err) {
    handleBrowserError(res, err, 'Unable to disconnect extension.');
  }
});

// ============================================================================
// AUTHENTICATED GENIC WEB APP ROUTES (Strict Supabase JWT + RLS)
// ============================================================================
router.use(requireAuth);

router.get('/overview', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userClient = createUserSupabaseClient(req.accessToken!);
    const overview = await getBrowserOverview(userClient, req.authUser!.id);
    res.json(overview);
  } catch (err) {
    handleBrowserError(res, err, 'Unable to load Browser Control overview.');
  }
});

router.patch('/preferences', async (req: AuthenticatedRequest, res: Response) => {
  const parsed = updateBrowserPreferencesSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid browser preferences.' });
    return;
  }
  try {
    const userClient = createUserSupabaseClient(req.accessToken!);
    await ensureBrowserPreferences(userClient, req.authUser!.id);
    const { data, error } = await userClient
      .from('browser_preferences')
      .update(parsed.data)
      .eq('user_id', req.authUser!.id)
      .select('*')
      .single();
    if (error) throw error;
    res.json({ preferences: data });
  } catch (err) {
    handleBrowserError(res, err, 'Unable to update browser preferences.');
  }
});

router.post('/pairing-code', async (req: AuthenticatedRequest, res: Response) => {
  const parsed = createPairingCodeSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid device label.' });
    return;
  }
  try {
    const userClient = createUserSupabaseClient(req.accessToken!);
    const code = await createPairingCodeForUser(
      userClient,
      req.authUser!.id,
      parsed.data.device_label
    );
    res.status(201).json(code);
  } catch (err) {
    handleBrowserError(res, err, 'Unable to generate pairing code.');
  }
});

router.post('/connections/:id/revoke', async (req: AuthenticatedRequest, res: Response) => {
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid connection identifier.' });
    return;
  }
  try {
    const userClient = createUserSupabaseClient(req.accessToken!);
    const { data, error } = await userClient
      .from('browser_connections')
      .update({ status: 'revoked' })
      .eq('id', idParsed.data)
      .eq('user_id', req.authUser!.id)
      .select('id, status')
      .maybeSingle();
    if (error) throw error;
    if (!data) {
      res.status(404).json({ error: 'Connection not found.' });
      return;
    }
    res.json({ ok: true, connection: data });
  } catch (err) {
    handleBrowserError(res, err, 'Unable to revoke browser connection.');
  }
});

router.post('/commands', async (req: AuthenticatedRequest, res: Response) => {
  const parsed = quickBrowserCommandSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid browser command.' });
    return;
  }
  try {
    const userClient = createUserSupabaseClient(req.accessToken!);
    const overview = await getBrowserOverview(userClient, req.authUser!.id);
    if (!overview.preferences.extension_enabled) {
      res.status(403).json({ error: 'Browser automation is disabled in your privacy settings.' });
      return;
    }
    const conn = overview.activeConnection;
    if (!conn || !conn.is_online) {
      res.status(409).json({
        code: 'EXTENSION_DISCONNECTED',
        error: 'Chrome extension is offline. Open Chrome with GENIC Browser Control connected.',
      });
      return;
    }

    let payload: Record<string, unknown> = {};
    let targetUrl: string | null = null;
    let summary: string = parsed.data.action_type;

    if (parsed.data.action_type === 'open_new_tab' || parsed.data.action_type === 'navigate_to_url') {
      const validated = validateSafeWebUrl(parsed.data.url || '', overview.preferences.blocked_domains);
      if (!validated.ok) {
        res.status(400).json({ code: validated.code, error: validated.error });
        return;
      }
      targetUrl = validated.url;
      payload = {
        url: validated.url,
        ...(typeof parsed.data.tab_id === 'number' ? { tabId: parsed.data.tab_id } : {}),
        active: true,
      };
      summary = `${parsed.data.action_type === 'open_new_tab' ? 'Open tab' : 'Navigate'}: ${validated.hostname}`;
    } else if (parsed.data.action_type === 'search_google') {
      const q = (parsed.data.query || '').trim();
      if (!q) {
        res.status(400).json({ error: 'Search query is required.' });
        return;
      }
      targetUrl = buildGoogleSearchUrl(q);
      payload = { query: q, url: targetUrl, newTab: true };
      summary = `Search Google: ${q}`;
    } else if (
      parsed.data.action_type === 'switch_to_tab' ||
      parsed.data.action_type === 'close_tab' ||
      parsed.data.action_type === 'reload_tab'
    ) {
      payload = typeof parsed.data.tab_id === 'number' ? { tabId: parsed.data.tab_id } : {};
      summary = `${parsed.data.action_type.replace('_', ' ')}${parsed.data.tab_id ? ` #${parsed.data.tab_id}` : ''}`;
    } else if (parsed.data.action_type === 'scroll_page') {
      payload = { direction: parsed.data.direction || 'down' };
      summary = `Scroll page ${parsed.data.direction || 'down'}`;
    }

    const action = await enqueueBrowserAction({
      userClient,
      userId: req.authUser!.id,
      connectionId: conn.id,
      actionType: parsed.data.action_type,
      summary,
      targetUrl,
      payload,
      preferences: overview.preferences,
    });
    res.status(201).json({ action });
  } catch (err) {
    handleBrowserError(res, err, 'Unable to queue browser command.');
  }
});

router.post('/actions/:id/approve', async (req: AuthenticatedRequest, res: Response) => {
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid action identifier.' });
    return;
  }
  try {
    const userClient = createUserSupabaseClient(req.accessToken!);
    const action = await approveBrowserAction(userClient, req.authUser!.id, idParsed.data);
    if (!action) {
      res.status(404).json({ error: 'Pending approval not found.' });
      return;
    }
    res.json({ action });
  } catch (err) {
    handleBrowserError(res, err, 'Unable to approve browser action.');
  }
});

router.post('/actions/:id/cancel', async (req: AuthenticatedRequest, res: Response) => {
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid action identifier.' });
    return;
  }
  try {
    const userClient = createUserSupabaseClient(req.accessToken!);
    const action = await cancelBrowserAction(userClient, req.authUser!.id, idParsed.data);
    if (!action) {
      res.status(404).json({ error: 'Action cannot be cancelled.' });
      return;
    }
    res.json({ action });
  } catch (err) {
    handleBrowserError(res, err, 'Unable to cancel browser action.');
  }
});

export default router;
