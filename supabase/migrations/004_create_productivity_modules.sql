-- GENIC Phase 4 Migration: Tasks, Personal Calendar, Smart Reminders, and Notifications
-- Execute this migration in your Supabase SQL Editor.

-- 1. user_tasks
CREATE TABLE IF NOT EXISTS public.user_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
  description TEXT NOT NULL DEFAULT '' CHECK (char_length(description) <= 4000),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'archived')),
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  category TEXT NOT NULL DEFAULT 'General' CHECK (char_length(btrim(category)) BETWEEN 1 AND 60),
  due_at TIMESTAMPTZ,
  due_has_time BOOLEAN NOT NULL DEFAULT FALSE,
  recurrence_rule TEXT NOT NULL DEFAULT 'none' CHECK (recurrence_rule IN ('none', 'daily', 'weekly', 'monthly')),
  recurrence_interval INTEGER NOT NULL DEFAULT 1 CHECK (recurrence_interval BETWEEN 1 AND 365),
  completed_at TIMESTAMPTZ,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.user_tasks IS 'Private per-user tasks with priorities, categories, due dates, and recurrence for GENIC Phase 4.';

CREATE INDEX IF NOT EXISTS idx_user_tasks_user_status_due
  ON public.user_tasks (user_id, status, due_at ASC NULLS LAST);

CREATE INDEX IF NOT EXISTS idx_user_tasks_user_priority
  ON public.user_tasks (user_id, priority, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_tasks_user_category
  ON public.user_tasks (user_id, category);

DROP TRIGGER IF EXISTS trg_user_tasks_updated_at ON public.user_tasks;
CREATE TRIGGER trg_user_tasks_updated_at
  BEFORE UPDATE ON public.user_tasks
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.user_tasks ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.user_tasks FROM anon;
REVOKE ALL ON public.user_tasks FROM public;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_tasks TO authenticated;

DROP POLICY IF EXISTS "Users can view own tasks" ON public.user_tasks;
CREATE POLICY "Users can view own tasks"
  ON public.user_tasks
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own tasks" ON public.user_tasks;
CREATE POLICY "Users can insert own tasks"
  ON public.user_tasks
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own tasks" ON public.user_tasks;
CREATE POLICY "Users can update own tasks"
  ON public.user_tasks
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own tasks" ON public.user_tasks;
CREATE POLICY "Users can delete own tasks"
  ON public.user_tasks
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- 2. calendar_events
CREATE TABLE IF NOT EXISTS public.calendar_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
  description TEXT NOT NULL DEFAULT '' CHECK (char_length(description) <= 4000),
  location TEXT NOT NULL DEFAULT '' CHECK (char_length(location) <= 240),
  start_at TIMESTAMPTZ NOT NULL,
  end_at TIMESTAMPTZ NOT NULL,
  all_day BOOLEAN NOT NULL DEFAULT FALSE,
  timezone TEXT NOT NULL DEFAULT 'Africa/Kigali' CHECK (char_length(btrim(timezone)) BETWEEN 2 AND 64),
  recurrence_rule TEXT NOT NULL DEFAULT 'none' CHECK (recurrence_rule IN ('none', 'daily', 'weekly', 'monthly')),
  recurrence_until TIMESTAMPTZ,
  linked_task_id UUID REFERENCES public.user_tasks(id) ON DELETE SET NULL,
  reminder_minutes_before INTEGER CHECK (reminder_minutes_before IS NULL OR (reminder_minutes_before >= 0 AND reminder_minutes_before <= 10080)),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_calendar_events_time_order CHECK (end_at >= start_at)
);

COMMENT ON TABLE public.calendar_events IS 'Private per-user calendar events with timezone, recurrence, and optional task links for GENIC Phase 4.';

CREATE INDEX IF NOT EXISTS idx_calendar_events_user_start
  ON public.calendar_events (user_id, start_at ASC);

CREATE INDEX IF NOT EXISTS idx_calendar_events_user_recurrence
  ON public.calendar_events (user_id, recurrence_rule, start_at ASC);

CREATE INDEX IF NOT EXISTS idx_calendar_events_linked_task
  ON public.calendar_events (linked_task_id)
  WHERE linked_task_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_calendar_events_updated_at ON public.calendar_events;
CREATE TRIGGER trg_calendar_events_updated_at
  BEFORE UPDATE ON public.calendar_events
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.calendar_events FROM anon;
REVOKE ALL ON public.calendar_events FROM public;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.calendar_events TO authenticated;

