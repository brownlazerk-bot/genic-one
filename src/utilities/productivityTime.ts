export function getSafeTimezone(tz?: string | null): string {
  const candidate = (tz || '').trim();
  if (candidate) {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: candidate }).format(new Date());
      return candidate;
    } catch {
      // Fallback below
    }
  }
  return 'Africa/Kigali';
}

export function getZonedParts(date: Date, timezone: string): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
} {
  const tz = getSafeTimezone(timezone);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value || '0');

  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour') === 24 ? 0 : get('hour'),
    minute: get('minute'),
  };
}

export function getTodayYmdInTimezone(timezone: string, reference: Date = new Date()): string {
  const p = getZonedParts(reference, timezone);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

export function isoToLocalInputs(
  iso: string | null,
  timezone: string
): { date: string; time: string } {
  if (!iso) return { date: '', time: '' };
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return { date: '', time: '' };
  const p = getZonedParts(parsed, timezone);
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    date: `${p.year}-${pad(p.month)}-${pad(p.day)}`,
    time: `${pad(p.hour)}:${pad(p.minute)}`,
  };
}

export function zonedDateTimeToUtcIso(
  dateStr: string,
  timeStr: string,
  timezone: string
): string | null {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!dm) return null;
  const year = Number(dm[1]);
  const month = Number(dm[2]);
  const day = Number(dm[3]);

  let hour = 0;
  let minute = 0;
  if (timeStr.trim()) {
    const tm = /^(\d{1,2}):(\d{2})$/.exec(timeStr.trim());
    if (!tm) return null;
    hour = Number(tm[1]);
    minute = Number(tm[2]);
  }

  const tz = getSafeTimezone(timezone);
  const utcGuess = new Date(Date.UTC(year, month - 1, day, hour, minute, 0, 0));
  const tzStr = utcGuess.toLocaleString('en-US', { timeZone: tz });
  const utcStr = utcGuess.toLocaleString('en-US', { timeZone: 'UTC' });
  const offsetMs = new Date(tzStr).getTime() - new Date(utcStr).getTime();
  return new Date(utcGuess.getTime() - offsetMs).toISOString();
}

export function addDaysToYmd(ymd: string, deltaDays: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return ymd;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + deltaDays));
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function formatDateTimeInTimezone(
  iso: string | null,
  timezone: string,
  options?: { includeTime?: boolean; locale?: string }
): string {
  if (!iso) return '';
  const tz = getSafeTimezone(timezone);
  try {
    return new Intl.DateTimeFormat(options?.locale || undefined, {
      timeZone: tz,
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      ...(options?.includeTime !== false ? { hour: '2-digit', minute: '2-digit' } : {}),
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function formatTimeOnlyInTimezone(iso: string, timezone: string): string {
  const tz = getSafeTimezone(timezone);
  try {
    return new Intl.DateTimeFormat(undefined, {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return '';
  }
}
