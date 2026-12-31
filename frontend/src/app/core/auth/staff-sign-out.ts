import { DOCUMENT } from '@angular/common';
import { DestroyRef, inject } from '@angular/core';

const SIGN_OUT = 'catworld.auth.last-sign-out';

// The timestamp carries no identity or session material. A suspended tab can
// miss a live notification and must still distinguish sign-out from timeout.
export class StaffSignOut {
  private readonly window = inject(DOCUMENT).defaultView;
  private readonly channel = this.openChannel();
  private observed = 0;

  constructor(receive: () => void) {
    const changed = (event: StorageEvent) => {
      if (event.key === SIGN_OUT && this.occurred()) receive();
    };
    this.window?.addEventListener('storage', changed);
    this.channel?.addEventListener('message', (event) => {
      if (typeof event.data === 'number' && event.data > this.observed) receive();
    });
    inject(DestroyRef).onDestroy(() => {
      this.window?.removeEventListener('storage', changed);
      this.channel?.close();
    });
  }

  begin(): void {
    this.observed = Math.max(Date.now(), this.lastSignOut());
  }

  occurred(): boolean {
    return this.lastSignOut() > this.observed;
  }

  announce(): void {
    const now = Math.max(Date.now(), this.observed + 1);
    try {
      this.window?.localStorage.setItem(SIGN_OUT, String(now));
    } catch {
      // Same-origin messages still reach other live tabs when storage is disabled.
    }
    this.channel?.postMessage(now);
  }

  private lastSignOut(): number {
    try {
      return Number(this.window?.localStorage.getItem(SIGN_OUT)) || 0;
    } catch {
      return 0;
    }
  }

  private openChannel(): BroadcastChannel | null {
    try {
      return this.window?.BroadcastChannel ? new this.window.BroadcastChannel(SIGN_OUT) : null;
    } catch {
      return null;
    }
  }
}
