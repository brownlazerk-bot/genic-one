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

export interface BrowserPreferences {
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

export interface BrowserConnection {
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

export type BrowserActionStatus =
  | 'pending_approval'
  | 'queued'
  | 'dispatched'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'expired';

export interface BrowserAction {
  id: string;
  user_id: string;
  connection_id: string | null;
  action_type: string;
  risk_level: 'safe' | 'sensitive';
  requires_approval: boolean;
  status: BrowserActionStatus;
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

export interface BrowserOverviewResponse {
  preferences: BrowserPreferences;
  connections: BrowserConnection[];
  activeConnection: BrowserConnection | null;
  pendingApprovals: BrowserAction[];
  recentActions: BrowserAction[];
}

export interface PairingCodeResponse {
  code: string;
  expiresAt: string;
  deviceLabel: string;
}

export type QuickBrowserActionType =
  | 'get_open_tabs'
  | 'get_current_tab'
  | 'open_new_tab'
  | 'switch_to_tab'
  | 'close_tab'
  | 'reload_tab'
  | 'navigate_to_url'
  | 'search_google'
  | 'go_back'
  | 'go_forward'
  | 'inspect_page'
  | 'scroll_page';
