import { DestroyRef, inject, signal } from '@angular/core';

const MAX_PAUSE_SECONDS = 300;
const SECOND = 1_000;

export class StaffPasswordPaused extends Error {}

// Local feedback only. The server decides whether the next attempt is allowed.
export class StaffPasswordPause {
  private readonly deadlines = new Map<string, number>();
  private readonly revision = signal(0);
  private timer?: ReturnType<typeof setTimeout>;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  seconds(username: string): number {
    this.revision();
    const deadline = this.deadlines.get(this.key(username));
    return deadline ? Math.max(0, Math.ceil((deadline - Date.now()) / SECOND)) : 0;
  }

  start(username: string, retryAfter: string | null): boolean {
    const seconds = Number(retryAfter);
    if (!Number.isInteger(seconds) || seconds < 1 || seconds > MAX_PAUSE_SECONDS) return false;
    this.deadlines.set(this.key(username), Date.now() + seconds * SECOND);
    this.refresh();
    return true;
  }

  private refresh(): void {
    clearTimeout(this.timer);
    const now = Date.now();
    for (const [username, deadline] of this.deadlines) {
      if (deadline <= now) this.deadlines.delete(username);
    }
    this.revision.update((value) => value + 1);
    if (this.deadlines.size) this.timer = setTimeout(() => this.refresh(), SECOND);
  }

  private key(username: string): string {
    return username.trim().toLowerCase();
  }
}
