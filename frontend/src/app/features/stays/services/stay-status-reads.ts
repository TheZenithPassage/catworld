import { finalize, Subscription, type Observable, type Observer } from 'rxjs';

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
