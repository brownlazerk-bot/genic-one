import type {
  BrowserAction,
  BrowserOverviewResponse,
  BrowserPreferences,
  PairingCodeResponse,
  QuickBrowserActionType,
} from '../types/browser';

export class BrowserApiClientError extends Error {
  status: number;
  code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function parseBrowserResponse<T>(
  response: Response,
  fallbackMessage: string
): Promise<T> {
  const body = (await response.json().catch(() => ({}))) as T & {
    error?: string;
    code?: string;
  };
  if (!response.ok) {
    throw new BrowserApiClientError(
      response.status,
      body.error || fallbackMessage,
      body.code
    );
  }
  return body;
}

export async function fetchBrowserOverview(
  accessToken: string
): Promise<BrowserOverviewResponse> {
  const resp = await fetch('/api/browser/overview', {
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return parseBrowserResponse<BrowserOverviewResponse>(
    resp,
    'Unable to load Browser Control overview.'
  );
}

export async function updateBrowserPreferences(
  accessToken: string,
  patch: Partial<
    Pick<
      BrowserPreferences,
      | 'extension_enabled'
      | 'allow_page_inspection'
      | 'allow_page_interaction'
      | 'require_approval_sensitive'
      | 'auto_approve_safe_navigation'
      | 'blocked_domains'
    >
  >
): Promise<BrowserPreferences> {
  const resp = await fetch('/api/browser/preferences', {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(patch),
  });
  const data = await parseBrowserResponse<{ preferences: BrowserPreferences }>(
    resp,
    'Unable to update browser preferences.'
  );
  return data.preferences;
}

export async function createBrowserPairingCode(
  accessToken: string,
  deviceLabel: string
): Promise<PairingCodeResponse> {
  const resp = await fetch('/api/browser/pairing-code', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ device_label: deviceLabel }),
  });
  return parseBrowserResponse<PairingCodeResponse>(
    resp,
    'Unable to generate pairing code.'
  );
}

export async function revokeBrowserConnection(
  accessToken: string,
  connectionId: string
): Promise<void> {
  const resp = await fetch(
    `/api/browser/connections/${encodeURIComponent(connectionId)}/revoke`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  await parseBrowserResponse<{ ok: boolean }>(
    resp,
    'Unable to revoke browser connection.'
  );
}

export async function sendQuickBrowserCommand(
  accessToken: string,
  payload: {
    action_type: QuickBrowserActionType;
    tab_id?: number;
    url?: string;
    query?: string;
    direction?: 'up' | 'down' | 'top' | 'bottom';
  }
): Promise<BrowserAction> {
  const resp = await fetch('/api/browser/commands', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(payload),
  });
  const data = await parseBrowserResponse<{ action: BrowserAction }>(
    resp,
    'Unable to queue browser command.'
  );
  return data.action;
}

export async function approveBrowserAction(
  accessToken: string,
  actionId: string
): Promise<BrowserAction> {
  const resp = await fetch(
    `/api/browser/actions/${encodeURIComponent(actionId)}/approve`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  const data = await parseBrowserResponse<{ action: BrowserAction }>(
    resp,
    'Unable to approve browser action.'
  );
  return data.action;
}

export async function cancelBrowserAction(
  accessToken: string,
  actionId: string
): Promise<BrowserAction> {
  const resp = await fetch(
    `/api/browser/actions/${encodeURIComponent(actionId)}/cancel`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  const data = await parseBrowserResponse<{ action: BrowserAction }>(
    resp,
    'Unable to cancel browser action.'
  );
  return data.action;
}
