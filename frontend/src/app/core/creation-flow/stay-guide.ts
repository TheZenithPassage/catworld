import { NavigationEnd, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Injectable, computed, inject, signal } from '@angular/core';
import { I18nService } from '../i18n/i18n.service';
import { STAY_GUIDE_TEXT } from './stay-guide.translations';

export type StayStep = 'owner' | 'cats' | 'dates' | 'transfer' | 'price' | 'deposit' | 'save';

// Only the current explanation lives here. CreationFlowService keeps the actual draft.
@Injectable({ providedIn: 'root' })
export class StayGuide {
  private readonly i18n = inject(I18nService);
  readonly text = computed(() => STAY_GUIDE_TEXT[this.i18n.language()]);
  readonly step = signal<StayStep | null>(null);
  readonly saved = signal<string | null>(null);

  constructor() {
    inject(Router)
      .events.pipe(takeUntilDestroyed())
      .subscribe((event) => {
        if (event instanceof NavigationEnd)
          this.onPage(event.urlAfterRedirects.split(/[?#]/, 1)[0]);
      });
  }

  start(owner = false, cats = false): void {
    this.saved.set(null);
    this.step.set(!owner ? 'owner' : cats ? 'dates' : 'cats');
  }
  finish(): void {
    this.step.set(null);
    this.saved.set(null);
  }
  onPage(path: string): void {
    if (!['/stays/new', '/owners/new', '/cats/new', '/vets/new'].includes(path))
      this.step.set(null);
    if (path !== '/calendar') this.saved.set(null);
  }
}
