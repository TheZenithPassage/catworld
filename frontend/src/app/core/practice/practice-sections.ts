import type { PracticeScope, PracticeCheckpoint } from './practice-history';

const paths: Record<string, PracticeScope> = {
  calendar: 'calendar',
  'operations/arrivals': 'arrivals',
  stays: 'stays',
  'stays/quote': 'quote',
  owners: 'owners',
  cats: 'cats',
  vets: 'vets',
  'operations/tasks': 'tasks',
  'cat-intake': 'intake',
  payments: 'payments',
  'sensitive-activity': 'history',
  'nightly-rates': 'rates',
  catalogs: 'catalogs',
  accounts: 'accounts',
};

export function scopeForRoute(url: string): PracticeScope | null {
  const path = url.split(/[?#]/)[0].slice(1);
  if (/^stays\/[^/]+\/pricing$/.test(path)) return 'pricing';
  return paths[path] ?? paths[path.split('/')[0]] ?? null;
}

export function canStudy(scope: PracticeScope, admin: boolean) {
  return (
    admin ||
    ![
      'intake',
      'payments',
      'history',
      'catalogs',
      'accounts',
      'task:review-cats',
      'task:extend-stay',
    ].includes(scope)
  );
}

type Name = { es: string; en: string };

const calendar: Record<string, Name> = {
  calendar: { es: 'Conocer el calendario', en: 'Explore the calendar' },
  'first-reservation': { es: 'Crear tu primera estadía', en: 'Create your first stay' },
  'returning-family': { es: 'Una familia que vuelve', en: 'A returning family' },
  'date-conflict': { es: 'Revisar las fechas de Luna', en: 'Check Luna’s dates' },
  'stay-detail': { es: 'Consultar una estadía', en: 'Check a stay' },
  'daily-summary': { es: 'Organizar el día', en: 'Plan the day' },
  'calendar-views': { es: 'Comparar las vistas', en: 'Compare calendar views' },
  'search-and-return': { es: 'Buscar en el calendario', en: 'Search the calendar' },
};

export function calendarPracticeTitle(saved: PracticeCheckpoint, language: 'es' | 'en') {
  return saved.scope === 'full' || saved.scope === 'calendar'
    ? calendar[saved.episode]?.[language]
    : undefined;
}
