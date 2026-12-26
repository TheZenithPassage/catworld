export type TemporalType = 'date' | 'time' | 'month' | 'datetime-local';
export type Part = 'day' | 'month' | 'year' | 'hour' | 'minute';
export type Parts = Record<Part, string>;

export interface IncompleteTemporalDraft {
  parts: Parts;
  rejectedCompletions: Part[];
}

export const groups: Record<TemporalType, Part[][]> = {
  date: [['day', 'month', 'year']],
  month: [['month', 'year']],
  time: [['hour', 'minute']],
  'datetime-local': [
    ['day', 'month', 'year'],
    ['hour', 'minute'],
  ],
};

export const width = (part: Part) => (part === 'year' ? 4 : 2);
export const pad = (part: Part, value: string) => value.padStart(width(part), '0');

const limits = {
  day: [1, 31],
  month: [1, 12],
  year: [1, 9999],
  hour: [0, 23],
  minute: [0, 59],
} as const;

export const minimum = (part: Part) => limits[part][0];

export function partValueInRange(part: Part, digits: string) {
  const [min, max] = limits[part];
  return Number(digits) >= min && Number(digits) <= max;
}

export function hasTwoDigitCompletion(part: Part, digit: string) {
  const tens = Number(digit) * 10;
  const [min, max] = limits[part];
  return tens <= max && tens + 9 >= min;
}

export function compactParts(
  keys: Part[],
  digits: string,
  shortFirst = false,
): Partial<Parts> | undefined {
  const parsed: Partial<Parts> = {};
  let offset = 0;
  for (const [index, part] of keys.entries()) {
    const first = digits[offset];
    const short =
      first &&
      width(part) === 2 &&
      index < keys.length - 1 &&
      partValueInRange(part, first) &&
      !hasTwoDigitCompletion(part, first);
    const size = short || (index === 0 && shortFirst) ? 1 : width(part);
    const value = digits.slice(offset, offset + size);
    if (value.length !== size || !partValueInRange(part, value)) return;
    parsed[part] = pad(part, value);
    offset += size;
  }
  return offset === digits.length ? parsed : undefined;
}

export function partsFromValue(type: TemporalType, value: string): Parts {
  const [date, time] = type === 'time' ? ['', value] : value.split('T');
  const [year = '', month = '', day = ''] = date.split('-');
  const [hour = '', minute = ''] = (time ?? '').split(':');
  return { day, month, year, hour, minute };
}

// Both the manual editor and the picker exchange local wall values, never instants.
export function candidate(type: TemporalType, p: Parts): string {
  if (!groups[type].every((group) => group.every((key) => p[key].length === width(key)))) return '';
  const month = p.year + '-' + p.month;
  const time = p.hour + ':' + p.minute;
  if (type === 'month') return month;
  if (type === 'time') return time;
  return month + '-' + p.day + (type === 'datetime-local' ? 'T' + time : '');
}

export function maximum(part: Part, p: Parts) {
  if (part !== 'day') return limits[part][1];
  const month = Number(p.month);
  if (month === 2) {
    const year = Number(p.year);
    return p.year.length < 4 || (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0))
      ? 29
      : 28;
  }
  return [4, 6, 9, 11].includes(month) ? 30 : limits.day[1];
}

// Accept a complete local value (with or without separators), an ISO form value,
// or just the date/time portion of a combined control. Do not repair invalid dates.
export function pastedParts(type: TemporalType, text: string): Partial<Parts> | null {
  const raw = text.trim();
  const next: Partial<Parts> = {};
  if (type === 'month') {
    const iso = /^(\d{4})-(\d{2})$/.exec(raw);
    const local = /^(\d{1,2})[/.-]?(\d{4})$/.exec(raw);
    if (!iso && !local) return null;
    next.year = iso?.[1] ?? local![2];
    next.month = pad('month', iso?.[2] ?? local![1]);
    return next;
  }
  const clock = /^(\d{1,2}):?(\d{2})$/.exec(raw);
  if (clock && type !== 'date') {
    next.hour = pad('hour', clock[1]);
    next.minute = clock[2];
    return next;
  }
  if (type === 'time') return null;
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?$/.exec(raw);
  const local =
    /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:\s+(\d{1,2}):?(\d{2}))?$/.exec(raw) ??
    /^(\d{2})(\d{2})(\d{4})(?:(\d{2})(\d{2}))?$/.exec(raw);
  const match = iso ?? local;
  if (!match || (match[4] && type === 'date')) return null;
  next.day = pad('day', match[iso ? 3 : 1]);
  next.month = pad('month', match[2]);
  next.year = match[iso ? 1 : 3];
  if (match[4]) {
    next.hour = pad('hour', match[4]);
    next.minute = match[5];
  }
  return next;
}
