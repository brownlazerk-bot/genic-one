import { runGenicPageAction } from './content-script-actions.js';

const DEFAULT_SERVER_URL = 'https://genic.vercel.app';
const ALARM_NAME = 'genic-browser-keepalive';
const STORAGE_KEYS = {
  token: 'genic_ext_token',
  serverUrl: 'genic_ext_server_url',
  deviceLabel: 'genic_ext_device_label',
  expiresAt: 'genic_ext_expires_at',
  lastSyncAt: 'genic_ext_last_sync_at',
  lastError: 'genic_ext_last_error',
  pendingApprovals: 'genic_ext_pending_approvals',
  extensionEnabled: 'genic_ext_enabled',
};

let activePollTimer = null;
let isPolling = false;
let isProcessing = false;

function normalizeServerUrl(raw) {
  const clean = String(raw || '').trim().replace(/\/+$/, '');
  if (!clean) return DEFAULT_SERVER_URL;
  try {
    const parsed = new URL(clean);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return DEFAULT_SERVER_URL;
    }
    return parsed.origin;
  } catch {
    return DEFAULT_SERVER_URL;
  }
}

function validateSafeClientUrl(raw) {
  try {
    const parsed = new URL(String(raw || '').trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, error: `Blocked unsafe URL scheme "${parsed.protocol}".` };
    }
    const host = parsed.hostname.toLowerCase();
    if (host === '169.254.169.254' || host === 'metadata.google.internal') {
      return { ok: false, error: 'Cloud metadata addresses are blocked.' };
    }
    return { ok: true, url: parsed.toString() };
  } catch {
    return { ok: false, error: 'Invalid web URL.' };
  }
}

function sanitizeTabUrlForSnapshot(rawUrl) {
  if (!rawUrl) return '';
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      // Never send internal extension tokens or query strings from chrome:// pages
      return `${parsed.protocol}//`;
    }
    // Strip obvious secret-like query parameters before reporting tab snapshots
    const secretParams = ['token', 'access_token', 'id_token', 'code', 'api_key', 'apikey', 'secret', 'password', 'session'];
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (secretParams.includes(key.toLowerCase())) {
        parsed.searchParams.set(key, '[redacted]');
      }
    }
    return parsed.toString().slice(0, 2000);
  } catch {
    return '';
  }
}

function toTabSnapshot(tab) {
  return {
    id: tab.id,
    windowId: tab.windowId,
    title: String(tab.title || '').slice(0, 400),
    url: sanitizeTabUrlForSnapshot(tab.url || tab.pendingUrl || ''),
    active: Boolean(tab.active),
    pinned: Boolean(tab.pinned),
    status: tab.status || 'complete',
    favIconUrl:
      tab.favIconUrl && /^https?:/i.test(tab.favIconUrl)
        ? tab.favIconUrl.slice(0, 1000)
        : '',
  };
}

async function getTabSnapshots() {
  const tabs = await chrome.tabs.query({});
  const snapshots = tabs
    .filter((t) => typeof t.id === 'number')
    .slice(0, 100)
    .map(toTabSnapshot);
  const activeTabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  const activeTab = activeTabs[0] && typeof activeTabs[0].id === 'number'
    ? toTabSnapshot(activeTabs[0])
    : snapshots.find((t) => t.active) || null;
  return { activeTab, openTabs: snapshots };
}

async function getGrantedPermissions() {
  try {
    const perms = await chrome.permissions.getAll();
    return [...(perms.permissions || []), ...(perms.origins || [])].slice(0, 30);
  } catch {
    return [];
  }
}

function getBrowserVersion() {
  const match = navigator.userAgent.match(/Chrome\/([\d.]+)/);
  return match ? match[1] : '';
}

async function getStoredAuth() {
  const data = await chrome.storage.local.get([
    STORAGE_KEYS.token,
    STORAGE_KEYS.serverUrl,
    STORAGE_KEYS.deviceLabel,
    STORAGE_KEYS.expiresAt,
  ]);
  return {
    token: data[STORAGE_KEYS.token] || '',
    serverUrl: normalizeServerUrl(data[STORAGE_KEYS.serverUrl] || DEFAULT_SERVER_URL),
    deviceLabel: data[STORAGE_KEYS.deviceLabel] || 'Chrome Desktop',
    expiresAt: data[STORAGE_KEYS.expiresAt] || '',
  };
}

