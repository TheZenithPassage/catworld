import { distinctUntilChanged, EMPTY, filter, fromEvent, map, merge, type Observable } from 'rxjs';

// Browsers can signal both focus and visibility for a single return. Neither
// event is operator activity. Mark resulting reads as background reads.
export function foregroundReturns(document: Document): Observable<true> {
  const window = document.defaultView;
  if (!window) return EMPTY;
  return merge(
    fromEvent(window, 'blur').pipe(map(() => false)),
    fromEvent(window, 'focus').pipe(map(() => true)),
    fromEvent(document, 'visibilitychange').pipe(map(() => document.visibilityState === 'visible')),
  ).pipe(
    distinctUntilChanged(),
    filter((foreground): foreground is true => foreground),
  );
}
