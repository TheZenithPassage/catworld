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

import { AuthSessionService } from '../../core/auth/auth-session.service';
import { RuntimeConfigService } from '../../core/config/runtime-config.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { practiceMotion } from './practice-motion';
import { practiceFrame } from './practice-stage';
import { PRACTICE_WELCOME_COPY } from './practice-welcome.translations';

export type WelcomeMode =
  | 'welcome'
  | 'resume'
  | 'preparing'
  | 'capacity'
  | 'restricted'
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
  protected readonly entrance = practiceMotion.logo;
  readonly mode = input.required<WelcomeMode>();
  readonly opening = input(false);
  readonly fullTutorial = input(true);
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
  protected readonly demoMode = inject(RuntimeConfigService).demoMode;
  protected readonly copy = computed(() => PRACTICE_WELCOME_COPY[this.i18n.language()]);
  protected readonly showPreparationMessage = signal(false);

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly focusTarget = viewChild.required<ElementRef<HTMLElement>>('focusTarget');
  private readonly mark = viewChild<ElementRef<HTMLElement>>('mark');
  private readonly frame = viewChild<ElementRef<HTMLElement>>('frame');
  private readonly curtain = viewChild<ElementRef<HTMLElement>>('curtain');
  private readonly revealing = signal(false);

  // Keep the modal (including its exit) in place until the live target is framed.
  async reveal(target: HTMLElement) {
    const mark = this.mark()?.nativeElement;
    const frame = this.frame()?.nativeElement;
    const curtain = this.curtain()?.nativeElement;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!mark?.animate || !frame || !curtain || reduced.matches) return;
    this.revealing.set(true);
    try {
      await Promise.allSettled(mark.getAnimations().map((effect) => effect.finished));
      if (!mark.isConnected || !target.isConnected || reduced.matches) return;
      const { stagePadding, stageRadius } = practiceFrame;
      const start = mark.getBoundingClientRect();
      const duration = practiceMotion.calendarReveal;
      const timing = { duration, fill: 'forwards' as const, easing: 'ease-in-out' };
      curtain.animate([{ opacity: 1 }, { opacity: 0, offset: 0.8 }, { opacity: 0 }], timing);
      mark.animate([{ opacity: 1 }, { opacity: 0, scale: 0.78 }], {
        ...timing,
        duration: duration * 0.58,
      });
      const ring = frame.animate(
        [{ opacity: 0 }, { opacity: 1, offset: 0.14 }, { opacity: 1 }],
        timing,
      );
      // The grid can move during the reveal, even without a window resize.
      while (frame.isConnected && target.isConnected && !reduced.matches) {
        const progress = ring.effect!.getComputedTiming().progress ?? 1;
        const end = target.getBoundingClientRect();
        const mix = (from: number, to: number) => from + progress * (to - from);
        frame.style.translate = `${mix(start.left, end.left) - stagePadding}px ${mix(start.top, end.top) - stagePadding}px`;
        frame.style.width = mix(start.width, end.width) + 2 * stagePadding + 'px';
        frame.style.height = mix(start.height, end.height) + 2 * stagePadding + 'px';
        frame.style.borderRadius = mix(start.width / 4, stageRadius) + 'px';
        if (progress === 1) break;
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      }
    } finally {
      this.revealing.set(false);
    }
  }

  constructor() {
    const destroyRef = inject(DestroyRef);
    const auth = inject(AuthSessionService);
    afterRenderEffect({
      write: () => {
        if (auth.idle.state() !== 'active') return;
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
      if (this.mode() === 'preparing' && !this.revealing()) {
        const timer = setTimeout(() => this.showPreparationMessage.set(true), this.entrance + 600);
        onCleanup(() => clearTimeout(timer));
      }
    });
  }
}
