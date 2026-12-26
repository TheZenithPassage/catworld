import { inject } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import {
  distinctUntilChanged,
  EMPTY,
  filter,
  finalize,
  fromEvent,
  map,
  merge,
  pairwise,
  Subscription,
  type Observable,
  type Observer,
} from 'rxjs';

import { AuthSessionService } from '../../../core/auth/auth-session.service';

export function staySessionResumes(): Observable<void> {
  const auth = inject(AuthSessionService);
  return toObservable(auth.idle.state).pipe(
    pairwise(),
    filter(
      ([previous, current]) =>
        previous === 'locked' && current !== 'locked' && !!auth.authenticated(),
    ),
    map(() => undefined),
  );
}

export function stayForegroundReturns(document: Document): Observable<true> {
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

export class StayStatusReads {
  private active?: Subscription;
  private pendingRefresh?: (queued: boolean) => void;

  get refreshQueued(): boolean {
    return this.pendingRefresh !== undefined;
  }

  afterCurrent(refresh: (queued: boolean) => void): void {
    if (this.active) this.pendingRefresh = refresh;
    else refresh(false);
  }

  replace<T>(source: Observable<T>, observer: Partial<Observer<T>>): void {
    this.cancel();
    const active = new Subscription();
    this.active = active;
    active.add(
      source
        .pipe(
          finalize(() => {
            if (this.active !== active) return;
            this.active = undefined;
            const pending = this.pendingRefresh;
            this.pendingRefresh = undefined;
            pending?.(true);
          }),
        )
        .subscribe(observer),
    );
  }

  cancel(): void {
    const active = this.active;
    this.active = undefined;
    this.pendingRefresh = undefined;
    active?.unsubscribe();
  }
}
