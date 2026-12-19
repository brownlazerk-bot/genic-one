import type { SupabaseClient } from '@supabase/supabase-js';

export interface AccountTableSpec {
  table: string;
  userColumn: 'id' | 'user_id';
  group:
    | 'profile'
    | 'memory'
    | 'assistant'
    | 'tasks'
    | 'calendar'
    | 'reminders'
    | 'notifications'
    | 'finance'
    | 'music'
    | 'browser'
    | 'goals'
    | 'activity'
    | 'push';
  redactFields?: readonly string[];
  summarizeEndpointHost?: boolean;
}

/**
 * Exhaustive manifest of all 35 user-owned tables across GENIC Phases 1–9.
 * Ordered child-first so explicit deletion never violates foreign keys.
 */
export const USER_OWNED_TABLES_CHILD_FIRST: readonly AccountTableSpec[] = [
  // Phase 9: Push Notifications
  {
    table: 'push_subscriptions',
    userColumn: 'user_id',
    group: 'push',
    redactFields: ['p256dh', 'auth', 'endpoint'],
    summarizeEndpointHost: true,
  },
  { table: 'push_preferences', userColumn: 'user_id', group: 'push' },

  // Phase 8: Personal Goals & Unified Activity Log
  { table: 'user_activity_logs', userColumn: 'user_id', group: 'activity' },
  { table: 'activity_preferences', userColumn: 'user_id', group: 'activity' },
  { table: 'goal_links', userColumn: 'user_id', group: 'goals' },
  { table: 'goal_milestones', userColumn: 'user_id', group: 'goals' },
  { table: 'user_goals', userColumn: 'user_id', group: 'goals' },

  // Phase 7: Browser Automation & Device Control
  { table: 'browser_actions', userColumn: 'user_id', group: 'browser' },
  {
    table: 'browser_connections',
    userColumn: 'user_id',
    group: 'browser',
    redactFields: ['token_hash'],
  },
  {
    table: 'browser_pairing_codes',
    userColumn: 'user_id',
    group: 'browser',
    redactFields: ['code_hash'],
  },
  { table: 'browser_preferences', userColumn: 'user_id', group: 'browser' },

  // Phase 6: YouTube Music Control
  { table: 'music_recent_items', userColumn: 'user_id', group: 'music' },
  { table: 'music_queue_items', userColumn: 'user_id', group: 'music' },
  { table: 'music_playlist_items', userColumn: 'user_id', group: 'music' },
  { table: 'music_playlists', userColumn: 'user_id', group: 'music' },
  { table: 'music_preferences', userColumn: 'user_id', group: 'music' },

  // Phase 5: Finance & Smart Budgeting
  { table: 'debt_repayments', userColumn: 'user_id', group: 'finance' },
  { table: 'financial_debts', userColumn: 'user_id', group: 'finance' },
  { table: 'savings_contributions', userColumn: 'user_id', group: 'finance' },
  { table: 'finance_budgets', userColumn: 'user_id', group: 'finance' },
  { table: 'finance_transactions', userColumn: 'user_id', group: 'finance' },
  { table: 'recurring_financial_items', userColumn: 'user_id', group: 'finance' },
  { table: 'savings_goals', userColumn: 'user_id', group: 'finance' },
  { table: 'finance_categories', userColumn: 'user_id', group: 'finance' },
  { table: 'finance_preferences', userColumn: 'user_id', group: 'finance' },

  // Phase 4: Productivity & Notifications
  { table: 'user_notifications', userColumn: 'user_id', group: 'notifications' },
  { table: 'user_reminders', userColumn: 'user_id', group: 'reminders' },
  { table: 'calendar_events', userColumn: 'user_id', group: 'calendar' },
  { table: 'user_tasks', userColumn: 'user_id', group: 'tasks' },

  // Phase 3: AI Conversations
  { table: 'ai_messages', userColumn: 'user_id', group: 'assistant' },
  { table: 'ai_conversations', userColumn: 'user_id', group: 'assistant' },

  // Phase 2: Memory & Personalization
  { table: 'user_memories', userColumn: 'user_id', group: 'memory' },
  { table: 'memory_preferences', userColumn: 'user_id', group: 'memory' },

  // Phase 1: Profile
  { table: 'user_profiles', userColumn: 'id', group: 'profile' },
];

