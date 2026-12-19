import type { SupabaseClient } from '@supabase/supabase-js';
import { createAdminSupabaseClient } from '../lib/supabase.ts';
import {
  classifyBrowserActionRisk,
  formatNormalizedPairingCode,
  generateExtensionToken,
  generatePairingCode,
  hashSecretToken,
  normalizePairingCode,
} from './browserSecurity.ts';

export interface BrowserTabSnapshot {
  id: number;
  windowId?: number;
  title: string;
  url: string;
  active: boolean;
  pinned?: boolean;
  status?: string;
  favIconUrl?: string;
}

export interface BrowserPreferencesRecord {
  user_id: string;
  extension_enabled: boolean;
  allow_page_inspection: boolean;
  allow_page_interaction: boolean;
  require_approval_sensitive: boolean;
  auto_approve_safe_navigation: boolean;
  blocked_domains: string[];
  created_at: string;
  updated_at: string;
}

export interface BrowserConnectionRecord {
  id: string;
  user_id: string;
  device_label: string;
  browser_name: string;
  browser_version: string;
  extension_version: string;
  token_prefix: string;
  status: 'connected' | 'disconnected' | 'revoked';
  granted_permissions: string[];
  active_tab_json: BrowserTabSnapshot | null;
  open_tabs_json: BrowserTabSnapshot[];
  last_seen_at: string | null;
  expires_at: string;
  created_at: string;
  updated_at: string;
  is_online?: boolean;
}

export interface BrowserActionRecord {
  id: string;
  user_id: string;
  connection_id: string | null;
  action_type: string;
  risk_level: 'safe' | 'sensitive';
  requires_approval: boolean;
  status:
    | 'pending_approval'
    | 'queued'
    | 'dispatched'
    | 'completed'
    | 'failed'
    | 'cancelled'
    | 'expired';
  summary: string;
  target_url: string | null;
  target_title: string | null;
  payload_json: Record<string, unknown>;
  result_json: Record<string, unknown> | null;
  error_message: string | null;
  approved_at: string | null;
  executed_at: string | null;
  expires_at: string;
  created_at: string;
  updated_at: string;
}

const ONLINE_WINDOW_MS = 90_000;
const PAIRING_TTL_MS = 10 * 60_000;
const EXTENSION_TOKEN_TTL_MS = 30 * 24 * 60 * 60_000;
const COMMAND_TTL_MS = 15 * 60_000;

export function isMissingBrowserTableError(error: { code?: string } | null): boolean {
  return Boolean(error && (error.code === 'PGRST205' || error.code === '42P01'));
}

export function isConnectionOnline(conn: Pick<BrowserConnectionRecord, 'status' | 'last_seen_at' | 'expires_at'>): boolean {
  if (conn.status !== 'connected') return false;
  if (new Date(conn.expires_at).getTime() <= Date.now()) return false;
  if (!conn.last_seen_at) return false;
  return Date.now() - new Date(conn.last_seen_at).getTime() <= ONLINE_WINDOW_MS;
}

function sanitizeConnectionForClient(row: Record<string, unknown>): BrowserConnectionRecord {
  const conn: BrowserConnectionRecord = {
    id: String(row.id),
    user_id: String(row.user_id),
    device_label: String(row.device_label || 'Chrome Desktop'),
    browser_name: String(row.browser_name || 'Chrome'),
    browser_version: String(row.browser_version || ''),
    extension_version: String(row.extension_version || ''),
    token_prefix: String(row.token_prefix || ''),
    status: row.status as BrowserConnectionRecord['status'],
    granted_permissions: Array.isArray(row.granted_permissions)
      ? (row.granted_permissions as string[])
      : [],
    active_tab_json: (row.active_tab_json as BrowserTabSnapshot) || null,
    open_tabs_json: Array.isArray(row.open_tabs_json)
      ? (row.open_tabs_json as BrowserTabSnapshot[])
      : [],
    last_seen_at: (row.last_seen_at as string) || null,
    expires_at: String(row.expires_at),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
  conn.is_online = isConnectionOnline(conn);
  return conn;
}

export async function ensureBrowserPreferences(
  userClient: SupabaseClient,
  userId: string
): Promise<BrowserPreferencesRecord> {
  const { data: existing, error: selErr } = await userClient
    .from('browser_preferences')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();
  if (selErr) throw selErr;
  if (existing) return existing as BrowserPreferencesRecord;

  const { data: inserted, error: insErr } = await userClient
    .from('browser_preferences')
    .insert({ user_id: userId })
    .select('*')
    .single();
  if (insErr) throw insErr;
  return inserted as BrowserPreferencesRecord;
}

export async function getBrowserOverview(
  userClient: SupabaseClient,
  userId: string
): Promise<{
  preferences: BrowserPreferencesRecord;
  connections: BrowserConnectionRecord[];
  activeConnection: BrowserConnectionRecord | null;
  pendingApprovals: BrowserActionRecord[];
  recentActions: BrowserActionRecord[];
}> {
  const [preferences, connsRes, actionsRes] = await Promise.all([
    ensureBrowserPreferences(userClient, userId),
    userClient
      .from('browser_connections')
      .select(
        'id, user_id, device_label, browser_name, browser_version, extension_version, token_prefix, status, granted_permissions, active_tab_json, open_tabs_json, last_seen_at, expires_at, created_at, updated_at'
      )
      .eq('user_id', userId)
      .order('last_seen_at', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false })
      .limit(20),
    userClient
      .from('browser_actions')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(40),
  ]);

  if (connsRes.error) throw connsRes.error;
  if (actionsRes.error) throw actionsRes.error;

  const connections = ((connsRes.data || []) as Array<Record<string, unknown>>).map(
    sanitizeConnectionForClient
  );
  const activeConnection =
    connections.find((c) => c.is_online) ||
    connections.find((c) => c.status === 'connected' && new Date(c.expires_at).getTime() > Date.now()) ||
    null;

  const allActions = (actionsRes.data || []) as BrowserActionRecord[];
  const pendingApprovals = allActions.filter((a) => a.status === 'pending_approval');

  return {
    preferences,
    connections,
    activeConnection,
    pendingApprovals,
    recentActions: allActions,
  };
}

