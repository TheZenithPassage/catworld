import { CdkOverlayOrigin } from '@angular/cdk/overlay';
import { NgTemplateOutlet } from '@angular/common';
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
  TemplateRef,
  viewChild,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatMenu, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import { AuthSessionService } from '../../core/auth/auth-session.service';
import { Guidance, HelpPreferences, Welcome } from './guidance';
import { HelpSymbol } from './help-symbol';
import { HelpTopic } from './guidance.translations';
import { ContextHelpCard, HelpQuestion } from './context-help';
import { PracticeAccess } from '../../core/practice/practice-access';
import { I18nService } from '../../core/i18n/i18n.service';

const PRACTICE_MENU = {
  es: {
    full: 'Tutorial completo',
    section: 'Practicar esta sección',
    resume: 'Reanudar',
    resumeFull: 'Continuar tutorial',
    resumeSection: 'Reanudar sección',
    restart: 'Reiniciar el tutorial completo',
    restartSection: 'Reiniciar la práctica de esta sección',
    continue: 'Continuar después del calendario',
    showContext: 'Mostrar ayuda contextual',
    hideContext: 'Ocultar ayuda contextual',
    hint: 'Podés repetir el tutorial desde Ayuda.',
    openHelp: 'Abrir Ayuda',
    dismiss: 'Entendido',
  },
  en: {
    full: 'Full tutorial',
    section: 'Practice this section',
    resume: 'Resume',
    resumeFull: 'Continue tutorial',
    resumeSection: 'Resume section',
    restart: 'Restart the full tutorial',
    restartSection: 'Restart this section’s practice',
    continue: 'Continue after the calendar',
    showContext: 'Show contextual help',
    hideContext: 'Hide contextual help',
    hint: 'Open Help to practice again at any time.',
    openHelp: 'Open Help',
    dismiss: 'Got it',
  },
};