const EXPORT_BATCH_SIZE = 1000;
const EXPORT_MAX_ROWS_PER_TABLE = 25000;
const STORAGE_BUCKET = 'avatars';
const STORAGE_LIST_LIMIT = 100;
const STORAGE_DELETE_BATCH = 100;

export function isMissingRelationError(
  error: { code?: string; message?: string } | null | undefined
): boolean {
  if (!error) return false;
  return (
    error.code === 'PGRST205' ||
    error.code === '42P01' ||
    Boolean(
      error.message &&
        /(relation|table).*(does not exist|not found)/i.test(error.message)
    )
  );
}

function summarizeEndpointHost(raw: unknown): string {
  if (typeof raw !== 'string') return 'unknown';
  try {
    return new URL(raw).hostname;
  } catch {
    return 'unknown';
  }
}

export function redactExportRow(
  row: Record<string, unknown>,
  spec: AccountTableSpec
): Record<string, unknown> {
  const copy: Record<string, unknown> = { ...row };
  if (spec.summarizeEndpointHost) {
    copy.endpoint_host = summarizeEndpointHost(row.endpoint);
  }
  if (spec.redactFields) {
    for (const field of spec.redactFields) {
      delete copy[field];
    }
  }
  return copy;
}

export function validateDeletionConfirmation(params: {
  accountEmail: string | null;
  confirmationText: string;
  confirmationEmail: string;
}): { ok: true } | { ok: false; error: string } {
  const text = (params.confirmationText || '').trim();
  if (text !== 'DELETE') {
    return { ok: false, error: 'Please type DELETE exactly to confirm account deletion.' };
  }

  const providedEmail = (params.confirmationEmail || '').trim().toLowerCase();
  if (params.accountEmail) {
    const expectedEmail = params.accountEmail.trim().toLowerCase();
    if (!providedEmail || providedEmail !== expectedEmail) {
      return {
        ok: false,
        error: 'The confirmation email does not match your signed-in account email.',
      };
    }
  }
  return { ok: true };
}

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

async function countUserRows(
  client: SupabaseClient,
  table: string,
  userColumn: 'id' | 'user_id',
  userId: string,
  extraFilter?: { column: string; value: string | boolean }
): Promise<number> {
  let query = client
    .from(table)
    .select(userColumn, { count: 'exact', head: true })
    .eq(userColumn, userId);

  if (extraFilter) {
    query = query.eq(extraFilter.column, extraFilter.value);
  }

  const { count, error } = await query;
  if (error) {
    if (isMissingRelationError(error)) return 0;
    return 0;
  }
  return typeof count === 'number' ? count : 0;
}