export async function createPairingCodeForUser(
  userClient: SupabaseClient,
  userId: string,
  deviceLabel: string
): Promise<{ code: string; expiresAt: string; deviceLabel: string }> {
  const rawCode = generatePairingCode();
  const compact = normalizePairingCode(rawCode);
  const codeHash = hashSecretToken(compact);
  const expiresAt = new Date(Date.now() + PAIRING_TTL_MS).toISOString();

  // Remove stale unconsumed codes for cleanliness
  await userClient
    .from('browser_pairing_codes')
    .delete()
    .eq('user_id', userId)
    .is('consumed_at', null);

  const { error } = await userClient.from('browser_pairing_codes').insert({
    user_id: userId,
    code_hash: codeHash,
    device_label: deviceLabel.trim().slice(0, 80) || 'Chrome Desktop',
    expires_at: expiresAt,
  });
  if (error) throw error;

  return {
    code: formatNormalizedPairingCode(compact),
    expiresAt,
    deviceLabel: deviceLabel.trim().slice(0, 80) || 'Chrome Desktop',
  };
}

export async function exchangePairingCodeForToken(params: {
  pairingCode: string;
  browserName?: string;
  browserVersion?: string;
  extensionVersion?: string;
  deviceLabel?: string;
  grantedPermissions?: string[];
}): Promise<{
  token: string;
  expiresAt: string;
  connection: BrowserConnectionRecord;
}> {
  const admin = createAdminSupabaseClient();
  if (!admin) {
    throw { status: 503, code: 'ADMIN_NOT_CONFIGURED', message: 'Backend pairing service is not configured.' };
  }

  const compact = normalizePairingCode(params.pairingCode);
  if (compact.length !== 8) {
    throw { status: 400, code: 'INVALID_PAIRING_CODE', message: 'Pairing code must be 8 alphanumeric characters.' };
  }

  const codeHash = hashSecretToken(compact);
  const { data: pairingRow, error: findErr } = await admin
    .from('browser_pairing_codes')
    .select('*')
    .eq('code_hash', codeHash)
    .maybeSingle();
  if (findErr) throw findErr;

  if (!pairingRow || pairingRow.consumed_at) {
    throw { status: 401, code: 'INVALID_PAIRING_CODE', message: 'Invalid or already used pairing code.' };
  }
  if (new Date(String(pairingRow.expires_at)).getTime() <= Date.now()) {
    throw { status: 401, code: 'PAIRING_CODE_EXPIRED', message: 'This pairing code has expired. Generate a new code in GENIC Browser Control.' };
  }

  // Mark pairing code consumed atomically
  const { data: consumed, error: consumeErr } = await admin
    .from('browser_pairing_codes')
    .update({ consumed_at: new Date().toISOString() })
    .eq('id', pairingRow.id)
    .is('consumed_at', null)
    .select('id, user_id, device_label')
    .maybeSingle();
  if (consumeErr) throw consumeErr;
  if (!consumed) {
    throw { status: 401, code: 'INVALID_PAIRING_CODE', message: 'Pairing code was already used.' };
  }

  const { rawToken, tokenHash, tokenPrefix } = generateExtensionToken();
  const expiresAt = new Date(Date.now() + EXTENSION_TOKEN_TTL_MS).toISOString();

  const { data: insertedConn, error: connErr } = await admin
    .from('browser_connections')
    .insert({
      user_id: consumed.user_id,
      device_label: params.deviceLabel?.trim() || String(consumed.device_label || 'Chrome Desktop'),
      browser_name: (params.browserName || 'Chrome').slice(0, 60),
      browser_version: (params.browserVersion || '').slice(0, 40),
      extension_version: (params.extensionVersion || '1.0.0').slice(0, 30),
      token_hash: tokenHash,
      token_prefix: tokenPrefix,
      status: 'connected',
      granted_permissions: (params.grantedPermissions || []).slice(0, 30),
      last_seen_at: new Date().toISOString(),
      expires_at: expiresAt,
    })
    .select(
      'id, user_id, device_label, browser_name, browser_version, extension_version, token_prefix, status, granted_permissions, active_tab_json, open_tabs_json, last_seen_at, expires_at, created_at, updated_at'
    )
    .single();
  if (connErr) throw connErr;

  return {
    token: rawToken,
    expiresAt,
    connection: sanitizeConnectionForClient(insertedConn as Record<string, unknown>),
  };
}

