import {
  Calendar as CalendarIcon,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  MapPin,
  Plus,
  Repeat,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useAuth } from '../hooks/useAuth';
import { useLanguage } from '../hooks/useLanguage';
import { DashboardLayout } from '../layouts/DashboardLayout';
import {
  createCalendarEvent,
  deleteCalendarEvent,
  fetchCalendarEvents,
  fetchTasks,
  updateCalendarEvent,
} from '../services/productivityService';
import type {
  CalendarEvent,
  CalendarOccurrence,
  RecurrenceRule,
  UserTask,
} from '../types/productivity';
import { cn } from '../utilities/cn';
import {
  addDaysToYmd,
  formatTimeOnlyInTimezone,
  getSafeTimezone,
  getTodayYmdInTimezone,
  isoToLocalInputs,
  zonedDateTimeToUtcIso,
} from '../utilities/productivityTime';

type CalendarViewMode = 'month' | 'week' | 'day';

function getMonthGridDays(anchorYmd: string): string[] {
  const [y, m] = anchorYmd.split('-').map(Number);
  const firstDayUtc = new Date(Date.UTC(y, m - 1, 1));
  const startWeekday = firstDayUtc.getUTCDay(); // 0 = Sun
  const pad = (n: number) => String(n).padStart(2, '0');
  const firstCellDate = new Date(Date.UTC(y, m - 1, 1 - startWeekday));

  const cells: string[] = [];
  for (let i = 0; i < 42; i += 1) {
    const d = new Date(firstCellDate.getTime() + i * 24 * 60 * 60 * 1000);
    cells.push(
      `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
    );
  }
  return cells;
}

function getWeekDays(anchorYmd: string): string[] {
  const [y, m, d] = anchorYmd.split('-').map(Number);
  const ref = new Date(Date.UTC(y, m - 1, d));
  const weekday = ref.getUTCDay();
  const start = addDaysToYmd(anchorYmd, -weekday);
  return Array.from({ length: 7 }, (_, i) => addDaysToYmd(start, i));
}

function shiftMonthYmd(anchorYmd: string, deltaMonths: number): string {
  const [y, m] = anchorYmd.split('-').map(Number);
  const target = new Date(Date.UTC(y, m - 1 + deltaMonths, 1));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${target.getUTCFullYear()}-${pad(target.getUTCMonth() + 1)}-01`;
}

export function CalendarPage() {
  const { session, profile } = useAuth();
  const { t } = useLanguage();
  const timezone = getSafeTimezone(profile?.timezone);
  const todayYmd = getTodayYmdInTimezone(timezone);

  const [viewMode, setViewMode] = useState<CalendarViewMode>('month');
  const [selectedYmd, setSelectedYmd] = useState<string>(todayYmd);

  const [occurrences, setOccurrences] = useState<CalendarOccurrence[]>([]);
  const [baseEvents, setBaseEvents] = useState<CalendarEvent[]>([]);
  const [tasksList, setTasksList] = useState<UserTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Event modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formLocation, setFormLocation] = useState('');
  const [formAllDay, setFormAllDay] = useState(false);
  const [formStartDate, setFormStartDate] = useState(todayYmd);
  const [formStartTime, setFormStartTime] = useState('09:00');
  const [formEndDate, setFormEndDate] = useState(todayYmd);
  const [formEndTime, setFormEndTime] = useState('10:00');
  const [formRecurrence, setFormRecurrence] = useState<RecurrenceRule>('none');
  const [formLinkedTaskId, setFormLinkedTaskId] = useState<string>('');
  const [formReminderMinutes, setFormReminderMinutes] = useState<string>('15');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [confirmDeleteEvent, setConfirmDeleteEvent] = useState<CalendarEvent | null>(null);
  const [deleting, setDeleting] = useState(false);

  const visibleDays = useMemo(() => {
    if (viewMode === 'month') return getMonthGridDays(selectedYmd);
    if (viewMode === 'week') return getWeekDays(selectedYmd);
    return [selectedYmd];
  }, [viewMode, selectedYmd]);

  const loadCalendarData = useCallback(async () => {
    if (!session?.access_token) return;
    setLoading(true);
    setErrorMsg(null);
    const rangeStartYmd = visibleDays[0];
    const rangeEndYmd = visibleDays[visibleDays.length - 1];
    const startIso = zonedDateTimeToUtcIso(rangeStartYmd, '00:00', timezone)!;
    const endIso = zonedDateTimeToUtcIso(rangeEndYmd, '23:59', timezone)!;

    try {
      const [calRes, tasksRes] = await Promise.all([
        fetchCalendarEvents(session.access_token, { startIso, endIso }),
        fetchTasks(session.access_token, { bucket: 'all' }).catch(() => null),
      ]);
      setOccurrences(calRes.events);
      setBaseEvents(calRes.baseEvents);
      if (tasksRes) {
        setTasksList(tasksRes.tasks.filter((tk) => tk.status === 'pending'));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.calendar.saveError);
    } finally {
      setLoading(false);
    }
  }, [session?.access_token, visibleDays, timezone, t.calendar.saveError]);

  useEffect(() => {
    loadCalendarData();
  }, [loadCalendarData]);

  const occurrencesByYmd = useMemo(() => {
    const map = new Map<string, CalendarOccurrence[]>();
    for (const occ of occurrences) {
      const localStart = isoToLocalInputs(occ.occurrence_start_at, timezone).date;
      if (!localStart) continue;
      const existing = map.get(localStart) || [];
      existing.push(occ);
      map.set(localStart, existing);
    }
    return map;
  }, [occurrences, timezone]);

  const handleNavigatePeriod = (dir: -1 | 1) => {
    if (viewMode === 'month') {
      setSelectedYmd((prev) => shiftMonthYmd(prev, dir));
    } else if (viewMode === 'week') {
      setSelectedYmd((prev) => addDaysToYmd(prev, dir * 7));
    } else {
      setSelectedYmd((prev) => addDaysToYmd(prev, dir));
    }
  };

  const periodHeading = useMemo(() => {
    const [y, m, d] = selectedYmd.split('-').map(Number);
    const ref = new Date(Date.UTC(y, m - 1, d, 12, 0));
    if (viewMode === 'month') {
      return new Intl.DateTimeFormat(undefined, {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(ref);
    }
    if (viewMode === 'week') {
      const days = getWeekDays(selectedYmd);
      return `${days[0]} – ${days[6]}`;
    }
    return new Intl.DateTimeFormat(undefined, {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(ref);
  }, [viewMode, selectedYmd]);

  const openCreateModal = (presetDate?: string) => {
    const targetDate = presetDate || selectedYmd;
    setEditingEvent(null);
    setFormTitle('');
    setFormDesc('');
    setFormLocation('');
    setFormAllDay(false);
    setFormStartDate(targetDate);
    setFormStartTime('09:00');
    setFormEndDate(targetDate);
    setFormEndTime('10:00');
    setFormRecurrence('none');
    setFormLinkedTaskId('');
    setFormReminderMinutes('15');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (occ: CalendarOccurrence) => {
    const base = baseEvents.find((b) => b.id === occ.id) || occ;
    setEditingEvent(base);
    setFormTitle(base.title);
    setFormDesc(base.description);
    setFormLocation(base.location);
    setFormAllDay(base.all_day);
    const s = isoToLocalInputs(base.start_at, timezone);
    const e = isoToLocalInputs(base.end_at, timezone);
    setFormStartDate(s.date);
    setFormStartTime(s.time || '09:00');
    setFormEndDate(e.date);
    setFormEndTime(e.time || '10:00');
    setFormRecurrence(base.recurrence_rule);
    setFormLinkedTaskId(base.linked_task_id || '');
    setFormReminderMinutes(
      base.reminder_minutes_before !== null && base.reminder_minutes_before !== undefined
        ? String(base.reminder_minutes_before)
        : 'none'
    );
    setFormError(null);
    setModalOpen(true);
  };

  const handleSaveEvent = async (e: FormEvent) => {
    e.preventDefault();
    if (!session?.access_token || !formTitle.trim() || !formStartDate) {
      setFormError(t.calendar.saveError);
      return;
    }

    const startIso = zonedDateTimeToUtcIso(
      formStartDate,
      formAllDay ? '00:00' : formStartTime || '09:00',
      timezone
    );
    const endDateEff = formEndDate || formStartDate;
    const endIso = zonedDateTimeToUtcIso(
      endDateEff,
      formAllDay ? '23:59' : formEndTime || '10:00',
      timezone
    );

    if (!startIso || !endIso || Date.parse(endIso) < Date.parse(startIso)) {
      setFormError(t.calendar.saveError);
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        title: formTitle.trim(),
        description: formDesc.trim(),
        location: formLocation.trim(),
        start_at: startIso,
        end_at: endIso,
        all_day: formAllDay,
        timezone,
        recurrence_rule: formRecurrence,
        linked_task_id: formLinkedTaskId || null,
        reminder_minutes_before:
          formReminderMinutes === 'none' ? null : Number(formReminderMinutes),
      };

      if (editingEvent) {
        await updateCalendarEvent(session.access_token, editingEvent.id, payload);
      } else {
        await createCalendarEvent(session.access_token, payload);
      }
      setModalOpen(false);
      await loadCalendarData();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : t.calendar.saveError);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!session?.access_token || !confirmDeleteEvent) return;
    setDeleting(true);
    try {
      await deleteCalendarEvent(session.access_token, confirmDeleteEvent.id);
      setConfirmDeleteEvent(null);
      await loadCalendarData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.calendar.saveError);
      setConfirmDeleteEvent(null);
    } finally {
      setDeleting(false);
    }
  };

  const selectedDayEvents = occurrencesByYmd.get(selectedYmd) || [];
  const selectedMonthPrefix = selectedYmd.slice(0, 7);

  const weekdayHeaders = useMemo(() => {
    const baseSun = new Date(Date.UTC(2026, 2, 1)); // Sunday
    return Array.from({ length: 7 }, (_, i) =>
      new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' }).format(
        new Date(baseSun.getTime() + i * 24 * 60 * 60 * 1000)
      )
    );
  }, []);

  return (
    <DashboardLayout pageTitle={t.calendar.pageTitle}>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-medium text-blue-700 dark:text-blue-400">
              <span>
                GENIC <span aria-hidden="true">·</span> {t.calendar.phaseLabel}
              </span>
              <span className="text-slate-400">·</span>
              <span className="font-mono text-slate-500 dark:text-slate-400">
                {t.calendar.timezoneBadge}: {timezone}
              </span>
            </div>
            <h2 className="font-display text-2xl font-semibold text-slate-950 dark:text-white">
              {t.calendar.pageTitle}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {t.calendar.subtitle}
            </p>
          </div>

          <button
            type="button"
            onClick={() => openCreateModal(selectedYmd)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-sm font-semibold transition-colors cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>{t.calendar.addEvent}</span>
          </button>
        </div>

        {/* Toolbar */}
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleNavigatePeriod(-1)}
              aria-label={t.calendar.prevPeriod}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setSelectedYmd(todayYmd)}
              className="px-3 py-1.5 min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {t.calendar.todayButton}
            </button>
            <button
              type="button"
              onClick={() => handleNavigatePeriod(1)}
              aria-label={t.calendar.nextPeriod}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <h3 className="ml-2 font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-white">
              {periodHeading}
            </h3>
          </div>

          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-900">
            {(['month', 'week', 'day'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setViewMode(mode)}
                className={cn(
                  'px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer',
                  viewMode === mode
                    ? 'bg-slate-900 text-white dark:bg-blue-600 dark:text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                )}
              >
                {mode === 'month'
                  ? t.calendar.monthView
                  : mode === 'week'
                    ? t.calendar.weekView
                    : t.calendar.dayView}
              </button>
            ))}
          </div>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="p-3.5 rounded-lg border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300"
          >
            {errorMsg}
          </div>
        )}

        {/* Month Grid View */}
        {viewMode === 'month' && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
            <div className="grid grid-cols-7 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60">
              {weekdayHeaders.map((w) => (
                <div
                  key={w}
                  className="py-2.5 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400"
                >
                  {w}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 divide-x divide-y divide-slate-200 dark:divide-slate-800">
              {visibleDays.map((ymd) => {
                const dayNum = Number(ymd.slice(8, 10));
                const isCurrentMonth = ymd.startsWith(selectedMonthPrefix);
                const isToday = ymd === todayYmd;
                const isSelected = ymd === selectedYmd;
                const dayEvents = occurrencesByYmd.get(ymd) || [];

                return (
                  <button
                    key={ymd}
                    type="button"
                    onClick={() => setSelectedYmd(ymd)}
                    className={cn(
                      'min-h-[86px] sm:min-h-[104px] p-2 text-left flex flex-col gap-1 transition-colors cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40',
                      !isCurrentMonth && 'opacity-45 bg-slate-50/50 dark:bg-slate-950/30',
                      isSelected && 'ring-2 ring-inset ring-blue-600 bg-blue-50/40 dark:bg-blue-950/20'
                    )}
                  >
                    <span
                      className={cn(
                        'w-6 h-6 inline-flex items-center justify-center rounded-md text-xs font-mono tabular-nums',
                        isToday
                          ? 'bg-blue-600 text-white font-bold'
                          : 'text-slate-700 dark:text-slate-200'
                      )}
                    >
                      {dayNum}
                    </span>
                    <div className="space-y-1 w-full overflow-hidden">
                      {dayEvents.slice(0, 2).map((ev) => (
                        <div
                          key={ev.occurrence_id}
                          className="px-1.5 py-0.5 rounded bg-blue-600/10 dark:bg-blue-500/20 text-blue-800 dark:text-blue-200 text-[11px] truncate font-medium"
                        >
                          {ev.all_day
                            ? ev.title
                            : `${formatTimeOnlyInTimezone(ev.occurrence_start_at, timezone)} ${ev.title}`}
                        </div>
                      ))}
                      {dayEvents.length > 2 && (
                        <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400 px-1">
                          +{dayEvents.length - 2}
                        </p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Week View */}
        {viewMode === 'week' && (
          <div className="grid grid-cols-1 md:grid-cols-7 gap-3">
            {visibleDays.map((ymd) => {
              const dayEvents = occurrencesByYmd.get(ymd) || [];
              const isToday = ymd === todayYmd;
              const isSelected = ymd === selectedYmd;
              const [y, m, d] = ymd.split('-').map(Number);
              const label = new Intl.DateTimeFormat(undefined, {
                weekday: 'short',
                day: 'numeric',
                timeZone: 'UTC',
              }).format(new Date(Date.UTC(y, m - 1, d)));

              return (
                <div
                  key={ymd}
                  onClick={() => setSelectedYmd(ymd)}
                  className={cn(
                    'p-3 rounded-xl border bg-white dark:bg-[#111827] space-y-2.5 cursor-pointer min-h-[160px]',
                    isSelected
                      ? 'border-blue-600'
                      : 'border-slate-200 dark:border-slate-800'
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={cn(
                        'text-xs font-semibold',
                        isToday
                          ? 'text-blue-600 dark:text-blue-400'
                          : 'text-slate-800 dark:text-slate-200'
                      )}
                    >
                      {label}
                    </span>
                    <button
                      type="button"
                      onClick={(ev) => {
                        ev.stopPropagation();
                        openCreateModal(ymd);
                      }}
                      aria-label={t.calendar.addEvent}
                      className="p-1 rounded text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {dayEvents.map((occ) => (
                      <div
                        key={occ.occurrence_id}
                        onClick={(ev) => {
                          ev.stopPropagation();
                          openEditModal(occ);
                        }}
                        className="p-2 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-950/30 text-xs space-y-0.5 hover:border-blue-500 transition-colors"
                      >
                        <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {occ.title}
                        </p>
                        <p className="text-[11px] text-slate-600 dark:text-slate-400">
                          {occ.all_day
                            ? t.calendar.allDayBadge
                            : formatTimeOnlyInTimezone(occ.occurrence_start_at, timezone)}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Selected Day Schedule Panel (shown in all views, primary in Day view) */}
        <section className="p-5 sm:p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <CalendarIcon className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                {t.calendar.dayEventsTitle} · {selectedYmd}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => openCreateModal(selectedYmd)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t.calendar.addEvent}</span>
            </button>
          </div>

          {loading ? (
            <div className="h-16 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse" />
          ) : selectedDayEvents.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-3">
              {t.calendar.noEventsInRange}
            </p>
          ) : (
            <div className="space-y-3">
              {selectedDayEvents.map((occ) => (
                <div
                  key={occ.occurrence_id}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {occ.title}
                      </h4>
                      {occ.all_day && (
                        <span className="px-2 py-0.5 text-[11px] font-medium rounded border border-blue-200 dark:border-blue-500/30 bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300">
                          {t.calendar.allDayBadge}
                        </span>
                      )}
                      {occ.recurrence_rule !== 'none' && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-blue-700 dark:text-blue-400">
                          <Repeat className="w-3 h-3" />
                          <span>{occ.recurrence_rule}</span>
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        <span>
                          {occ.all_day
                            ? t.calendar.allDayBadge
                            : `${formatTimeOnlyInTimezone(occ.occurrence_start_at, timezone)} – ${formatTimeOnlyInTimezone(occ.occurrence_end_at, timezone)}`}
                        </span>
                      </span>
                      {occ.location && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5" />
                          <span>{occ.location}</span>
                        </span>
                      )}
                      {occ.linked_task && (
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
                          <CheckSquare className="w-3.5 h-3.5" />
                          <span>{occ.linked_task.title}</span>
                        </span>
                      )}
                    </div>

                    {occ.description && (
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        {occ.description}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditModal(occ)}
                      aria-label={t.calendar.editEvent}
                      className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const base = baseEvents.find((b) => b.id === occ.id) || occ;
                        setConfirmDeleteEvent(base);
                      }}
                      aria-label={t.calendar.deleteEvent}
                      className="p-2 rounded-lg text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Create / Edit Event Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs">
          <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] shadow-xl">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-slate-950 dark:text-white">
                {editingEvent ? t.calendar.editEvent : t.calendar.addEvent}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label={t.common.cancel}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEvent} className="p-6 space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.calendar.titleLabel}
                </label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder={t.calendar.titlePlaceholder}
                  className="w-full px-3.5 py-2 min-h-[42px] text-sm rounded-lg bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700"
                />
              </div>

              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formAllDay}
                  onChange={(e) => setFormAllDay(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                />
                <span className="text-sm text-slate-800 dark:text-slate-200">
                  {t.calendar.allDayLabel}
                </span>
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.calendar.startDateLabel}
                  </label>
                  <input
                    type="date"
                    required
                    value={formStartDate}
                    onChange={(e) => setFormStartDate(e.target.value)}
                    className="w-full px-3 py-2 min-h-[42px] text-sm rounded-lg bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700"
                  />
                </div>
                {!formAllDay && (
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      {t.calendar.startTimeLabel}
                    </label>
                    <input
                      type="time"
                      required
                      value={formStartTime}
                      onChange={(e) => setFormStartTime(e.target.value)}
                      className="w-full px-3 py-2 min-h-[42px] text-sm rounded-lg bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700"
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.calendar.endDateLabel}
                  </label>
                  <input
                    type="date"
                    required
                    value={formEndDate}
                    onChange={(e) => setFormEndDate(e.target.value)}
                    className="w-full px-3 py-2 min-h-[42px] text-sm rounded-lg bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700"
                  />
                </div>
                {!formAllDay && (
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      {t.calendar.endTimeLabel}
                    </label>
                    <input
                      type="time"
                      required
                      value={formEndTime}
                      onChange={(e) => setFormEndTime(e.target.value)}
                      className="w-full px-3 py-2 min-h-[42px] text-sm rounded-lg bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700"
                    />
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.calendar.locationLabel}
                </label>
                <input
                  type="text"
                  maxLength={240}
                  value={formLocation}
                  onChange={(e) => setFormLocation(e.target.value)}
                  placeholder={t.calendar.locationPlaceholder}
                  className="w-full px-3.5 py-2 min-h-[42px] text-sm rounded-lg bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.calendar.descriptionLabel}
                </label>
                <textarea
                  rows={2}
                  maxLength={4000}
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.calendar.recurrenceLabel}
                  </label>
                  <select
                    value={formRecurrence}
                    onChange={(e) => setFormRecurrence(e.target.value as RecurrenceRule)}
                    className="w-full px-2.5 py-2 min-h-[40px] text-xs rounded-lg bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700"
                  >
                    <option value="none">{t.tasks.recurrenceNone}</option>
                    <option value="daily">{t.tasks.recurrenceDaily}</option>
                    <option value="weekly">{t.tasks.recurrenceWeekly}</option>
                    <option value="monthly">{t.tasks.recurrenceMonthly}</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.calendar.reminderLabel}
                  </label>
                  <select
                    value={formReminderMinutes}
                    onChange={(e) => setFormReminderMinutes(e.target.value)}
                    className="w-full px-2.5 py-2 min-h-[40px] text-xs rounded-lg bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700"
                  >
                    <option value="none">{t.tasks.noReminderOption}</option>
                    <option value="0">{t.tasks.atDueTime}</option>
                    <option value="15">{t.tasks.mins15Before}</option>
                    <option value="30">{t.tasks.mins30Before}</option>
                    <option value="60">{t.tasks.hour1Before}</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.calendar.linkedTaskLabel}
                  </label>
                  <select
                    value={formLinkedTaskId}
                    onChange={(e) => setFormLinkedTaskId(e.target.value)}
                    className="w-full px-2.5 py-2 min-h-[40px] text-xs rounded-lg bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700"
                  >
                    <option value="">{t.calendar.noLinkedTask}</option>
                    {tasksList.map((tk) => (
                      <option key={tk.id} value={tk.id}>
                        {tk.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {formError && (
                <p className="text-xs text-red-600 dark:text-red-400">{formError}</p>
              )}

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 min-h-[40px] rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-50 text-sm font-semibold cursor-pointer"
                >
                  {saving ? t.common.saving : t.common.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Event Confirmation */}
      {confirmDeleteEvent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-4">
            <h3 className="font-display text-base font-semibold text-slate-950 dark:text-white">
              {t.calendar.confirmDeleteTitle}
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {t.calendar.confirmDeleteBody} ({confirmDeleteEvent.title})
            </p>
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDeleteEvent(null)}
                className="px-4 py-2 min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="px-4 py-2 min-h-[38px] rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
              >
                {deleting ? t.common.loading : t.calendar.confirmDeleteAction}
              </button>
            </div>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}