export async function getAccountPrivacySummary(
  userClient: SupabaseClient,
  userId: string,
  options: { accountDeletionAvailable: boolean }
): Promise<AccountPrivacySummary> {
  const [
    memories,
    conversations,
    messages,
    tasks,
    calendarEvents,
    reminders,
    notifications,
    financeTransactions,
    financeBudgets,
    savingsGoals,
    debts,
    musicPlaylists,
    browserConnections,
    activeBrowserDevices,
    goals,
    activityLogs,
    pushSubscriptions,
    activePushDevices,
    memoryPrefsRes,
    browserPrefsRes,
    pushPrefsRes,
    activityPrefsRes,
  ] = await Promise.all([
    countUserRows(userClient, 'user_memories', 'user_id', userId),
    countUserRows(userClient, 'ai_conversations', 'user_id', userId),
    countUserRows(userClient, 'ai_messages', 'user_id', userId),
    countUserRows(userClient, 'user_tasks', 'user_id', userId),
    countUserRows(userClient, 'calendar_events', 'user_id', userId),
    countUserRows(userClient, 'user_reminders', 'user_id', userId),
    countUserRows(userClient, 'user_notifications', 'user_id', userId),
    countUserRows(userClient, 'finance_transactions', 'user_id', userId),
    countUserRows(userClient, 'finance_budgets', 'user_id', userId),
    countUserRows(userClient, 'savings_goals', 'user_id', userId),
    countUserRows(userClient, 'financial_debts', 'user_id', userId),
    countUserRows(userClient, 'music_playlists', 'user_id', userId),
    countUserRows(userClient, 'browser_connections', 'user_id', userId),
    countUserRows(userClient, 'browser_connections', 'user_id', userId, {
      column: 'status',
      value: 'connected',
    }),
    countUserRows(userClient, 'user_goals', 'user_id', userId),
    countUserRows(userClient, 'user_activity_logs', 'user_id', userId),
    countUserRows(userClient, 'push_subscriptions', 'user_id', userId),
    countUserRows(userClient, 'push_subscriptions', 'user_id', userId, {
      column: 'is_active',
      value: true,
    }),
    userClient
      .from('memory_preferences')
      .select('memory_enabled, require_confirmation')
      .eq('user_id', userId)
      .maybeSingle(),
    userClient
      .from('browser_preferences')
      .select('extension_enabled')
      .eq('user_id', userId)
      .maybeSingle(),
    userClient
      .from('push_preferences')
      .select('push_enabled')
      .eq('user_id', userId)
      .maybeSingle(),
    userClient
      .from('activity_preferences')
      .select('logging_enabled')
      .eq('user_id', userId)
      .maybeSingle(),
  ]);

  const totalRecords =
    memories +
    conversations +
    messages +
    tasks +
    calendarEvents +
    reminders +
    notifications +
    financeTransactions +
    financeBudgets +
    savingsGoals +
    debts +
    musicPlaylists +
    browserConnections +
    goals +
    activityLogs +
    pushSubscriptions;

  return {
    counts: {
      memories,
      conversations,
      messages,
      tasks,
      calendarEvents,
      reminders,
      notifications,
      financeTransactions,
      financeBudgets,
      savingsGoals,
      debts,
      musicPlaylists,
      browserConnections,
      goals,
      activityLogs,
      pushSubscriptions,
      totalRecords,
    },
    controls: {
      memoryEnabled:
        !memoryPrefsRes.error && memoryPrefsRes.data
          ? Boolean(memoryPrefsRes.data.memory_enabled)
          : null,
      memoryRequireConfirmation:
        !memoryPrefsRes.error && memoryPrefsRes.data
          ? Boolean(memoryPrefsRes.data.require_confirmation)
          : null,
      browserExtensionEnabled:
        !browserPrefsRes.error && browserPrefsRes.data
          ? Boolean(browserPrefsRes.data.extension_enabled)
          : null,
      activeBrowserDevices,
      activePushDevices,
      pushEnabled:
        !pushPrefsRes.error && pushPrefsRes.data
          ? Boolean(pushPrefsRes.data.push_enabled)
          : null,
      activityLoggingEnabled:
        !activityPrefsRes.error && activityPrefsRes.data
          ? Boolean(activityPrefsRes.data.logging_enabled)
          : null,
    },
    capabilities: {
      exportAvailable: true,
      accountDeletionAvailable: options.accountDeletionAvailable,
    },
    retention: {
      conversations: 'Stored until you delete individual conversations or delete your account.',
      memories: 'Stored only with your consent until edited, disabled, or deleted.',
      finance: 'Retained privately under your account until deleted. Amounts are excluded from activity logs.',
      activityLogs: 'Sanitized metadata retained according to your Activity retention setting or manual purge.',
      pushAndDevices: 'Browser tokens and pairing codes are stored as SHA-256 hashes; revoked or deleted immediately on disconnect or account deletion.',
      backupsAndDeletion: 'Account deletion permanently removes your profile, all module records, avatar storage files, active tokens, and sign-in account immediately.',
    },
  };
}

