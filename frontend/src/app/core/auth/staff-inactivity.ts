import { DestroyRef, inject, signal } from '@angular/core';

import { StaffSessionResponse } from './auth.model';

const MINUTE = 60_000;

// A deadline protects the screen even when the network is down. Only a server
// response can move it forward, including when a second tab is in use.
export class StaffInactivity {
  private timer?: ReturnType<typeof setTimeout>;
  private expiresAt = 0;
  private warningAt = 0;
  private reportAfter = 0;
  private readonly phase = signal<'active' | 'warning' | 'locked'>('active');
  private readonly remaining = signal(0);

  readonly state = this.phase.asReadonly();
  readonly remainingSeconds = this.remaining.asReadonly();

  constructor(private readonly reconcile: () => Promise<boolean>) {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  update(response?: StaffSessionResponse): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    const remaining = response?.idleRemainingMillis;
    if (remaining == null) {
      this.expiresAt = 0;
      this.phase.set('active');
      this.remaining.set(0);
      return;
    }
    const now = Date.now();
    const timeout = response?.idleTimeoutMillis ?? 60 * MINUTE;
    this.expiresAt = now + remaining;
    this.warningAt = this.expiresAt - Math.min(5 * MINUTE, timeout / 12);
    this.reportAfter = this.expiresAt - timeout + Math.min(MINUTE, timeout / 5);
    this.schedule();
  }

  // Background tabs may have missed their scheduled callback while suspended.
  locked(): boolean {
    if (this.expiresAt && Date.now() >= this.expiresAt && this.phase() !== 'locked') {
      this.schedule();
    }
    return this.phase() === 'locked';
  }

  takeActivity(): boolean {
    if (
      !this.expiresAt ||
      this.locked() ||
      this.phase() !== 'active' ||
      Date.now() < this.reportAfter
    )
      return false;
    // Bound attempts even when requests fail while the operator is typing.
    this.reportAfter = Date.now() + MINUTE;
    return true;
  }

  private schedule(): void {
    clearTimeout(this.timer);
    const now = Date.now();
    const remaining = this.expiresAt - now;
    if (remaining <= 0) {
      this.remaining.set(0);
      this.phase.set('locked');
      return;
    }

    const warning = now >= this.warningAt;
    this.phase.set(warning ? 'warning' : 'active');
    this.remaining.set(warning ? Math.ceil(remaining / 1000) : 0);
    this.timer = setTimeout(
      () => {
        if (Date.now() >= this.expiresAt) {
          this.schedule();
          void this.reconcile();
        } else if (warning) {
          this.schedule();
        } else {
          // Check for more recent activity in any tab before interrupting work.
          // If this read stalls, the local lock still takes effect on time.
          const deadline = setTimeout(() => this.schedule(), this.expiresAt - Date.now());
          this.timer = deadline;
          void this.reconcile().finally(() => {
            if (this.timer === deadline) this.schedule();
          });
        }
      },
      warning ? Math.min(1000, remaining) : this.warningAt - now,
    );
  }
}
