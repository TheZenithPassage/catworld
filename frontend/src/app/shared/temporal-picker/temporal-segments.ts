export type TemporalType = 'date' | 'time' | 'month' | 'datetime-local';
export type Part = 'day' | 'month' | 'year' | 'hour' | 'minute';
export type Parts = Record<Part, string>;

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
  switch (part) {
    case 'day': {
      const month = Number(p.month);
      if (month === 2) {
        const year = Number(p.year);
        return p.year.length < 4 || (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0))
          ? 29
          : 28;
      }
      return [4, 6, 9, 11].includes(month) ? 30 : 31;
    }
    case 'month':
      return 12;
    case 'year':
      return 9999;
    case 'hour':
      return 23;
    case 'minute':
      return 59;
  }
}

// Accept a complete local value (with or without separators), an ISO form value,
// or just the date/time portion of a combined control. Do not repair invalid dates.
export function pastedParts(type: TemporalType, text: string, current: Parts): Parts | null {
  const raw = text.trim();
  const next = { ...current };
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
