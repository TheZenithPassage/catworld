import type { Exercise } from '../../core/practice/lesson';
import type { PracticeScope, PracticeCheckpoint } from '../../core/practice/practice-history';
import { canStudy, calendarPracticeTitle } from '../../core/practice/practice-sections';
import { quoteLessons } from '../../features/stays/practice/quote-lessons';
import { searchLessons } from '../../features/stays/practice/search-lessons';
import { peopleLessons } from '../../features/owners/people-lessons';
import { taskLessons, settingsLessons } from '../../features/operations-tasks/desk-lessons';
import { familyLessons } from '../../features/cat-intake/family-lessons';
import { financeLessons } from '../../features/stays/practice/finance-lessons';

const catalog: Exercise[] = [
  ...quoteLessons,
  ...searchLessons,
  ...peopleLessons,
  ...taskLessons,
  ...familyLessons,
  ...financeLessons,
  ...settingsLessons,
];

function orderedPath(scope: PracticeScope, continuing: boolean): Exercise[] {
  if (scope.startsWith('task:')) return catalog.filter((task) => task.drill === scope);
  const main = catalog.filter((task) => !task.optional);
  if (scope === 'full' || scope === 'calendar') return main;
  const section = main.filter(
    (task) => task.section === scope || (scope === 'arrivals' && task.section === 'intake'),
  );
  return continuing && section.length ? main.slice(main.indexOf(section[0])) : section;
}

export function studyPath(admin: boolean, scope: PracticeScope, continuing = false): Exercise[] {
  return orderedPath(scope, continuing).filter(
    (task) =>
      canStudy(task.section, admin) &&
      (!task.drill || canStudy(task.drill, admin)) &&
      (admin ? !task.staffOnly : !task.adminOnly),
  );
}

export function recoveryIndex(tasks: Exercise[], date: string, saved?: PracticeCheckpoint | null) {
  if (!saved) return 0;
  const index = tasks.findIndex((t) => t.id === saved.pending);
  if (index < 0) {
    // Locate the saved task before permission filtering so a role change cannot rewind a lesson.
    const ordered = orderedPath(saved.scope, !!saved.continuing);
    const pending = ordered.findIndex((task) => task.id === saved.pending);
    if (pending < 0) return 0;
    const next = ordered.slice(pending + 1).find((task) => tasks.includes(task));
    return next ? tasks.indexOf(next) : tasks.length;
  }
  return date === saved.referenceDate
    ? index
    : tasks.findIndex((t) => t.episode === tasks[index].episode);
}

export function resumeTitle(
  admin: boolean,
  date: string,
  saved: PracticeCheckpoint,
  language: 'es' | 'en',
): string | undefined {
  const calendar = calendarPracticeTitle(saved, language);
  if (calendar) return calendar;
  const tasks = studyPath(admin, saved.scope, saved.continuing);
  return tasks[recoveryIndex(tasks, date, saved)]?.title[language];
}