DROP POLICY IF EXISTS "Users can view own events" ON public.calendar_events;
CREATE POLICY "Users can view own events"
  ON public.calendar_events
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own events" ON public.calendar_events;
CREATE POLICY "Users can insert own events"
  ON public.calendar_events
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND (
      linked_task_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.user_tasks t
        WHERE t.id = linked_task_id AND t.user_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "Users can update own events" ON public.calendar_events;
CREATE POLICY "Users can update own events"
  ON public.calendar_events
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND (
      linked_task_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.user_tasks t
        WHERE t.id = linked_task_id AND t.user_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "Users can delete own events" ON public.calendar_events;
CREATE POLICY "Users can delete own events"
  ON public.calendar_events
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- 3. user_reminders
CREATE TABLE IF NOT EXISTS public.user_reminders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
  notes TEXT NOT NULL DEFAULT '' CHECK (char_length(notes) <= 2000),
  remind_at TIMESTAMPTZ NOT NULL,
  timezone TEXT NOT NULL DEFAULT 'Africa/Kigali' CHECK (char_length(btrim(timezone)) BETWEEN 2 AND 64),
  repeat_interval TEXT NOT NULL DEFAULT 'none' CHECK (repeat_interval IN ('none', 'daily', 'weekly', 'monthly')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'snoozed', 'delivered', 'completed')),
  snoozed_until TIMESTAMPTZ,
  task_id UUID REFERENCES public.user_tasks(id) ON DELETE CASCADE,
  event_id UUID REFERENCES public.calendar_events(id) ON DELETE CASCADE,
  offset_minutes_before INTEGER CHECK (offset_minutes_before IS NULL OR (offset_minutes_before >= 0 AND offset_minutes_before <= 10080)),
  last_delivered_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.user_reminders IS 'Private per-user reminders with recurrence, snooze, and task/event linkage for GENIC Phase 4.';

CREATE INDEX IF NOT EXISTS idx_user_reminders_user_status_remind
  ON public.user_reminders (user_id, status, remind_at ASC);

CREATE INDEX IF NOT EXISTS idx_user_reminders_due_sweep
  ON public.user_reminders (status, remind_at ASC)
  WHERE status IN ('pending', 'snoozed');

CREATE INDEX IF NOT EXISTS idx_user_reminders_task
  ON public.user_reminders (task_id)
  WHERE task_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_user_reminders_event
  ON public.user_reminders (event_id)
  WHERE event_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_user_reminders_updated_at ON public.user_reminders;
CREATE TRIGGER trg_user_reminders_updated_at
  BEFORE UPDATE ON public.user_reminders
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.user_reminders ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.user_reminders FROM anon;
REVOKE ALL ON public.user_reminders FROM public;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_reminders TO authenticated;

DROP POLICY IF EXISTS "Users can view own reminders" ON public.user_reminders;
CREATE POLICY "Users can view own reminders"
  ON public.user_reminders
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own reminders" ON public.user_reminders;
CREATE POLICY "Users can insert own reminders"
  ON public.user_reminders
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND (
      task_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.user_tasks t
        WHERE t.id = task_id AND t.user_id = auth.uid()
      )
    )
    AND (
      event_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.calendar_events e
        WHERE e.id = event_id AND e.user_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "Users can update own reminders" ON public.user_reminders;
CREATE POLICY "Users can update own reminders"
  ON public.user_reminders
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND (
      task_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.user_tasks t
        WHERE t.id = task_id AND t.user_id = auth.uid()
      )
    )
    AND (
      event_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.calendar_events e
        WHERE e.id = event_id AND e.user_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "Users can delete own reminders" ON public.user_reminders;
CREATE POLICY "Users can delete own reminders"
  ON public.user_reminders
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- 4. user_notifications
CREATE TABLE IF NOT EXISTS public.user_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'reminder' CHECK (kind IN ('task_reminder', 'event_reminder', 'reminder', 'system')),
  title TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
  body TEXT NOT NULL DEFAULT '' CHECK (char_length(body) <= 2000),
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  read_at TIMESTAMPTZ,
  source_type TEXT NOT NULL DEFAULT 'reminder' CHECK (source_type IN ('task', 'event', 'reminder', 'system')),
  source_id UUID,
  dedupe_key TEXT,
  scheduled_for TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.user_notifications IS 'Private per-user notifications center with idempotent deduplication keys for GENIC Phase 4.';

CREATE INDEX IF NOT EXISTS idx_user_notifications_user_read_created
  ON public.user_notifications (user_id, is_read, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS uq_user_notifications_user_dedupe
  ON public.user_notifications (user_id, dedupe_key)
  WHERE dedupe_key IS NOT NULL;

DROP TRIGGER IF EXISTS trg_user_notifications_updated_at ON public.user_notifications;
CREATE TRIGGER trg_user_notifications_updated_at
  BEFORE UPDATE ON public.user_notifications
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.user_notifications ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.user_notifications FROM anon;
REVOKE ALL ON public.user_notifications FROM public;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_notifications TO authenticated;

DROP POLICY IF EXISTS "Users can view own notifications" ON public.user_notifications;
CREATE POLICY "Users can view own notifications"
  ON public.user_notifications
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own notifications" ON public.user_notifications;
CREATE POLICY "Users can insert own notifications"
  ON public.user_notifications
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own notifications" ON public.user_notifications;
CREATE POLICY "Users can update own notifications"
  ON public.user_notifications
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own notifications" ON public.user_notifications;
CREATE POLICY "Users can delete own notifications"
  ON public.user_notifications
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);