async function clearStoredAuth(reason) {
  await chrome.storage.local.remove([
    STORAGE_KEYS.token,
    STORAGE_KEYS.expiresAt,
    STORAGE_KEYS.pendingApprovals,
  ]);
  if (reason) {
    await chrome.storage.local.set({ [STORAGE_KEYS.lastError]: reason });
  }
  stopFastPolling();
}

async function apiFetch(serverUrl, token, path, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };
  const res = await fetch(`${serverUrl}${path}`, {
    ...options,
    headers,
  });
  let json = {};
  try {
    json = await res.json();
  } catch {
    json = {};
  }
  if (res.status === 401 && token) {
    await clearStoredAuth(json.error || 'Connection expired or revoked. Please pair again.');
  }
  return { ok: res.ok, status: res.status, data: json };
}

async function sendHeartbeat() {
  const { token, serverUrl } = await getStoredAuth();
  if (!token) return { ok: false, error: 'Not paired.' };

  const [{ activeTab, openTabs }, grantedPermissions] = await Promise.all([
    getTabSnapshots(),
    getGrantedPermissions(),
  ]);

  const res = await apiFetch(serverUrl, token, '/api/browser/extension/heartbeat', {
    method: 'POST',
    body: JSON.stringify({
      browser_version: getBrowserVersion(),
      extension_version: chrome.runtime.getManifest().version,
      granted_permissions: grantedPermissions,
      active_tab: activeTab,
      open_tabs: openTabs,
    }),
  });

  if (res.ok) {
    await chrome.storage.local.set({
      [STORAGE_KEYS.lastSyncAt]: new Date().toISOString(),
      [STORAGE_KEYS.lastError]: '',
    });
  } else {
    await chrome.storage.local.set({
      [STORAGE_KEYS.lastError]: res.data?.error || `Sync failed (HTTP ${res.status}).`,
    });
  }
  return res;
}

async function getActiveTabOrThrow() {
  const active = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (active[0] && typeof active[0].id === 'number') return active[0];
  const fallback = await chrome.tabs.query({ active: true });
  if (fallback[0] && typeof fallback[0].id === 'number') return fallback[0];
  throw new Error('No active Chrome tab found.');
}

async function injectPageAction(tab, command) {
  const url = tab.url || '';
  if (!/^https?:/i.test(url)) {
    throw new Error('Chrome does not allow inspecting or interacting with internal browser pages (like chrome:// or the Web Store).');
  }
  const results = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: runGenicPageAction,
    args: [command],
  });
  const outcome = results?.[0]?.result;
  if (!outcome) {
    throw new Error('Page script did not return a result. Make sure site access is granted.');
  }
  if (outcome.ok === false) {
    throw new Error(outcome.error || 'Page action failed.');
  }
  return outcome;
}

