import type { PracticeCard } from '../../../shared/practice/practice-stage';
import type { CalendarPracticeScenario } from './calendar-practice-scenario';

// Reserve the upcoming rows before the first booking is drawn. FullCalendar
// sizes a week from its busiest day, including labels that are still invisible.
export function reservePracticeRows(grid: HTMLElement, scenario: CalendarPracticeScenario) {
  const visits = [scenario.firstVisit, ...Object.values(scenario.supportingVisits)];
  for (const cell of grid.querySelectorAll<HTMLElement>(
    '.fc-daygrid-day[data-date]:not(.fc-day-other)',
  )) {
    const date = cell.dataset['date']!;
    const occupants = visits.filter(
      ({ booking }) => booking.startAt.slice(0, 10) <= date && date <= booking.endAt.slice(0, 10),
    );
    if (!occupants.length) continue;
    const groups = occupants.filter(({ family }) => scenario.families[family].cats.length > 1);
    cell.style.setProperty('--practice-visits', String(occupants.length));
    cell.style.setProperty('--practice-groups', String(groups.length));
  }
}

function practiceViewport() {
  const viewport = window.visualViewport;
  const top = viewport?.offsetTop ?? 0;
  const footer = parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom) || 0;
  return { top, bottom: top + (viewport?.height ?? window.innerHeight) - footer };
}

// Keep the spotlight on the visible portion of the month. The full grid can extend
// behind fixed navigation. Its cells must still be free to scroll and reflow.
export function trackPracticeOverview(grid: HTMLElement, overview: HTMLElement) {
  const listeners = new AbortController();
  const update = () => {
    const { top, bottom } = practiceViewport();
    const bounds = grid.getBoundingClientRect();
    overview.style.top = Math.max(0, top - bounds.top) + 'px';
    overview.style.bottom = Math.max(0, bounds.bottom - bottom) + 'px';
  };
  const resize = new ResizeObserver(update);
  // The filters can move the grid without resizing it. Observe their shared
  // layout as well. The inline Angular host has no observable box of its own.
  resize.observe(grid.closest('.calendar-page')!);
  resize.observe(grid);
  for (const viewport of [window, window.visualViewport]) {
    for (const event of ['scroll', 'resize']) {
      viewport?.addEventListener(event, update, { passive: true, signal: listeners.signal });
    }
  }
  update();
  return () => {
    listeners.abort();
    resize.disconnect();
  };
}

export function practiceVisits(grid: HTMLElement) {
  return Array.from(grid.querySelectorAll<HTMLElement>('[data-practice-stay]')).filter(
    (el) => el.offsetHeight && getComputedStyle(el).visibility === 'visible',
  );
}

export function framePracticeVisits(grid: HTMLElement, featured: string | null) {
  const visits = practiceVisits(grid);
  if (!visits.length) return visits;
  const { top, bottom } = practiceViewport();
  const heading = grid.querySelector('thead')?.getBoundingClientRect().height ?? 0;
  const gap = visits[0].offsetHeight / 2;
  const availableTop = top + heading + gap;
  const availableBottom = bottom - gap;
  const bounds = visits.map((visit) => visit.getBoundingClientRect());
  let first = Math.min(...bounds.map((rect) => rect.top));
  let last = Math.max(...bounds.map((rect) => rect.bottom));
  if (last - first > availableBottom - availableTop) {
    const index = visits.findIndex((visit) => visit.dataset['practiceStay'] === featured);
    const anchor = bounds[Math.max(0, index)];
    first = anchor.top;
    last = anchor.bottom;
  }
  const delta = Math.min(0, first - availableTop) || Math.max(0, last - availableBottom);
  if (delta) window.scrollBy({ top: delta, behavior: 'instant' });
  return visits;
}

export async function playPracticeVisits(
  overview: HTMLElement,
  effects: Animation[],
  show: (card: PracticeCard) => void,
) {
  if (!effects.length) return;
  await new Promise<void>((resolve) => {
    show({ body: '', target: overview, presentation: 'panorama', onHighlighted: resolve });
  });
  // The target or the run can disappear while the spotlight is moving.
  const ready = effects.filter((effect) => effect.playState === 'paused');
  for (const effect of ready) effect.play();
  await Promise.allSettled(ready.map((effect) => effect.finished));
}
