import {
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatMenu, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import { MatDialog } from '@angular/material/dialog';
import { AuthSessionService } from '../../core/auth/auth-session.service';
import { Guidance, HelpPreferences, Welcome } from './guidance';
import { HelpSymbol } from './help-symbol';
import { HelpTopic } from './guidance.translations';
import { PracticeAccess } from '../../core/practice/practice-access';
import { I18nService } from '../../core/i18n/i18n.service';

const PRACTICE_MENU = {
  es: {
    full: 'Recorrido completo de práctica',
    calendar: 'Practicar con el calendario',
    hint: 'Podés repetir el recorrido desde Ayuda.',
    dismiss: 'Entendido',
  },
  en: {
    full: 'Full practice tour',
    calendar: 'Practice using the calendar',
    hint: 'Open Help to practice again at any time.',
    dismiss: 'Got it',
  },
};

@Component({
  selector: 'app-section-help',
  imports: [HelpSymbol, MatButton, MatMenu, MatMenuItem, MatMenuTrigger],
  template: ` <button
      #origin
      mat-stroked-button
      type="button"
      class="help-entry"
      [class.practice-origin]="showHint()"
      [matMenuTriggerFor]="options"
      (menuOpened)="refreshPreference()"
    >
      <app-help-symbol matButtonIcon [outlined]="true" />{{ copy().help }}
    </button>
    <mat-menu #options="matMenu">
      @if (practice?.enabled()) {
        <button mat-menu-item type="button" (click)="practice?.open('full')">
          {{ practiceCopy().full }}
        </button>
        @if (section() === 'calendar') {
          <button mat-menu-item type="button" (click)="practice?.open('calendar')">
            {{ practiceCopy().calendar }}
          </button>
        }
      } @else if (welcome(); as greeting) {
        <button mat-menu-item type="button" (click)="start('welcome')">{{ greeting.menu }}</button>
      }
      @if (intro().length && (!practice?.enabled() || section() !== 'calendar')) {
        <button mat-menu-item type="button" (click)="start('tour')">
          {{ manualTour() ?? welcome()?.start ?? copy().intro }}
        </button>
      }
      @if (!manualTour() || intro().length > 1) {
        <button mat-menu-item type="button" (click)="start('markers')">{{ copy().points }}</button>
      }
      @if (taskLabel() && !practice?.enabled()) {
        <button mat-menu-item type="button" (click)="task.emit()">{{ taskLabel() }}</button>
      }
      @if (user() && !practice?.enabled()) {
        <button mat-menu-item type="button" (click)="suppress(!disabled())">
          {{ disabled() ? copy().enable : copy().disable }}
        </button>
      }
    </mat-menu>
    @if (showHint()) {
      <span role="status" class="practice-hint"
        >{{ practiceCopy().hint }}
        <button mat-button type="button" (click)="showHint.set(false)">
          {{ practiceCopy().dismiss }}
        </button></span
      >
    }`,
  styles: `
    :host {
      position: relative;
      display: inline-flex;
      vertical-align: middle;
    }
    app-help-symbol {
      margin-inline-end: 0.4rem;
    }
    .practice-origin {
      outline: 2px solid var(--color-primary);
      outline-offset: 3px;
    }
    .practice-hint {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.5rem;
      flex-wrap: wrap;
      position: fixed;
      z-index: 20;
      inset: auto 1rem 1.5rem;
      width: fit-content;
      max-width: calc(100vw - 2rem);
      margin-inline: auto;
      background: var(--color-surface-alt);
      color: var(--color-text);
      box-shadow: var(--floating-shadow);
      border: 1px solid var(--color-floating-edge);
      border-radius: var(--radius-md);
      padding: 0.65rem 1rem;
      white-space: normal;
      text-align: center;
      font: var(--mat-sys-body-medium);
    }
    @media (max-width: 767px) {
      .practice-hint {
        bottom: calc(5.5rem + env(safe-area-inset-bottom));
      }
    }
  `,
})
export class SectionHelp {
  readonly section = input.required<string>();
  readonly intro = input<readonly HelpTopic[]>([]);
  readonly welcome = input<Welcome>();
  readonly manualTour = input<string>();
  readonly ready = input(true);
  readonly taskLabel = input<string>();
  readonly task = output<void>();
  protected readonly practice = inject(PracticeAccess, { optional: true });
  private readonly i18n = inject(I18nService);
  protected readonly practiceCopy = computed(() => PRACTICE_MENU[this.i18n.language()]);
  protected readonly showHint = signal(false);
  private readonly origin = viewChild.required('origin', { read: ElementRef<HTMLButtonElement> });
  private readonly guidance = inject(Guidance);
  private readonly preferences = inject(HelpPreferences);
  private readonly auth = inject(AuthSessionService);
  private readonly dialog = inject(MatDialog, { optional: true });
  readonly copy = this.guidance.text;
  readonly disabled = signal(false);
  private opened = false;

  constructor() {
    afterRenderEffect((onCleanup) => {
      if (this.practice?.enabled()) {
        if (this.practice.hint() && !this.practice.active()) {
          this.practice.hint.set(false);
          this.showHint.set(true);
        }
        if (this.showHint()) {
          const timer = setTimeout(() => this.showHint.set(false), 7200);
          onCleanup(() => clearTimeout(timer));
        }
        return;
      }
      const username = this.user();
      if (
        this.opened ||
        !username ||
        !!this.manualTour() ||
        !this.ready() ||
        !this.intro().length ||
        this.dialog?.openDialogs?.length
      )
        return;
      this.opened = true;
      if (this.preferences.firstVisit(username, this.section()))
        this.start(this.welcome() ? 'welcome' : 'tour', true);
    });
    const host = inject(ElementRef<HTMLElement>).nativeElement;
    inject(DestroyRef).onDestroy(() => {
      if (host.contains(this.guidance.presentation()?.origin ?? null)) this.guidance.close(false);
    });
  }

  user(): string {
    return this.auth.authenticated?.()?.username ?? '';
  }
  refreshPreference(): void {
    this.showHint.set(false);
    this.disabled.set(this.preferences.disabled(this.user()));
  }
  suppress(disabled: boolean): void {
    this.preferences.setDisabled(this.user(), disabled);
    this.refreshPreference();
  }
  start(mode: 'welcome' | 'tour' | 'markers', automatic = false): void {
    this.opened = true;
    const label = this.taskLabel();
    this.guidance.begin(
      {
        origin: this.origin().nativeElement,
        topics: this.intro(),
        welcome: this.welcome(),
        automatic,
        disable: (value) => this.suppress(value),
        task: label ? { label, start: () => this.task.emit() } : undefined,
      },
      mode,
    );
  }
}