async function executeAction(action) {
  const type = action.action_type;
  const payload = action.payload_json || {};

  if (type === 'get_open_tabs') {
    const snap = await getTabSnapshots();
    return { tabs: snap.openTabs, activeTab: snap.activeTab, count: snap.openTabs.length };
  }

  if (type === 'get_current_tab') {
    const snap = await getTabSnapshots();
    return { activeTab: snap.activeTab };
  }

  if (type === 'open_new_tab') {
    const check = validateSafeClientUrl(payload.url);
    if (!check.ok) throw new Error(check.error);
    const tab = await chrome.tabs.create({ url: check.url, active: payload.active !== false });
    return { tabId: tab.id, url: check.url, active: Boolean(tab.active) };
  }

  if (type === 'navigate_to_url') {
    const check = validateSafeClientUrl(payload.url);
    if (!check.ok) throw new Error(check.error);
    const targetId = typeof payload.tabId === 'number' ? payload.tabId : (await getActiveTabOrThrow()).id;
    const tab = await chrome.tabs.update(targetId, { url: check.url });
    return { tabId: tab.id, url: check.url, title: tab.title || '' };
  }

  if (type === 'search_google') {
    const query = String(payload.query || '').trim();
    const targetUrl =
      payload.url && validateSafeClientUrl(payload.url).ok
        ? validateSafeClientUrl(payload.url).url
        : `https://www.google.com/search?q=${encodeURIComponent(query)}`;
    if (payload.newTab === false) {
      const tab = await getActiveTabOrThrow();
      const updated = await chrome.tabs.update(tab.id, { url: targetUrl });
      return { tabId: updated.id, query, url: targetUrl };
    }
    const created = await chrome.tabs.create({ url: targetUrl, active: true });
    return { tabId: created.id, query, url: targetUrl };
  }

  if (type === 'switch_to_tab') {
    let tabId = typeof payload.tabId === 'number' ? payload.tabId : null;
    if (tabId === null && payload.match) {
      const needle = String(payload.match).toLowerCase();
      const all = await chrome.tabs.query({});
      const found =
        all.find((t) => (t.title || '').toLowerCase().includes(needle)) ||
        all.find((t) => (t.url || '').toLowerCase().includes(needle));
      if (!found || typeof found.id !== 'number') {
        throw new Error(`No open Chrome tab matched "${payload.match}".`);
      }
      tabId = found.id;
    }
    if (tabId === null) throw new Error('Tab ID is required to switch tabs.');
    const tab = await chrome.tabs.update(tabId, { active: true });
    if (typeof tab.windowId === 'number') {
      await chrome.windows.update(tab.windowId, { focused: true });
    }
    return { tabId: tab.id, title: tab.title || '', url: sanitizeTabUrlForSnapshot(tab.url || '') };
  }

  if (type === 'close_tab') {
    const targetId = typeof payload.tabId === 'number' ? payload.tabId : (await getActiveTabOrThrow()).id;
    await chrome.tabs.remove(targetId);
    return { closedTabId: targetId };
  }

  if (type === 'reload_tab') {
    const targetId = typeof payload.tabId === 'number' ? payload.tabId : (await getActiveTabOrThrow()).id;
    await chrome.tabs.reload(targetId);
    return { reloadedTabId: targetId };
  }

  if (type === 'go_back') {
    const tab = await getActiveTabOrThrow();
    await chrome.tabs.goBack(tab.id);
    return { tabId: tab.id, direction: 'back' };
  }

  if (type === 'go_forward') {
    const tab = await getActiveTabOrThrow();
    await chrome.tabs.goForward(tab.id);
    return { tabId: tab.id, direction: 'forward' };
  }

  if (
    type === 'inspect_page' ||
    type === 'scroll_page' ||
    type === 'click_element' ||
    type === 'interact_page' ||
    type === 'submit_form'
  ) {
    const tab = await getActiveTabOrThrow();
    return injectPageAction(tab, { actionType: type, payload });
  }

  throw new Error(`Action type "${type}" is not supported by this extension version.`);
}

async function reportActionResult(serverUrl, token, actionId, ok, result, error) {
  const { activeTab, openTabs } = await getTabSnapshots();
  await apiFetch(serverUrl, token, '/api/browser/extension/results', {
    method: 'POST',
    body: JSON.stringify({
      action_id: actionId,
      ok,
      ...(ok ? { result } : { error }),
      active_tab: activeTab,
      open_tabs: openTabs,
    }),
  });
}