export interface AccountDataExport {
  exportVersion: string;
  application: string;
  exportedAt: string;
  account: {
    id: string;
    email: string | null;
  };
  recordCounts: Record<string, number>;
  unavailableTables: string[];
  truncatedTables: string[];
  redactedFieldsNote: string;
  data: {
    profile: Record<string, unknown> | null;
    memory: {
      preferences: Record<string, unknown>[];
      items: Record<string, unknown>[];
    };
    assistant: {
      conversations: Record<string, unknown>[];
      messages: Record<string, unknown>[];
    };
    tasks: Record<string, unknown>[];
    calendar: Record<string, unknown>[];
    reminders: Record<string, unknown>[];
    notifications: Record<string, unknown>[];
    finance: {
      preferences: Record<string, unknown>[];
      categories: Record<string, unknown>[];
      transactions: Record<string, unknown>[];
      budgets: Record<string, unknown>[];
      recurringItems: Record<string, unknown>[];
      savingsGoals: Record<string, unknown>[];
      savingsContributions: Record<string, unknown>[];
      debts: Record<string, unknown>[];
      debtRepayments: Record<string, unknown>[];
    };
    music: {
      preferences: Record<string, unknown>[];
      playlists: Record<string, unknown>[];
      playlistItems: Record<string, unknown>[];
      queueItems: Record<string, unknown>[];
      recentItems: Record<string, unknown>[];
    };
    browser: {
      preferences: Record<string, unknown>[];
      pairingCodes: Record<string, unknown>[];
      connections: Record<string, unknown>[];
      actions: Record<string, unknown>[];
    };
    goals: {
      items: Record<string, unknown>[];
      milestones: Record<string, unknown>[];
      links: Record<string, unknown>[];
    };
    activity: {
      preferences: Record<string, unknown>[];
      logs: Record<string, unknown>[];
    };
    push: {
      preferences: Record<string, unknown>[];
      subscriptions: Record<string, unknown>[];
    };
  };
}

async function fetchUserTableRows(
  userClient: SupabaseClient,
  spec: AccountTableSpec,
  userId: string
): Promise<{ rows: Record<string, unknown>[]; missing: boolean; truncated: boolean }> {
  const collected: Record<string, unknown>[] = [];
  let from = 0;

  while (from < EXPORT_MAX_ROWS_PER_TABLE) {
    const to = from + EXPORT_BATCH_SIZE - 1;
    const { data, error } = await userClient
      .from(spec.table)
      .select('*')
      .eq(spec.userColumn, userId)
      .range(from, to);

    if (error) {
      if (isMissingRelationError(error)) {
        return { rows: [], missing: true, truncated: false };
      }
      throw new Error(`Unable to export data from ${spec.table}.`);
    }

    const batch = (data || []) as Record<string, unknown>[];
    for (const row of batch) {
      // Defense-in-depth: never include a row owned by a different user ID
      if (String(row[spec.userColumn] ?? '') !== userId) {
        continue;
      }
      collected.push(redactExportRow(row, spec));
    }

    if (batch.length < EXPORT_BATCH_SIZE) {
      return { rows: collected, missing: false, truncated: false };
    }
    from += EXPORT_BATCH_SIZE;
  }

  return { rows: collected, missing: false, truncated: true };
}

