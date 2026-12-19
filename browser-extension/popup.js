const el = (id) => document.getElementById(id);

let currentServerUrl = 'https://genic.vercel.app';

function showAlert(message, isOk = false) {
  const box = el('alertBox');
  if (!message) {
    box.classList.add('hidden');
    box.textContent = '';
    return;
  }
  box.textContent = message;
  box.classList.toggle('alert-ok', isOk);
  box.classList.remove('hidden');
}

function sendMsg(msg) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(msg, (response) => {
      if (chrome.runtime.lastError) {
        resolve({ ok: false, error: chrome.runtime.lastError.message });
      } else {
        resolve(response || { ok: false, error: 'No response from background worker.' });
      }
    });
  });
}

function formatTime(iso) {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function renderApprovals(list) {
  const section = el('approvalsSection');
  const container = el('approvalsList');
  container.textContent = '';

  if (!list || list.length === 0) {
    section.classList.add('hidden');
    return;
  }

  section.classList.remove('hidden');
  el('approvalsCount').textContent = String(list.length);

  for (const item of list) {
    const card = document.createElement('div');
    card.className = 'approval-item';

    const title = document.createElement('div');
    title.className = 'approval-title';
    title.textContent = item.summary || item.action_type;
    card.appendChild(title);

    if (item.target_url) {
      const meta = document.createElement('div');
      meta.className = 'approval-meta';
      meta.textContent = item.target_url;
      card.appendChild(meta);
    }

    const btns = document.createElement('div');
    btns.className = 'approval-btns';

    const approveBtn = document.createElement('button');
    approveBtn.className = 'btn btn-primary';
    approveBtn.type = 'button';
    approveBtn.textContent = 'Approve';
    approveBtn.addEventListener('click', async () => {
      approveBtn.disabled = true;
      const res = await sendMsg({ type: 'APPROVE_ACTION', actionId: item.id });
      if (!res.ok) showAlert(res.error || 'Could not approve action.');
      else showAlert('Action approved and queued for execution.', true);
      await refreshState();
    });

    const cancelBtn = document.createElement('button');
    cancelBtn.className = 'btn btn-secondary';
    cancelBtn.type = 'button';
    cancelBtn.textContent = 'Cancel';
    cancelBtn.addEventListener('click', async () => {
      cancelBtn.disabled = true;
      const res = await sendMsg({ type: 'CANCEL_ACTION', actionId: item.id });
      if (!res.ok) showAlert(res.error || 'Could not cancel action.');
      await refreshState();
    });

    btns.appendChild(approveBtn);
    btns.appendChild(cancelBtn);
    card.appendChild(btns);
    container.appendChild(card);
  }
}

async function refreshState() {
  const state = await sendMsg({ type: 'GET_POPUP_STATE' });
  if (!state.ok) {
    showAlert(state.error || 'Unable to load extension state.');
    return;
  }

  currentServerUrl = state.serverUrl || 'https://genic.vercel.app';

  const badge = el('statusBadge');
  badge.classList.remove('badge-online', 'badge-offline', 'badge-paused');

  if (!state.paired) {
    el('pairView').classList.remove('hidden');
    el('connectedView').classList.add('hidden');
    badge.textContent = 'Disconnected';
    badge.classList.add('badge-offline');
    if (state.lastError) showAlert(state.lastError);
    return;
  }

  el('pairView').classList.add('hidden');
  el('connectedView').classList.remove('hidden');

  if (!state.extensionEnabled) {
    badge.textContent = 'Paused';
    badge.classList.add('badge-paused');
  } else {
    badge.textContent = 'Connected';
    badge.classList.add('badge-online');
  }

  el('connectedDevice').textContent = state.deviceLabel || 'Chrome Desktop';
  el('openTabsCount').textContent = String(state.openTabsCount || 0);
  el('lastSyncText').textContent = formatTime(state.lastSyncAt);

  if (state.activeTab) {
    el('activeTabTitle').textContent = state.activeTab.title || 'Untitled tab';
    el('activeTabUrl').textContent = state.activeTab.url || '';
  } else {
    el('activeTabTitle').textContent = 'No active tab';
    el('activeTabUrl').textContent = '';
  }

  const grantBtn = el('grantSitesBtn');
  if (state.hasAllSitesPermission) {
    grantBtn.textContent = 'Granted';
    grantBtn.disabled = true;
  } else {
    grantBtn.textContent = 'Grant';
    grantBtn.disabled = false;
  }

  renderApprovals(state.pendingApprovals);
  if (state.lastError) showAlert(state.lastError);
}

el('serverPreset').addEventListener('change', (e) => {
  const isCustom = e.target.value === 'custom';
  el('customServerWrap').classList.toggle('hidden', !isCustom);
});

el('pairBtn').addEventListener('click', async () => {
  showAlert('');
  const preset = el('serverPreset').value;
  const serverUrl =
    preset === 'custom' ? el('customServerInput').value.trim() : preset;
  const pairingCode = el('pairingCodeInput').value.trim();
  const deviceLabel = el('deviceLabelInput').value.trim() || 'Chrome Desktop';

  if (!pairingCode) {
    showAlert('Enter the pairing code generated in GENIC Browser Control.');
    return;
  }

  try {
    const origin = new URL(serverUrl).origin;
    const isDefaultOrigin =
      origin === 'https://genic.vercel.app' || origin === 'http://localhost:3000';
    if (!isDefaultOrigin) {
      const granted = await chrome.permissions.request({
        origins: [`${origin}/*`],
      });
      if (!granted) {
        showAlert('Host permission is required to communicate with that custom GENIC server URL.');
        return;
      }
    }
  } catch {
    showAlert('Please enter a valid https:// or http:// server origin.');
    return;
  }

  const btn = el('pairBtn');
  btn.disabled = true;
  btn.textContent = 'Connecting...';
  const res = await sendMsg({
    type: 'PAIR_EXTENSION',
    serverUrl,
    pairingCode,
    deviceLabel,
  });
  btn.disabled = false;
  btn.textContent = 'Connect to GENIC';

  if (!res.ok) {
    showAlert(res.error || 'Pairing failed. Check your code and try again.');
    return;
  }

  el('pairingCodeInput').value = '';
  showAlert('Chrome is now connected to GENIC.', true);
  await refreshState();
});

el('syncBtn').addEventListener('click', async () => {
  const btn = el('syncBtn');
  btn.disabled = true;
  const res = await sendMsg({ type: 'SYNC_NOW' });
  btn.disabled = false;
  if (!res.ok) showAlert(res.error || 'Sync failed.');
  else showAlert('Tab snapshot synced with GENIC.', true);
  await refreshState();
});

el('inspectBtn').addEventListener('click', async () => {
  const btn = el('inspectBtn');
  btn.disabled = true;
  const res = await sendMsg({ type: 'INSPECT_ACTIVE_TAB' });
  btn.disabled = false;
  if (!res.ok) {
    showAlert(res.error || 'Unable to inspect this tab.');
    return;
  }
  const preview = el('inspectPreview');
  preview.classList.remove('hidden');
  el('inspectSummary').textContent =
    `${res.data.title || 'Untitled'} — ${res.data.headings?.length || 0} headings, ` +
    `${res.data.buttons?.length || 0} buttons, ${res.data.formFields?.length || 0} safe fields` +
    (res.data.captchaDetected ? ' (CAPTCHA detected).' : '.');
});

el('grantSitesBtn').addEventListener('click', async () => {
  const granted = await chrome.permissions.request({
    origins: ['https://*/*', 'http://*/*'],
  });
  if (granted) {
    showAlert('All-site inspection permission granted.', true);
    await sendMsg({ type: 'SYNC_NOW' });
  } else {
    showAlert('Site permission was not granted. Active-tab controls still work.');
  }
  await refreshState();
});

el('openGenicBtn').addEventListener('click', () => {
  chrome.tabs.create({ url: `${currentServerUrl}/app/browser` });
});

el('disconnectBtn').addEventListener('click', async () => {
  await sendMsg({ type: 'DISCONNECT' });
  el('inspectPreview').classList.add('hidden');
  showAlert('Disconnected from GENIC.', true);
  await refreshState();
});

refreshState();
