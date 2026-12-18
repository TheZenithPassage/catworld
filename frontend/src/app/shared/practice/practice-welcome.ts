import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  DestroyRef,
  ElementRef,
  afterRenderEffect,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { MatButton } from '@angular/material/button';

import { I18nService } from '../../core/i18n/i18n.service';
import { PRACTICE_WELCOME_COPY } from './practice-welcome.translations';

export const PRACTICE_ENTRANCE_MS = 1000;

export type WelcomeMode =
  | 'welcome'
  | 'resume'
  | 'preparing'
  | 'capacity'
  | 'error'
  | 'exit'
  | 'restart'
  | 'section'
  | 'expired';

@Component({
  selector: 'app-practice-welcome',
  imports: [MatButton, NgTemplateOutlet],
  templateUrl: './practice-welcome.html',
  styleUrl: './practice-welcome.scss',
})
export class PracticeWelcome {
  protected readonly entrance = PRACTICE_ENTRANCE_MS;
  readonly mode = input.required<WelcomeMode>();
  readonly nextSection = input('');
  readonly persistent = input(true);
  readonly begin = output<void>();
  readonly decline = output<void>();
  readonly resume = output<void>();
  readonly restart = output<void>();
  readonly leave = output<void>();
  readonly stay = output<void>();
  readonly retry = output<void>();

  private readonly i18n = inject(I18nService);
  protected readonly copy = computed(() => PRACTICE_WELCOME_COPY[this.i18n.language()]);
  protected readonly showPreparationMessage = signal(false);

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly focusTarget = viewChild.required<ElementRef<HTMLElement>>('focusTarget');

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterRenderEffect({
      write: () => {
        this.mode();
        const dialog = this.dialog().nativeElement;
        if (!dialog.open) {
          dialog.showModal();
          destroyRef.onDestroy(() => dialog.close());
        }
        dialog.scrollTop = 0;
        this.focusTarget().nativeElement.focus({ preventScroll: true });
      },
    });

    effect((onCleanup) => {
      this.showPreparationMessage.set(false);
      if (this.mode() === 'preparing') {
        const timer = setTimeout(
          () => this.showPreparationMessage.set(true),
          PRACTICE_ENTRANCE_MS + 600,
        );
        onCleanup(() => clearTimeout(timer));
      }
    });
  }
}
