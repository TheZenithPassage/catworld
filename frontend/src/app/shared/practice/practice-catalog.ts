import type { Exercise } from '../../core/practice/lesson';
import type { PracticeScope, PracticeCheckpoint } from '../../core/practice/practice-history';
import { canStudy, registerLessonTitles } from '../../core/practice/practice-sections';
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
registerLessonTitles(catalog);

export function studyPath(admin: boolean, scope: PracticeScope, continuing = false): Exercise[] {
  const permitted = catalog.filter(
    (task) =>
      canStudy(task.section, admin) &&
      (!task.drill || canStudy(task.drill, admin)) &&
      (admin ? !task.staffOnly : !task.adminOnly),
  );
  if (scope.startsWith('task:')) return permitted.filter((task) => task.drill === scope);
  const main = permitted.filter((task) => !task.optional);
  if (scope === 'full' || scope === 'calendar') return main;
  const section = main.filter(
    (t) => t.section === scope || (scope === 'arrivals' && t.section === 'intake'),
  );
  return continuing && section.length ? main.slice(main.indexOf(section[0])) : section;
}

export function recoveryIndex(tasks: Exercise[], date: string, saved?: PracticeCheckpoint | null) {
  if (!saved) return 0;
  const index = tasks.findIndex((t) => t.id === saved.pending);
  if (index < 0) return 0;
  return date === saved.referenceDate
    ? index
    : tasks.findIndex((t) => t.episode === tasks[index].episode);
}
