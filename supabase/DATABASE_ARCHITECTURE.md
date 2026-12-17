# GENIC Database Architecture Plan

## Phase 1 (Implemented)
- `public.user_profiles`: Strictly isolated 1:1 extension of `auth.users(id)` storing display name, avatar reference, language (`en`, `rw`, `fr`, `sw`), theme (`light`, `dark`, `system`), timezone (`Africa/Kigali` default), `onboarding_completed`, `privacy_preferences`, and `notification_preferences`.
- Isolation Model: `ENABLE ROW LEVEL SECURITY` with explicit `auth.uid() = id` policies for `SELECT`, `INSERT`, and `UPDATE`. No `anon` access.

---

## Future Phases (Planned Only — Not Yet Created)

All future personal tables will carry `user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE`, indexed on `(user_id, created_at DESC)`, with `ENABLE ROW LEVEL SECURITY` and strict policies requiring `auth.uid() = user_id` for all operations.

### Phase 2 — AI Assistant & Memory
1. **`public.conversations`**
   - Columns: `id UUID PRIMARY KEY`, `user_id UUID NOT NULL`, `title TEXT`, `archived BOOLEAN`, `created_at`, `updated_at`.
   - RLS: `auth.uid() = user_id`.
2. **`public.messages`**
   - Columns: `id UUID PRIMARY KEY`, `conversation_id UUID REFERENCES public.conversations(id) ON DELETE CASCADE`, `user_id UUID NOT NULL`, `role TEXT CHECK (role IN ('user', 'assistant', 'system'))`, `content TEXT`, `metadata JSONB`, `created_at`.
   - RLS: `auth.uid() = user_id` AND parent conversation ownership verification.
3. **`public.user_memories`**
   - Columns: `id UUID PRIMARY KEY`, `user_id UUID NOT NULL`, `category TEXT`, `content TEXT`, `source_message_id UUID`, `confidence NUMERIC`, `is_pinned BOOLEAN`, `created_at`, `updated_at`.
   - RLS: `auth.uid() = user_id`. Respects `user_profiles.privacy_preferences.allow_memory_personalization`.

### Phase 3 — Personal Finance & Budgets
4. **`public.financial_accounts`**
   - Columns: `id UUID PRIMARY KEY`, `user_id UUID NOT NULL`, `name TEXT`, `account_type TEXT`, `currency TEXT`, `balance NUMERIC(14,2)`, `is_archived BOOLEAN`, `created_at`, `updated_at`.
   - RLS: `auth.uid() = user_id`.
5. **`public.transactions`**
   - Columns: `id UUID PRIMARY KEY`, `user_id UUID NOT NULL`, `account_id UUID REFERENCES public.financial_accounts(id) ON DELETE CASCADE`, `type TEXT CHECK (type IN ('income', 'expense', 'transfer'))`, `amount NUMERIC(14,2)`, `category TEXT`, `merchant TEXT`, `occurred_at TIMESTAMPTZ`, `notes TEXT`, `created_at`.
   - RLS: `auth.uid() = user_id`.
6. **`public.budgets`**
   - Columns: `id UUID PRIMARY KEY`, `user_id UUID NOT NULL`, `category TEXT`, `monthly_limit NUMERIC(14,2)`, `currency TEXT`, `period_month DATE`, `created_at`, `updated_at`.
   - RLS: `auth.uid() = user_id`.
7. **`public.recurring_bills`**
   - Columns: `id UUID PRIMARY KEY`, `user_id UUID NOT NULL`, `title TEXT`, `amount NUMERIC(14,2)`, `currency TEXT`, `cadence TEXT`, `next_due_date DATE`, `is_active BOOLEAN`, `created_at`.
   - RLS: `auth.uid() = user_id`.

### Phase 4 — Goals & Activity
8. **`public.savings_goals`**
   - Columns: `id UUID PRIMARY KEY`, `user_id UUID NOT NULL`, `title TEXT`, `target_amount NUMERIC(14,2)`, `current_amount NUMERIC(14,2)`, `currency TEXT`, `target_date DATE`, `status TEXT`, `created_at`, `updated_at`.
   - RLS: `auth.uid() = user_id`.
9. **`public.activity_logs`**
   - Columns: `id UUID PRIMARY KEY`, `user_id UUID NOT NULL`, `event_type TEXT`, `entity_type TEXT`, `entity_id UUID`, `summary TEXT`, `created_at`.
   - RLS: `auth.uid() = user_id`. Respects `user_profiles.privacy_preferences.activity_history_enabled`.
