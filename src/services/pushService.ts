export interface PushPreferences {
  push_enabled: boolean;
  quiet_hours_enabled: boolean;
  quiet_hours_start: string;
  quiet_hours_end: string;
  notify_tasks: boolean;
  notify_calendar: boolean;
  notify_reminders: boolean;
  notify_finance: boolean;
  notify_account: boolean;
}

export interface PushSubscriptionItem {
  id: string;
  endpointHost: string;
  deviceLabel: string;
  isActive: boolean;
  failureCount: number;
  lastError: string | null;
  lastSentAt: string | null;
  createdAt: string;
}

export interface PushStatusResponse {
  configured: boolean;
  publicKey: string | null;
  tablesReady: boolean;
  subscriptions: PushSubscriptionItem[];
  preferences: PushPreferences;
}

export interface PushTestResponse {
  configured: boolean;
  attempted: number;
  sent: number;
  failed: number;
  deactivated: number;
  skippedReason: string | null;
  errors: string[];
}

export class PushApiError extends Error {
  status: number;
  code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function parseJson<T>(res: Response, fallback: string): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & {
    error?: string;
    code?: string;
  };
  if (!res.ok) {
    throw new PushApiError(res.status, data.error || fallback, data.code);
  }
  return data;
}

export function isWebPushBrowserSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.isSecureContext &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function fetchPushStatus(accessToken: string): Promise<PushStatusResponse> {
  const res = await fetch('/api/push/status', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return parseJson<PushStatusResponse>(res, 'Unable to load push notification settings.');
}

export async function savePushSubscription(
  accessToken: string,
  subscription: PushSubscriptionJSON,
  deviceLabel?: string
): Promise<void> {
  const res = await fetch('/api/push/subscribe', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      endpoint: subscription.endpoint,
      keys: subscription.keys,
      deviceLabel,
    }),
  });
  await parseJson(res, 'Unable to save push subscription.');
}

export async function removePushSubscriptionByEndpoint(
  accessToken: string,
  endpoint: string
): Promise<void> {
  const res = await fetch('/api/push/unsubscribe', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ endpoint }),
  });
  await parseJson(res, 'Unable to unsubscribe this device.');
}

export async function revokePushSubscription(
  accessToken: string,
  id: string
): Promise<void> {
  const res = await fetch(`/api/push/subscriptions/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  await parseJson(res, 'Unable to revoke push subscription.');
}

export async function updatePushPreferences(
  accessToken: string,
  patch: Partial<PushPreferences>
): Promise<PushPreferences> {
  const res = await fetch('/api/push/preferences', {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(patch),
  });
  const data = await parseJson<{ preferences: PushPreferences }>(
    res,
    'Unable to update push preferences.'
  );
  return data.preferences;
}

export async function sendTestPush(accessToken: string): Promise<PushTestResponse> {
  const res = await fetch('/api/push/test', {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return parseJson<PushTestResponse>(res, 'Unable to send test notification.');
}

export function detectDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Browser device';
  const ua = navigator.userAgent || '';
  let os = 'Device';
  if (/iPhone/i.test(ua)) os = 'iPhone';
  else if (/iPad/i.test(ua)) os = 'iPad';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

  return `${os} · ${browser}`.slice(0, 100);
}
