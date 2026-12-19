import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  USER_OWNED_TABLES_CHILD_FIRST,
  deleteUserAccountLifecycle,
  deleteUserAvatarStorageFiles,
  exportUserAccountData,
  validateDeletionConfirmation,
} from '../server/services/accountPrivacyService.ts';

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';

function createInMemorySupabase(seed: {
  tables: Record<string, Record<string, unknown>[]>;
  storage?: Record<string, string[]>;
  missingTables?: Set<string>;
  failDeleteTable?: string;
  failAuthDelete?: boolean;
}) {
  const storageState: Record<string, string[]> = {};
  if (seed.storage) {
    for (const [k, v] of Object.entries(seed.storage)) {
      storageState[k] = [...v];
    }
  }
  const tables: Record<string, Record<string, unknown>[]> = {};
  for (const [k, rows] of Object.entries(seed.tables)) {
    tables[k] = rows.map((r) => ({ ...r }));
  }

  const deletedUsers: string[] = [];
  const signedOutTokens: string[] = [];
  const queriedTables: Array<{ table: string; op: string; filterCol?: string; filterVal?: unknown }> = [];

  const client = {
    from(table: string) {
      if (seed.missingTables?.has(table)) {
        const missingErr = { code: 'PGRST205', message: `table public.${table} not found` };
        return {
          select() {
            return {
              eq() {
                return {
                  range: async () => ({ data: null, error: missingErr }),
                  maybeSingle: async () => ({ data: null, error: missingErr }),
                };
              },
            };
          },
          delete() {
            return {
              eq: async () => ({ error: missingErr }),
            };
          },
        };
      }

      return {
        select() {
          return {
            eq(col: string, val: unknown) {
              queriedTables.push({ table, op: 'select', filterCol: col, filterVal: val });
              return {
                range: async (from: number, to: number) => {
                  const rows = (tables[table] || []).filter((r) => r[col] === val);
                  return { data: rows.slice(from, to + 1), error: null };
                },
                maybeSingle: async () => {
                  const rows = (tables[table] || []).filter((r) => r[col] === val);
                  return { data: rows[0] ?? null, error: null };
                },
              };
            },
          };
        },
        delete() {
          return {
            eq: async (col: string, val: unknown) => {
              queriedTables.push({ table, op: 'delete', filterCol: col, filterVal: val });
              if (seed.failDeleteTable === table) {
                return { error: { code: 'XX000', message: 'simulated db failure' } };
              }
              if (tables[table]) {
                tables[table] = tables[table].filter((r) => r[col] !== val);
              }
              return { error: null };
            },
          };
        },
      };
    },
    storage: {
      from() {
        return {
          list: async (prefix: string) => {
            const items = (storageState[prefix] || []).map((name) => ({ name }));
            return { data: items, error: null };
          },
          remove: async (paths: string[]) => {
            for (const p of paths) {
              const slashIdx = p.indexOf('/');
              const prefix = p.slice(0, slashIdx);
              const file = p.slice(slashIdx + 1);
              if (storageState[prefix]) {
                storageState[prefix] = storageState[prefix].filter((f) => f !== file);
              }
            }
            return { data: paths, error: null };
          },
        };
      },
    },
    auth: {
      admin: {
        signOut: async (token: string) => {
          signedOutTokens.push(token);
          return { error: null };
        },
        deleteUser: async (uid: string) => {
          if (seed.failAuthDelete) {
            return { error: { message: 'auth delete failed' } };
          }
          deletedUsers.push(uid);
          return { data: { user: null }, error: null };
        },
      },
    },
  };

  return {
    client: client as unknown as SupabaseClient,
    tables,
    storageState,
    deletedUsers,
    signedOutTokens,
    queriedTables,
  };
}