export async function authenticateExtensionBearerToken(
  rawToken: string
): Promise<BrowserConnectionRecord | null> {
  if (!rawToken || !rawToken.startsWith('genic_ext_')) return null;
  const admin = createAdminSupabaseClient();
  if (!admin) return null;

  const tokenHash = hashSecretToken(rawToken);
  const { data, error } = await admin
    .from('browser_connections')
    .select(
      'id, user_id, device_label, browser_name, browser_version, extension_version, token_prefix, status, granted_permissions, active_tab_json, open_tabs_json, last_seen_at, expires_at, created_at, updated_at'
    )
    .eq('token_hash', tokenHash)
    .maybeSingle();

  if (error || !data) return null;
  const conn = sanitizeConnectionForClient(data as Record<string, unknown>);
  if (conn.status !== 'connected') return null;
  if (new Date(conn.expires_at).getTime() <= Date.now()) return null;
  return conn;
}

export async function enqueueBrowserAction(params: {
  userClient: SupabaseClient;
  userId: string;
  connectionId: string;
  actionType: string;
  summary: string;
  payload: Record<string, unknown>;
  targetUrl?: string | null;
  targetTitle?: string | null;
  preferences: BrowserPreferencesRecord;
}): Promise<BrowserActionRecord> {
  const risk = classifyBrowserActionRisk({
    actionType: params.actionType,
    payload: params.payload,
    requireApprovalSensitive: params.preferences.require_approval_sensitive,
    autoApproveSafeNavigation: params.preferences.auto_approve_safe_navigation,
  });

  const initialStatus = risk.requiresApproval ? 'pending_approval' : 'queued';
  const expiresAt = new Date(Date.now() + COMMAND_TTL_MS).toISOString();

  const { data, error } = await params.userClient
    .from('browser_actions')
    .insert({
      user_id: params.userId,
      connection_id: params.connectionId,
      action_type: params.actionType,
      risk_level: risk.riskLevel,
      requires_approval: risk.requiresApproval,
      status: initialStatus,
      summary: params.summary.slice(0, 300),
      target_url: params.targetUrl || null,
      target_title: params.targetTitle || null,
      payload_json: {
        ...params.payload,
        ...(risk.reason ? { approvalReason: risk.reason } : {}),
      },
      expires_at: expiresAt,
    })
    .select('*')
    .single();
  if (error) throw error;

  return data as BrowserActionRecord;
}

export async function waitForBrowserActionCompletion(params: {
  userClient: SupabaseClient;
  userId: string;
  actionId: string;
  timeoutMs?: number;
  pollIntervalMs?: number;
}): Promise<BrowserActionRecord> {
  const timeoutMs = params.timeoutMs ?? 8000;
  const pollIntervalMs = params.pollIntervalMs ?? 500;
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const { data, error } = await params.userClient
      .from('browser_actions')
      .select('*')
      .eq('id', params.actionId)
      .eq('user_id', params.userId)
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('Browser action disappeared.');

    const action = data as BrowserActionRecord;
    if (
      action.status === 'completed' ||
      action.status === 'failed' ||
      action.status === 'cancelled' ||
      action.status === 'expired'
    ) {
      return action;
    }

    await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
  }

  const { data: latest } = await params.userClient
    .from('browser_actions')
    .select('*')
    .eq('id', params.actionId)
    .eq('user_id', params.userId)
    .single();
  return latest as BrowserActionRecord;
}

export async function approveBrowserAction(
  userClient: SupabaseClient,
  userId: string,
  actionId: string
): Promise<BrowserActionRecord | null> {
  const { data, error } = await userClient
    .from('browser_actions')
    .update({
      status: 'queued',
      approved_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + COMMAND_TTL_MS).toISOString(),
    })
    .eq('id', actionId)
    .eq('user_id', userId)
    .eq('status', 'pending_approval')
    .select('*')
    .maybeSingle();
  if (error) throw error;
  return (data as BrowserActionRecord) || null;
}

export async function cancelBrowserAction(
  userClient: SupabaseClient,
  userId: string,
  actionId: string
): Promise<BrowserActionRecord | null> {
  const { data, error } = await userClient
    .from('browser_actions')
    .update({
      status: 'cancelled',
      error_message: 'Cancelled by user.',
    })
    .eq('id', actionId)
    .eq('user_id', userId)
    .in('status', ['pending_approval', 'queued'])
    .select('*')
    .maybeSingle();
  if (error) throw error;
  return (data as BrowserActionRecord) || null;
}