async function pollOnce() {
  if (isPolling || isProcessing) return;
  const { token, serverUrl } = await getStoredAuth();
  if (!token) {
    stopFastPolling();
    return;
  }

  isPolling = true;
  try {
    const res = await apiFetch(serverUrl, token, '/api/browser/extension/poll', {
      method: 'GET',
    });
    if (!res.ok) {
      if (res.status !== 401) {
        await chrome.storage.local.set({
          [STORAGE_KEYS.lastError]: res.data?.error || `Poll error (HTTP ${res.status}).`,
        });
      }
      return;
    }

    const pendingApprovals = Array.isArray(res.data.pendingApprovals) ? res.data.pendingApprovals : [];
    const extensionEnabled = res.data.extensionEnabled !== false;
    await chrome.storage.local.set({
      [STORAGE_KEYS.lastSyncAt]: new Date().toISOString(),
      [STORAGE_KEYS.lastError]: '',
      [STORAGE_KEYS.pendingApprovals]: pendingApprovals,
      [STORAGE_KEYS.extensionEnabled]: extensionEnabled,
    });

    const actions = Array.isArray(res.data.actions) ? res.data.actions : [];
    if (actions.length > 0) {
      isProcessing = true;
      for (const action of actions) {
        if (!extensionEnabled) {
          await reportActionResult(
            serverUrl,
            token,
            action.id,
            false,
            null,
            'Browser automation is disabled in GENIC privacy settings.'
          );
          continue;
        }
        try {
          const result = await executeAction(action);
          await reportActionResult(serverUrl, token, action.id, true, result, null);
        } catch (err) {
          await reportActionResult(
            serverUrl,
            token,
            action.id,
            false,
            null,
            err instanceof Error ? err.message : 'Action execution failed in Chrome.'
          );
        }
      }
      isProcessing = false;
    }
  } catch (err) {
    await chrome.storage.local.set({
      [STORAGE_KEYS.lastError]: err instanceof Error ? err.message : 'Network error connecting to GENIC.',
    });
  } finally {
    isPolling = false;
    isProcessing = false;
  }
}

function startFastPolling() {
  if (activePollTimer) return;
  activePollTimer = setInterval(() => {
    pollOnce().catch(() => {});
  }, 2500);
}

function stopFastPolling() {
  if (activePollTimer) {
    clearInterval(activePollTimer);
    activePollTimer = null;
  }
}

async function ensureAlarmAndPolling() {
  chrome.alarms.create(ALARM_NAME, { periodInMinutes: 0.5 });
  const { token } = await getStoredAuth();
  if (token) {
    startFastPolling();
  }
}

chrome.runtime.onInstalled.addListener(() => {
  ensureAlarmAndPolling().catch(() => {});
});

chrome.runtime.onStartup.addListener(() => {
  ensureAlarmAndPolling().catch(() => {});
  sendHeartbeat().catch(() => {});
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_NAME) {
    ensureAlarmAndPolling().catch(() => {});
    pollOnce().catch(() => {});
    sendHeartbeat().catch(() => {});
  }
});