@Component({
  selector: 'app-section-help',
  imports: [
    CdkOverlayOrigin,
    ContextHelpCard,
    HelpSymbol,
    MatButton,
    MatMenu,
    MatMenuItem,
    MatMenuTrigger,
    NgTemplateOutlet,
  ],
  host: { '[hidden]': 'practice?.active()' },
  template: ` <button
      #origin
      #helpAnchor="cdkOverlayOrigin"
      #menuTrigger="matMenuTrigger"
      cdkOverlayOrigin
      mat-button
      type="button"
      class="help-entry"
      [matMenuTriggerFor]="options"
      (menuOpened)="refreshPreference()"
      (focusout)="helpCard.closeWhenFocusLeaves($event)"
    >
      <app-help-symbol matButtonIcon [outlined]="true" />{{ copy().help }}
    </button>
    <mat-menu #options="matMenu">
      @if (practice; as access) {
        @if (access.enabled()) {
          @for (saved of resumable(); track saved.scope) {
            <button
              mat-menu-item
              type="button"
              [disabled]="access.entryBlocked()"
              (click)="access.resume(saved.scope)"
            >
              {{
                saved.scope === 'full'
                  ? practiceCopy().resumeFull
                  : saved.scope.startsWith('task:')
                    ? practiceCopy().resume
                    : practiceCopy().resumeSection
              }}
              · {{ saved.title }}
            </button>
          }
          @if (access.legacyCalendarFinished()) {
            <button
              mat-menu-item
              type="button"
              [disabled]="access.entryBlocked()"
              (click)="access.continueAfterCalendar()"
            >
              {{ practiceCopy().continue }}
            </button>
          }
          @if (practiceSection(); as scope) {
            @if (access.hasProgress(scope)) {
              <button
                mat-menu-item
                type="button"
                [disabled]="access.entryBlocked()"
                (click)="access.restart(scope)"
              >
                {{ practiceCopy().restartSection }}
              </button>
            } @else {
              <button
                mat-menu-item
                type="button"
                [disabled]="access.entryBlocked()"
                (click)="access.open(scope)"
              >
                {{ practiceCopy().section }}
              </button>
            }
          }
          @if (access.canPractice('full')) {
            @if (access.hasProgress('full')) {
              <button
                mat-menu-item
                type="button"
                [disabled]="access.entryBlocked()"
                (click)="access.restart('full')"
              >
                {{ practiceCopy().restart }}
              </button>
            } @else {
              <button
                mat-menu-item
                type="button"
                [disabled]="access.entryBlocked()"
                (click)="access.open('full')"
              >
                {{ practiceCopy().full }}
              </button>
            }
          }
        }
      }
      @if (!practice?.enabled()) {
        @if (welcome(); as greeting) {
          <button mat-menu-item type="button" (click)="start('welcome')">
            {{ greeting.menu }}
          </button>
        }
        @if (intro().length) {
          <button mat-menu-item type="button" (click)="start('tour')">
            {{ manualTour() ?? welcome()?.start ?? copy().intro }}
          </button>
          @if (!manualTour() || intro().length > 1) {
            <button mat-menu-item type="button" (click)="start('markers')">
              {{ copy().points }}
            </button>
          }
        }
        @if (taskLabel()) {
          <button mat-menu-item type="button" (click)="task.emit()">{{ taskLabel() }}</button>
        }
        @if (user() && intro().length && !manualTour()) {
          <button mat-menu-item type="button" (click)="suppress(!disabled())">
            {{ disabled() ? copy().enable : copy().disable }}
          </button>
        }
      }
      @for (question of questions(); track question.topic) {
        <button type="button" mat-menu-item (click)="selectedQuestion.set(question)">
          {{ copy().topics[question.topic].title }}
        </button>
      }
      @if (user()) {
        <button mat-menu-item type="button" (click)="toggleContext()">
          {{ contextHidden() ? practiceCopy().showContext : practiceCopy().hideContext }}
        </button>
      }
    </mat-menu>
    <app-context-help-card #helpCard [anchor]="helpAnchor" [(question)]="selectedQuestion" />
    @if (showHint() && !separateReminder()) {
      <ng-container [ngTemplateOutlet]="reminderContent" />
    }
    <ng-template #reminderContent>
      <div class="practice-hint">
        <span role="status">{{ practiceCopy().hint }}</span>
        <div class="practice-hint-actions">
          <button mat-stroked-button type="button" (click)="menuTrigger.openMenu()">
            {{ practiceCopy().openHelp }}
          </button>
          <button mat-button type="button" (click)="dismissHint()">
            {{ practiceCopy().dismiss }}
          </button>
        </div>
      </div>
    </ng-template>`,
  styles: `
    :host {
      position: relative;
      display: inline-flex;
      vertical-align: middle;
      max-inline-size: 100%;
    }
    :host([hidden]) {
      display: none;
    }
    :host(:has(.practice-hint)) {
      flex-direction: column;
      align-items: center;
      gap: 0.5rem;
      min-inline-size: 0;
    }
    app-help-symbol {
      margin-inline-end: 0.4rem;
    }
    .help-entry {
      max-inline-size: 100%;
      min-block-size: 2.75rem;
      block-size: auto;
      white-space: normal;
      text-align: center;
      color: var(--color-text-heading);
    }
    .practice-hint {
      display: flex;
      align-items: center;
      gap: 0.4rem 1rem;
      flex-wrap: wrap;
      box-sizing: border-box;
      inline-size: min(37rem, 100%);
      background: var(--color-surface-alt);
      color: var(--color-text);
      border: 1px solid var(--color-border);
      border-inline-start: 3px solid var(--color-primary);
      border-radius: var(--radius-md);
      padding: 0.55rem 0.8rem;
      white-space: normal;
      text-align: start;
      font: var(--mat-sys-body-medium);

      > span {
        flex: 1 1 14rem;
        overflow-wrap: anywhere;
      }
    }
    .practice-hint-actions {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 8.1rem), 1fr));
      flex: 0 1 16.65rem;
      gap: 0.4rem;
      max-inline-size: 100%;

      button {
        min-block-size: 2.75rem;
        block-size: auto;
        max-inline-size: 100%;
        white-space: normal;
      }
    }
  `,
})
export class SectionHelp {
  readonly section = input.required<string>();
  readonly questions = input<readonly HelpQuestion[]>([]);
  readonly intro = input<readonly HelpTopic[]>([]);
  readonly welcome = input<Welcome>();
  readonly manualTour = input<string>();
  readonly ready = input(true);
  readonly taskLabel = input<string>();
  readonly separateReminder = input(false);
  readonly task = output<void>();
  protected readonly practice = inject(PracticeAccess, { optional: true });
  protected readonly resumable = computed(() => this.practice?.tasks() ?? []);
  protected readonly practiceSection = computed(() => {
    const section = this.practice?.section();
    return section && this.practice?.canPractice(section) ? section : null;
  });
  private readonly i18n = inject(I18nService);
  protected readonly practiceCopy = computed(() => PRACTICE_MENU[this.i18n.language()]);
  protected readonly showHint = signal(false);
  private readonly reminderTemplate = viewChild<TemplateRef<unknown>>('reminderContent');
  readonly reminder = computed(() => (this.showHint() ? this.reminderTemplate() : undefined));
  private readonly origin = viewChild.required('origin', { read: ElementRef<HTMLButtonElement> });
  private readonly guidance = inject(Guidance);
  private readonly preferences = inject(HelpPreferences);
  private readonly auth = inject(AuthSessionService);
  protected readonly selectedQuestion = signal<HelpQuestion | null>(null);
  private readonly dialog = inject(MatDialog, { optional: true });
  readonly copy = this.guidance.text;
  readonly disabled = signal(false);
  protected readonly contextHidden = computed(() => this.preferences.contextHidden(this.user()));
  private opened = false;

  constructor() {
    afterRenderEffect(() => {
      if (this.practice?.enabled()) {
        if (this.practice.hint() && !this.practice.active()) {
          this.practice.hint.set(false);
          this.showHint.set(true);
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

  protected dismissHint(): void {
    this.showHint.set(false);
    this.origin().nativeElement.focus({ preventScroll: true });
  }
  suppress(disabled: boolean): void {
    this.preferences.setDisabled(this.user(), disabled);
    this.refreshPreference();
  }

  protected toggleContext(): void {
    this.preferences.setContextHidden(this.user(), !this.contextHidden());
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