describe('Account Privacy Lifecycle', () => {
  it('manifest includes every table defined across migrations 001–009 with no duplicates', () => {
    const migDir = path.resolve('supabase/migrations');
    const sqlTables = new Set<string>();
    for (const file of fs.readdirSync(migDir).sort()) {
      if (!file.endsWith('.sql')) continue;
      const sql = fs.readFileSync(path.join(migDir, file), 'utf8');
      for (const m of sql.matchAll(/CREATE TABLE IF NOT EXISTS public\.([a-z0-9_]+)/gi)) {
        sqlTables.add(m[1]);
      }
    }

    const manifestTables = USER_OWNED_TABLES_CHILD_FIRST.map((t) => t.table);
    assert.equal(new Set(manifestTables).size, manifestTables.length, 'No duplicate table entries');
    for (const table of sqlTables) {
      assert.ok(manifestTables.includes(table), `Missing table in privacy manifest: ${table}`);
    }
    assert.equal(manifestTables.length, sqlTables.size);

    // Child tables must precede parent tables for FK-safe deletion order
    const idx = (name: string) => manifestTables.indexOf(name);
    assert.ok(idx('ai_messages') < idx('ai_conversations'));
    assert.ok(idx('goal_milestones') < idx('user_goals'));
    assert.ok(idx('goal_links') < idx('user_goals'));
    assert.ok(idx('music_playlist_items') < idx('music_playlists'));
    assert.ok(idx('debt_repayments') < idx('financial_debts'));
    assert.ok(idx('savings_contributions') < idx('savings_goals'));
    assert.ok(idx('browser_actions') < idx('browser_connections'));
    assert.ok(idx('user_profiles') === manifestTables.length - 1);
  });

  it('validates account deletion confirmation strictly', () => {
    assert.equal(
      validateDeletionConfirmation({
        accountEmail: 'alice@example.com',
        confirmationText: 'DELETE',
        confirmationEmail: 'ALICE@example.com',
      }).ok,
      true
    );

    assert.equal(
      validateDeletionConfirmation({
        accountEmail: 'alice@example.com',
        confirmationText: 'delete',
        confirmationEmail: 'alice@example.com',
      }).ok,
      false
    );

    assert.equal(
      validateDeletionConfirmation({
        accountEmail: 'alice@example.com',
        confirmationText: 'DELETE',
        confirmationEmail: 'bob@example.com',
      }).ok,
      false
    );

    assert.equal(
      validateDeletionConfirmation({
        accountEmail: 'alice@example.com',
        confirmationText: '',
        confirmationEmail: 'alice@example.com',
      }).ok,
      false
    );
  });

  it('exports only the authenticated user data, redacts sensitive hashes/keys, and handles missing tables', async () => {
    const db = createInMemorySupabase({
      tables: {
        user_profiles: [
          { id: USER_A, display_name: 'Alice' },
          { id: USER_B, display_name: 'Bob' },
        ],
        user_memories: [
          { id: 'm1', user_id: USER_A, title: 'Alice note' },
          { id: 'm2', user_id: USER_B, title: 'Bob secret' },
        ],
        finance_transactions: [
          { id: 't1', user_id: USER_A, amount: 100 },
          { id: 't2', user_id: USER_B, amount: 99999 },
        ],
        browser_connections: [
          {
            id: 'bc1',
            user_id: USER_A,
            device_label: 'Alice Chrome',
            token_prefix: 'genic_ext_abc',
            token_hash: 'sha256-super-secret-hash',
          },
          {
            id: 'bc2',
            user_id: USER_B,
            device_label: 'Bob Chrome',
            token_prefix: 'genic_ext_xyz',
            token_hash: 'bob-hash',
          },
        ],
        browser_pairing_codes: [
          {
            id: 'pc1',
            user_id: USER_A,
            device_label: 'Alice Chrome',
            code_hash: 'secret-code-hash',
          },
        ],
        push_subscriptions: [
          {
            id: 'ps1',
            user_id: USER_A,
            endpoint: 'https://fcm.googleapis.com/fcm/send/secret-token-path',
            p256dh: 'secret-p256dh',
            auth: 'secret-auth-key',
            device_label: 'Alice Phone',
          },
        ],
      },
      missingTables: new Set(['music_recent_items']),
    });

    const exported = await exportUserAccountData(db.client, {
      id: USER_A,
      email: 'alice@example.com',
    });

    assert.equal(exported.exportVersion, '1.0');
    assert.equal(exported.application, 'GENIC');
    assert.equal(exported.account.id, USER_A);
    assert.equal((exported.data.profile as Record<string, unknown>)?.display_name, 'Alice');
    assert.equal(exported.data.memory.items.length, 1);
    assert.equal(exported.data.memory.items[0].title, 'Alice note');
    assert.equal(exported.data.finance.transactions.length, 1);
    assert.equal(exported.data.finance.transactions[0].amount, 100);

    // Ensure cryptographic secrets are redacted while safe summaries remain
    const exportedConn = exported.data.browser.connections[0];
    assert.equal('token_hash' in exportedConn, false);
    assert.equal(exportedConn.token_prefix, 'genic_ext_abc');

    const exportedPairing = exported.data.browser.pairingCodes[0];
    assert.equal('code_hash' in exportedPairing, false);

    const exportedPush = exported.data.push.subscriptions[0];
    assert.equal('p256dh' in exportedPush, false);
    assert.equal('auth' in exportedPush, false);
    assert.equal('endpoint' in exportedPush, false);
    assert.equal(exportedPush.endpoint_host, 'fcm.googleapis.com');

    assert.deepEqual(exported.unavailableTables, ['music_recent_items']);

    // Every query must explicitly filter by authenticated user's column & ID
    for (const q of db.queriedTables) {
      assert.equal(q.filterVal, USER_A, `Query on ${q.table} did not filter by USER_A`);
    }
  });

  it('rejects path traversal in avatar storage cleanup and removes only target user files', async () => {
    const db = createInMemorySupabase({
      tables: {},
      storage: {
        [USER_A]: ['avatar-1.png', 'avatar-2.webp'],
        [USER_B]: ['bob-avatar.png'],
      },
    });

    await assert.rejects(() => deleteUserAvatarStorageFiles(db.client, '../evil'));
    await assert.rejects(() => deleteUserAvatarStorageFiles(db.client, 'a/b'));

    const removed = await deleteUserAvatarStorageFiles(db.client, USER_A);
    assert.equal(removed, 2);
    assert.deepEqual(db.storageState[USER_A], []);
    assert.deepEqual(db.storageState[USER_B], ['bob-avatar.png']);
  });

  it('refuses account deletion without admin client or valid confirmation without mutating data', async () => {
    const db = createInMemorySupabase({
      tables: {
        user_profiles: [{ id: USER_A, display_name: 'Alice' }],
      },
      storage: { [USER_A]: ['a.png'] },
    });

    await assert.rejects(
      () =>
        deleteUserAccountLifecycle({
          userId: USER_A,
          email: 'alice@example.com',
          confirmationText: 'NOPE',
          confirmationEmail: 'alice@example.com',
          adminClient: db.client,
        }),
      /DELETE/i
    );
    await assert.rejects(
      () =>
        deleteUserAccountLifecycle({
          userId: USER_A,
          email: 'alice@example.com',
          confirmationText: 'DELETE',
          confirmationEmail: 'alice@example.com',
          adminClient: null,
        }),
      /SUPABASE_SERVICE_ROLE_KEY/i
    );

    assert.equal(db.tables.user_profiles.length, 1);
    assert.equal(db.storageState[USER_A].length, 1);
    assert.equal(db.deletedUsers.length, 0);
  });

  it('deletes all user-owned rows, storage, sessions, and auth user while preserving User B data', async () => {
    const db = createInMemorySupabase({
      tables: {
        user_profiles: [
          { id: USER_A, display_name: 'Alice' },
          { id: USER_B, display_name: 'Bob' },
        ],
        user_memories: [
          { id: 'm1', user_id: USER_A },
          { id: 'm2', user_id: USER_B },
        ],
        finance_transactions: [
          { id: 't1', user_id: USER_A },
          { id: 't2', user_id: USER_B },
        ],
        user_goals: [
          { id: 'g1', user_id: USER_A },
          { id: 'g2', user_id: USER_B },
        ],
        browser_connections: [
          { id: 'bc1', user_id: USER_A },
          { id: 'bc2', user_id: USER_B },
        ],
        push_subscriptions: [
          { id: 'ps1', user_id: USER_A },
          { id: 'ps2', user_id: USER_B },
        ],
      },
      storage: {
        [USER_A]: ['avatar.png'],
        [USER_B]: ['bob.png'],
      },
      missingTables: new Set(['music_recent_items']),
    });

    const result = await deleteUserAccountLifecycle({
      userId: USER_A,
      email: 'alice@example.com',
      accessToken: 'alice-token',
      confirmationText: 'DELETE',
      confirmationEmail: 'alice@example.com',
      adminClient: db.client,
    });

    assert.equal(result.deleted, true);
    assert.equal(result.storageFilesDeleted, 1);
    assert.equal(result.authDeleted, true);
    assert.equal(result.sessionRevoked, true);
    assert.deepEqual(result.skippedTables, ['music_recent_items']);
    assert.deepEqual(db.deletedUsers, [USER_A]);
    assert.deepEqual(db.signedOutTokens, ['alice-token']);

    // Verify User A gone and User B completely untouched
    for (const [table, rows] of Object.entries(db.tables)) {
      const col = table === 'user_profiles' ? 'id' : 'user_id';
      assert.equal(rows.filter((r) => r[col] === USER_A).length, 0, `${table} still has USER_A`);
      assert.equal(rows.filter((r) => r[col] === USER_B).length, 1, `${table} lost USER_B`);
    }
    assert.deepEqual(db.storageState[USER_A], []);
    assert.deepEqual(db.storageState[USER_B], ['bob.png']);
  });

  it('aborts deletion cleanly if a database table fails so partial failures are never hidden', async () => {
    const db = createInMemorySupabase({
      tables: {
        user_profiles: [{ id: USER_A }],
        finance_transactions: [{ id: 't1', user_id: USER_A }],
      },
      failDeleteTable: 'finance_transactions',
    });

    await assert.rejects(
      () =>
        deleteUserAccountLifecycle({
          userId: USER_A,
          email: 'alice@example.com',
          confirmationText: 'DELETE',
          confirmationEmail: 'alice@example.com',
          adminClient: db.client,
        }),
      /finance_transactions/
    );
    assert.equal(db.deletedUsers.length, 0);
  });
});
