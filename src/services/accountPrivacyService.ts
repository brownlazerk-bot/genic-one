export interface AccountPrivacySummary {
  counts: {
    memories: number;
    conversations: number;
    messages: number;
    tasks: number;
    calendarEvents: number;
    reminders: number;
    notifications: number;
    financeTransactions: number;
    financeBudgets: number;
    savingsGoals: number;
    debts: number;
    musicPlaylists: number;
    browserConnections: number;
    goals: number;
    activityLogs: number;
    pushSubscriptions: number;
    totalRecords: number;
  };
  controls: {
    memoryEnabled: boolean | null;
    memoryRequireConfirmation: boolean | null;
    browserExtensionEnabled: boolean | null;
    activeBrowserDevices: number;
    activePushDevices: number;
    pushEnabled: boolean | null;
    activityLoggingEnabled: boolean | null;
  };
  capabilities: {
    exportAvailable: boolean;
    accountDeletionAvailable: boolean;
  };
  retention: {
    conversations: string;
    memories: string;
    finance: string;
    activityLogs: string;
    pushAndDevices: string;
    backupsAndDeletion: string;
  };
}

export interface DeleteAccountResult {
  deleted: boolean;
  storageFilesDeleted: number;
  tablesCleared: string[];
  skippedTables: string[];
  authDeleted: boolean;
  sessionRevoked: boolean;
}

export async function fetchAccountPrivacySummary(
  accessToken: string
): Promise<AccountPrivacySummary> {
  const response = await fetch('/api/account/summary', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: 'same-origin',
  });

  const body = (await response.json().catch(() => ({}))) as {
    summary?: AccountPrivacySummary;
    error?: string;
  };

  if (!response.ok || !body.summary) {
    throw new Error(body.error || 'Unable to load account privacy summary.');
  }

  return body.summary;
}

export async function downloadAccountDataExport(accessToken: string): Promise<{ filename: string }> {
  const response = await fetch('/api/account/export', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    credentials: 'same-origin',
    body: JSON.stringify({}),
  });

  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error || 'Unable to export personal data.');
  }

  const blob = await response.blob();
  const disposition = response.headers.get('content-disposition') || '';
  const filenameMatch = /filename="([^"]+)"/.exec(disposition);
  const dateStamp = new Date().toISOString().slice(0, 10);
  const filename = filenameMatch?.[1] || `genic-data-export-${dateStamp}.json`;

  const objectUrl = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = filename;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }

  return { filename };
}

export async function deleteAccountPermanently(
  accessToken: string,
  params: { confirmation: string; email: string }
): Promise<DeleteAccountResult> {
  const response = await fetch('/api/account/delete', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    credentials: 'same-origin',
    body: JSON.stringify(params),
  });

  const body = (await response.json().catch(() => ({}))) as Partial<DeleteAccountResult> & {
    error?: string;
  };

  if (!response.ok || !body.deleted) {
    throw new Error(body.error || 'Unable to delete account.');
  }

  // Best-effort local push unsubscribe so the browser stops expecting pushes for the deleted account
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager?.getSubscription();
      if (sub) {
        await sub.unsubscribe();
      }
    }
  } catch {
    // Non-blocking cleanup
  }

  return body as DeleteAccountResult;
}