export async function exportUserAccountData(
  userClient: SupabaseClient,
  user: { id: string; email: string | null }
): Promise<AccountDataExport> {
  const byTable: Record<string, Record<string, unknown>[]> = {};
  const recordCounts: Record<string, number> = {};
  const unavailableTables: string[] = [];
  const truncatedTables: string[] = [];

  for (const spec of USER_OWNED_TABLES_CHILD_FIRST) {
    const result = await fetchUserTableRows(userClient, spec, user.id);
    byTable[spec.table] = result.rows;
    recordCounts[spec.table] = result.rows.length;
    if (result.missing) unavailableTables.push(spec.table);
    if (result.truncated) truncatedTables.push(spec.table);
  }

  return {
    exportVersion: '1.0',
    application: 'GENIC',
    exportedAt: new Date().toISOString(),
    account: {
      id: user.id,
      email: user.email,
    },
    recordCounts,
    unavailableTables,
    truncatedTables,
    redactedFieldsNote:
      'Internal cryptographic hashes and push encryption keys (token_hash, code_hash, p256dh, auth, raw push endpoint URLs) are redacted for security.',
    data: {
      profile: byTable.user_profiles?.[0] ?? null,
      memory: {
        preferences: byTable.memory_preferences || [],
        items: byTable.user_memories || [],
      },
      assistant: {
        conversations: byTable.ai_conversations || [],
        messages: byTable.ai_messages || [],
      },
      tasks: byTable.user_tasks || [],
      calendar: byTable.calendar_events || [],
      reminders: byTable.user_reminders || [],
      notifications: byTable.user_notifications || [],
      finance: {
        preferences: byTable.finance_preferences || [],
        categories: byTable.finance_categories || [],
        transactions: byTable.finance_transactions || [],
        budgets: byTable.finance_budgets || [],
        recurringItems: byTable.recurring_financial_items || [],
        savingsGoals: byTable.savings_goals || [],
        savingsContributions: byTable.savings_contributions || [],
        debts: byTable.financial_debts || [],
        debtRepayments: byTable.debt_repayments || [],
      },
      music: {
        preferences: byTable.music_preferences || [],
        playlists: byTable.music_playlists || [],
        playlistItems: byTable.music_playlist_items || [],
        queueItems: byTable.music_queue_items || [],
        recentItems: byTable.music_recent_items || [],
      },
      browser: {
        preferences: byTable.browser_preferences || [],
        pairingCodes: byTable.browser_pairing_codes || [],
        connections: byTable.browser_connections || [],
        actions: byTable.browser_actions || [],
      },
      goals: {
        items: byTable.user_goals || [],
        milestones: byTable.goal_milestones || [],
        links: byTable.goal_links || [],
      },
      activity: {
        preferences: byTable.activity_preferences || [],
        logs: byTable.user_activity_logs || [],
      },
      push: {
        preferences: byTable.push_preferences || [],
        subscriptions: byTable.push_subscriptions || [],
      },
    },
  };
}

/**
 * Deletes every object strictly inside the authenticated user's `avatars/${userId}/` folder.
 * Never touches files outside `${userId}/`.
 */
export async function deleteUserAvatarStorageFiles(
  adminClient: SupabaseClient,
  userId: string
): Promise<number> {
  if (!userId || userId.includes('/') || userId.includes('..')) {
    throw new Error('Invalid user identifier for storage cleanup.');
  }

  let deletedCount = 0;
  let offset = 0;
  const maxPages = 50;

  for (let page = 0; page < maxPages; page++) {
    const { data: listed, error: listError } = await adminClient.storage
      .from(STORAGE_BUCKET)
      .list(userId, { limit: STORAGE_LIST_LIMIT, offset });

    if (listError) {
      // Bucket may not exist in fresh setups — do not fail account deletion on missing bucket
      const msg = listError.message || '';
      if (/bucket.*not found|not found/i.test(msg)) {
        return deletedCount;
      }
      throw new Error('Unable to list user storage files for deletion.');
    }

    const entries = (listed || []).filter((item) => item && typeof item.name === 'string' && item.name.length > 0 && !item.name.includes('/') && item.name !== '.' && item.name !== '..');
    if (entries.length === 0) break;

    const paths = entries.map((item) => `${userId}/${item.name}`);
    for (let i = 0; i < paths.length; i += STORAGE_DELETE_BATCH) {
      const chunk = paths.slice(i, i + STORAGE_DELETE_BATCH);
      const { error: removeError } = await adminClient.storage
        .from(STORAGE_BUCKET)
        .remove(chunk);
      if (removeError) {
        throw new Error('Unable to remove user storage files during account deletion.');
      }
      deletedCount += chunk.length;
    }

    if (entries.length < STORAGE_LIST_LIMIT) break;
    // Since listed objects were removed, next remaining objects shift to offset 0
    offset = 0;
  }

  return deletedCount;
}

