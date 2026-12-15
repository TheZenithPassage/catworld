import {
  afterRenderEffect,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { Guidance } from './guidance';
import { HelpSymbol } from './help-symbol';

/** Follow the task's real targets. The caller decides which steps exist and when to advance. */
@Component({
  selector: 'app-task-guide',
  imports: [HelpSymbol, MatButton, MatIconButton],
  templateUrl: './task-guide.html',
  styleUrl: './task-guide.scss',
  host: {
    role: 'region',
    '[attr.aria-label]': 'copy().help',
    '[class.collapsed]': 'collapsed()',
    '[hidden]': '!!guidance.presentation()',
    '(keydown.escape)': 'exit.emit()',
  },
})
export class TaskGuide {
  readonly area = input.required<HTMLElement>();
  readonly step = input.required<string>();
  readonly index = input(0);
  readonly count = input(1);
  readonly title = input.required<string>();
  readonly body = input.required<string>();
  readonly note = input<string>();
  readonly exitLabel = input.required<string>();
  readonly move = output<-1 | 1>();
  readonly exit = output<void>();
  readonly collapsed = signal(false);
  readonly guidance = inject(Guidance);
  readonly copy = this.guidance.text;
  private readonly panel: HTMLElement = inject(ElementRef).nativeElement;
  private readonly root = document.documentElement;
  private targetHeight = 0;

  constructor() {
    effect(() => this.guidance.taskStep.set(this.step()));
    afterRenderEffect((cleanup) => {
      const area = this.area();
      const observer = new ResizeObserver(() => {
        this.position();
        this.showTarget(true);
      });
      observer.observe(area);
      const workspace = area.closest('main');
      if (workspace) observer.observe(workspace);
      observer.observe(this.panel);
      window.addEventListener('resize', this.position);
      window.visualViewport?.addEventListener('resize', this.position);
      document.addEventListener('focusin', this.revealFocus);
      cleanup(() => {
        observer.disconnect();
        window.removeEventListener('resize', this.position);
        window.visualViewport?.removeEventListener('resize', this.position);
        document.removeEventListener('focusin', this.revealFocus);
      });
    });
    afterRenderEffect((cleanup) => {
      this.step();
      this.collapsed();
      if (this.guidance.presentation()) return;
      this.position();
      // Wait until the step's bindings and the panel's footprint are both in the layout.
      const frame = requestAnimationFrame(() => this.showTarget());
      cleanup(() => cancelAnimationFrame(frame));
    });
    inject(DestroyRef).onDestroy(() => {
      this.guidance.taskStep.set(null);
      this.root.style.removeProperty('--task-guide-space');
    });
  }

  private readonly position = () => {
    const rect = this.area().getBoundingClientRect();
    const available = this.root.clientWidth - rect.right;
    const side = available >= 316;
    const width = side ? Math.min(364, available - 36) : Math.min(672, rect.width);
    const left = side ? rect.right + 18 : rect.left + (rect.width - width) / 2;
    this.panel.classList.toggle('beside', side);
    this.panel.style.width = width + 'px';
    this.panel.style.left = left + 'px';
    const keyboard = window.visualViewport;
    const bottom = keyboard ? Math.max(0, innerHeight - keyboard.height - keyboard.offsetTop) : 0;
    this.panel.style.setProperty('--keyboard', bottom + 'px');
    const space = side || this.panel.hidden ? 0 : this.panel.offsetHeight + 20 + bottom;
    this.root.style.setProperty('--task-guide-space', space + 'px');
    // A mobile keyboard can shrink the visible area after the control received focus.
    this.revealFocus();
  };

  private readonly revealFocus = () => {
    const field = document.activeElement;
    if (!field || !this.area().contains(field) || this.panel.contains(field)) return;
    if (this.panel.classList.contains('beside') || this.panel.hidden) return;
    const target = field.closest('mat-form-field') ?? field;
    if (target.getBoundingClientRect().bottom > this.panel.getBoundingClientRect().top - 8)
      target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  };

  private showTarget(onlyOnExpansion = false): void {
    if (this.panel.hidden) return;
    const targets = this.area().querySelectorAll<HTMLElement>('.cw-task-target');
    if (!targets.length) return;
    const first = targets[0],
      last = targets[targets.length - 1];
    const top = first.getBoundingClientRect().top;
    const bottom = last.getBoundingClientRect().bottom;
    const limit = this.panel.classList.contains('beside')
      ? innerHeight
      : this.panel.getBoundingClientRect().top;
    const grew = bottom - top > this.targetHeight + 1;
    this.targetHeight = bottom - top;
    // Revealing an option can add inputs below the fold. Leave unrelated edits alone.
    if (onlyOnExpansion && (!grew || top >= limit || bottom <= 0)) return;
    if (top >= 10 && bottom <= limit - 10) return;
    const tall = this.targetHeight > limit - 20;
    if (tall && document.activeElement?.closest('.cw-task-target')) return;
    const target = top < 10 || tall ? first : last;
    target.scrollIntoView?.({
      block: tall ? 'start' : 'nearest',
      inline: 'nearest',
      behavior: 'instant',
    });
  }
}
