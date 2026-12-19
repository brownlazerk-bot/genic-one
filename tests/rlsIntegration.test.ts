import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
const SUPABASE_ANON_KEY =
  process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';
const USER_A_TOKEN = process.env.TEST_USER_A_TOKEN || '';
const USER_B_TOKEN = process.env.TEST_USER_B_TOKEN || '';

const hasLiveRlsEnv = Boolean(
  SUPABASE_URL && SUPABASE_ANON_KEY && USER_A_TOKEN && USER_B_TOKEN
);

function userClient(token: string) {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

describe('Two-User Supabase RLS Isolation (Live Integration)', () => {
  it('prevents User A from reading, updating, or deleting User B records across modules', async (t) => {
    if (!hasLiveRlsEnv) {
      t.skip(
        'Skipped: set SUPABASE_URL, SUPABASE_ANON_KEY, TEST_USER_A_TOKEN, and TEST_USER_B_TOKEN to run live two-user RLS tests.'
      );
      return;
    }

    const clientA = userClient(USER_A_TOKEN);
    const clientB = userClient(USER_B_TOKEN);

    const [{ data: authA }, { data: authB }] = await Promise.all([
      clientA.auth.getUser(USER_A_TOKEN),
      clientB.auth.getUser(USER_B_TOKEN),
    ]);
    assert.ok(authA.user && authB.user, 'Test JWTs must be valid');
    assert.notEqual(authA.user.id, authB.user.id, 'Test users must be distinct');

    const userBId = authB.user.id;
    const tag = `phase10-rls-${Date.now()}`;

    // Create owned records as User B, then prove User A cannot read/update/delete them
    const { data: memB, error: memErr } = await clientB
      .from('user_memories')
      .insert({
        user_id: userBId,
        title: tag,
        content: 'User B private memory',
        category: 'other',
        source: 'manual',
        importance: 'low',
        is_active: false,
      })
      .select('id')
      .single();
    assert.ifError(memErr);

    const { data: taskB, error: taskErr } = await clientB
      .from('user_tasks')
      .insert({ user_id: userBId, title: tag, status: 'pending' })
      .select('id')
      .single();
    assert.ifError(taskErr);

    const { data: goalB, error: goalErr } = await clientB
      .from('user_goals')
      .insert({ user_id: userBId, title: tag, category: 'personal', status: 'active' })
      .select('id')
      .single();
    assert.ifError(goalErr);

    const { data: txB, error: txErr } = await clientB
      .from('finance_transactions')
      .insert({
        user_id: userBId,
        type: 'expense',
        amount: 123,
        currency: 'RWF',
        category: 'Test',
        transaction_date: new Date().toISOString().slice(0, 10),
        description: tag,
      })
      .select('id')
      .single();
    assert.ifError(txErr);

    try {
      for (const [table, rowId] of [
        ['user_memories', memB.id],
        ['user_tasks', taskB.id],
        ['user_goals', goalB.id],
        ['finance_transactions', txB.id],
      ] as const) {
        const readA = await clientA.from(table).select('id').eq('id', rowId).maybeSingle();
        assert.equal(readA.data, null, `User A must NOT read User B row in ${table}`);

        const updA = await clientA
          .from(table)
          .update({ title: 'tampered' } as never)
          .eq('id', rowId)
          .select('id');
        assert.equal((updA.data || []).length, 0, `User A must NOT update User B row in ${table}`);

        const delA = await clientA.from(table).delete().eq('id', rowId).select('id');
        assert.equal((delA.data || []).length, 0, `User A must NOT delete User B row in ${table}`);
      }
    } finally {
      // Cleanup User B test rows
      await clientB.from('user_memories').delete().eq('id', memB.id);
      await clientB.from('user_tasks').delete().eq('id', taskB.id);
      await clientB.from('user_goals').delete().eq('id', goalB.id);
      await clientB.from('finance_transactions').delete().eq('id', txB.id);
    }
  });
});