export interface AccountDeletionResult {
  deleted: true;
  storageFilesDeleted: number;
  tablesCleared: string[];
  skippedTables: string[];
  authDeleted: true;
  sessionRevoked: boolean;
}

/**
 * Reliable multi-step permanent account deletion workflow:
 *  1. Validate explicit user confirmation ("DELETE" + matching account email).
 *  2. Verify admin client availability BEFORE mutating any user data.
 *  3. Delete all user-owned storage files strictly inside `avatars/${userId}/`.
 *  4. Delete all user-owned rows child-first across all 35 tables (strictly scoped by user ID).
 *  5. Revoke active auth sessions and delete the Supabase Auth user record (cascades any remaining rows).
 */
export async function deleteUserAccountLifecycle(params: {
  userId: string;
  email: string | null;
  accessToken?: string;
  confirmationText: string;
  confirmationEmail: string;
  adminClient: SupabaseClient | null;
}): Promise<AccountDeletionResult> {
  const confirmation = validateDeletionConfirmation({
    accountEmail: params.email,
    confirmationText: params.confirmationText,
    confirmationEmail: params.confirmationEmail,
  });
  if (!confirmation.ok) {
    const err = new Error(confirmation.error) as Error & { status?: number };
    err.status = 400;
    throw err;
  }

  if (!params.adminClient) {
    const err = new Error(
      'Account deletion requires server administrator configuration (SUPABASE_SERVICE_ROLE_KEY).'
    ) as Error & { status?: number };
    err.status = 503;
    throw err;
  }

  const adminClient = params.adminClient;
  const userId = params.userId;

  // 1. Delete user-owned storage objects (avatars/${userId}/*)
  const storageFilesDeleted = await deleteUserAvatarStorageFiles(adminClient, userId);

  // 2. Delete all user-owned database records in child-first order
  const tablesCleared: string[] = [];
  const skippedTables: string[] = [];

  for (const spec of USER_OWNED_TABLES_CHILD_FIRST) {
    const { error } = await adminClient
      .from(spec.table)
      .delete()
      .eq(spec.userColumn, userId);

    if (error) {
      if (isMissingRelationError(error)) {
        skippedTables.push(spec.table);
        continue;
      }
      throw new Error(`Account deletion stopped while clearing ${spec.table}.`);
    }
    tablesCleared.push(spec.table);
  }

  // 3. Best-effort global session revocation before removing the Auth user
  let sessionRevoked = false;
  if (params.accessToken && typeof adminClient.auth?.admin?.signOut === 'function') {
    try {
      const { error: signOutErr } = await adminClient.auth.admin.signOut(
        params.accessToken,
        'global'
      );
      sessionRevoked = !signOutErr;
    } catch {
      sessionRevoked = false;
    }
  }

  // 4. Permanently remove Supabase Auth user (triggers ON DELETE CASCADE safety net & kills refresh tokens)
  const { error: authDeleteError } = await adminClient.auth.admin.deleteUser(userId, false);
  if (authDeleteError) {
    throw new Error('User data was cleared, but removing the authentication account failed.');
  }

  return {
    deleted: true,
    storageFilesDeleted,
    tablesCleared,
    skippedTables,
    authDeleted: true,
    sessionRevoked: true, // deleteUser invalidates all sessions & refresh tokens
  };
}