// Tab change triggers lightweight debounced snapshot sync when paired
let tabSyncTimer = null;
function scheduleTabSync() {
  if (tabSyncTimer) clearTimeout(tabSyncTimer);
  tabSyncTimer = setTimeout(() => {
    sendHeartbeat().catch(() => {});
  }, 800);
}
chrome.tabs.onActivated.addListener(() => scheduleTabSync());
chrome.tabs.onUpdated.addListener((_, changeInfo) => {
  if (changeInfo.status === 'complete' || changeInfo.title) {
    scheduleTabSync();
  }
});
chrome.tabs.onRemoved.addListener(() => scheduleTabSync());

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  (async () => {
    if (message?.type === 'PAIR_EXTENSION') {
      const serverUrl = normalizeServerUrl(message.serverUrl || DEFAULT_SERVER_URL);
      const pairingCode = String(message.pairingCode || '').trim();
      const deviceLabel = String(message.deviceLabel || 'Chrome Desktop').trim() || 'Chrome Desktop';
      const grantedPermissions = await getGrantedPermissions();

      const res = await apiFetch(serverUrl, '', '/api/browser/extension/pair', {
        method: 'POST',
        body: JSON.stringify({
          pairing_code: pairingCode,
          browser_name: 'Chrome',
          browser_version: getBrowserVersion(),
          extension_version: chrome.runtime.getManifest().version,
          device_label: deviceLabel,
          granted_permissions: grantedPermissions,
        }),
      });
      if (!res.ok) {
        sendResponse({ ok: false, error: res.data?.error || 'Pairing failed.' });
        return;
      }

      await chrome.storage.local.set({
        [STORAGE_KEYS.token]: res.data.token,
        [STORAGE_KEYS.serverUrl]: serverUrl,
        [STORAGE_KEYS.deviceLabel]: deviceLabel,
        [STORAGE_KEYS.expiresAt]: res.data.expiresAt,
        [STORAGE_KEYS.lastError]: '',
        [STORAGE_KEYS.lastSyncAt]: new Date().toISOString(),
      });
      await ensureAlarmAndPolling();
      await sendHeartbeat();
      sendResponse({ ok: true, connection: res.data.connection });
      return;
    }

    if (message?.type === 'SYNC_NOW') {
      const hb = await sendHeartbeat();
      await pollOnce();
      sendResponse({ ok: hb.ok, error: hb.ok ? '' : hb.data?.error || 'Sync failed.' });
      return;
    }

    if (message?.type === 'INSPECT_ACTIVE_TAB') {
      try {
        const tab = await getActiveTabOrThrow();
        const data = await injectPageAction(tab, { actionType: 'inspect_page', payload: { maxChars: 1200 } });
        sendResponse({ ok: true, data });
      } catch (err) {
        sendResponse({ ok: false, error: err instanceof Error ? err.message : 'Unable to inspect active tab.' });
      }
      return;
    }

    if (message?.type === 'APPROVE_ACTION') {
      const { token, serverUrl } = await getStoredAuth();
      if (!token) {
        sendResponse({ ok: false, error: 'Not paired.' });
        return;
      }
      const res = await apiFetch(
        serverUrl,
        token,
        `/api/browser/extension/approvals/${encodeURIComponent(message.actionId)}/approve`,
        { method: 'POST' }
      );
      if (res.ok) await pollOnce();
      sendResponse({ ok: res.ok, error: res.data?.error });
      return;
    }

    if (message?.type === 'CANCEL_ACTION') {
      const { token, serverUrl } = await getStoredAuth();
      if (!token) {
        sendResponse({ ok: false, error: 'Not paired.' });
        return;
      }
      const res = await apiFetch(
        serverUrl,
        token,
        `/api/browser/extension/approvals/${encodeURIComponent(message.actionId)}/cancel`,
        { method: 'POST' }
      );
      if (res.ok) await pollOnce();
      sendResponse({ ok: res.ok, error: res.data?.error });
      return;
    }

    if (message?.type === 'DISCONNECT') {
      const { token, serverUrl } = await getStoredAuth();
      if (token) {
        await apiFetch(serverUrl, token, '/api/browser/extension/disconnect', { method: 'POST' }).catch(() => {});
      }
      await clearStoredAuth('');
      sendResponse({ ok: true });
      return;
    }

    if (message?.type === 'GET_POPUP_STATE') {
      const auth = await getStoredAuth();
      const extra = await chrome.storage.local.get([
        STORAGE_KEYS.lastSyncAt,
        STORAGE_KEYS.lastError,
        STORAGE_KEYS.pendingApprovals,
        STORAGE_KEYS.extensionEnabled,
      ]);
      const { activeTab, openTabs } = await getTabSnapshots().catch(() => ({ activeTab: null, openTabs: [] }));
      const hasAllSites = await chrome.permissions
        .contains({ origins: ['https://*/*', 'http://*/*'] })
        .catch(() => false);
      sendResponse({
        ok: true,
        paired: Boolean(auth.token),
        serverUrl: auth.serverUrl,
        deviceLabel: auth.deviceLabel,
        expiresAt: auth.expiresAt,
        lastSyncAt: extra[STORAGE_KEYS.lastSyncAt] || '',
        lastError: extra[STORAGE_KEYS.lastError] || '',
        extensionEnabled: extra[STORAGE_KEYS.extensionEnabled] !== false,
        pendingApprovals: Array.isArray(extra[STORAGE_KEYS.pendingApprovals])
          ? extra[STORAGE_KEYS.pendingApprovals]
          : [],
        activeTab,
        openTabsCount: openTabs.length,
        hasAllSitesPermission: hasAllSites,
      });
      return;
    }

    sendResponse({ ok: false, error: 'Unknown message.' });
  })();
  return true;
});

ensureAlarmAndPolling().catch(() => {});
