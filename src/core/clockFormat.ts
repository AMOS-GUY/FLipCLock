export interface ClockFormatOptions {
  hour12: boolean;
  showSeconds: boolean;
  leadingZero: boolean;
  /** IANA zone, or undefined for the system zone. */
  timeZone?: string;
}

export interface ClockParts {
  hours: string;
  minutes: string;
  seconds: string;
  period: 'AM' | 'PM' | null;
}

const partFormatters = new Map<string, Intl.DateTimeFormat>();

function partsFormatter(timeZone?: string): Intl.DateTimeFormat {
  const key = timeZone ?? '';
  let f = partFormatters.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
      hourCycle: 'h23',
      timeZone,
    });
    partFormatters.set(key, f);
  }
  return f;
}

/** Hour/minute/second fields of `date` in the requested zone (24h). */
export function zonedTime(date: Date, timeZone?: string): { h: number; m: number; s: number } {
  let h = 0;
  let m = 0;
  let s = 0;
  for (const part of partsFormatter(timeZone).formatToParts(date)) {
    if (part.type === 'hour') h = Number(part.value) % 24;
    else if (part.type === 'minute') m = Number(part.value);
    else if (part.type === 'second') s = Number(part.value);
  }
  return { h, m, s };
}

export function getClockParts(date: Date, opts: ClockFormatOptions): ClockParts {
  const { h, m, s } = zonedTime(date, opts.timeZone);
  let hourValue = h;
  let period: ClockParts['period'] = null;
  if (opts.hour12) {
    period = h < 12 ? 'AM' : 'PM';
    hourValue = h % 12 === 0 ? 12 : h % 12;
  }
  const hours = String(hourValue).padStart(2, opts.leadingZero ? '0' : ' ');
  return {
    hours,
    minutes: String(m).padStart(2, '0'),
    seconds: String(s).padStart(2, '0'),
    period,
  };
}

/** Flip-display text such as "09:41" or "09:41:07". A space renders as a blank card. */
export function formatClockText(date: Date, opts: ClockFormatOptions): string {
  const p = getClockParts(date, opts);
  return opts.showSeconds ? `${p.hours}:${p.minutes}:${p.seconds}` : `${p.hours}:${p.minutes}`;
}

const dateFormatters = new Map<string, Intl.DateTimeFormat>();

export function formatDateLine(
  date: Date,
  opts: { showDate: boolean; showWeekday: boolean; timeZone?: string; locale?: string },
): string {
  if (!opts.showDate && !opts.showWeekday) return '';
  const key = `${opts.locale ?? ''}|${opts.timeZone ?? ''}|${opts.showDate}|${opts.showWeekday}`;
  let f = dateFormatters.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(opts.locale, {
      weekday: opts.showWeekday ? 'long' : undefined,
      day: opts.showDate ? 'numeric' : undefined,
      month: opts.showDate ? 'long' : undefined,
      timeZone: opts.timeZone,
    });
    dateFormatters.set(key, f);
  }
  return f.format(date);
}

export function systemTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}

/** Zone label like "Singapore · GMT+8". */
export function timeZoneLabel(date: Date, timeZone?: string): string {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'short' }).formatToParts(date);
  const zone = parts.find((p) => p.type === 'timeZoneName')?.value ?? '';
  const city = (timeZone ?? systemTimeZone()).split('/').pop()?.replace(/_/g, ' ') ?? '';
  return city && city !== zone ? `${city} · ${zone}` : zone;
}

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function listTimeZones(): string[] {
  const intl = Intl as unknown as { supportedValuesOf?: (k: string) => string[] };
  try {
    const zones = intl.supportedValuesOf?.('timeZone');
    if (zones && zones.length) return zones;
  } catch {
    /* fall through to a curated list */
  }
  return [
    'UTC', 'Europe/London', 'Europe/Berlin', 'Europe/Paris', 'America/New_York', 'America/Chicago',
    'America/Denver', 'America/Los_Angeles', 'America/Sao_Paulo', 'Asia/Dubai', 'Asia/Kolkata',
    'Asia/Singapore', 'Asia/Shanghai', 'Asia/Tokyo', 'Australia/Sydney', 'Pacific/Auckland',
  ];
}
