import { CdkConnectedOverlay, CdkOverlayOrigin, ConnectedPosition } from '@angular/cdk/overlay';
import {
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  model,
  signal,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatDialogRef } from '@angular/material/dialog';
import { AuthSessionService } from '../../core/auth/auth-session.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { PracticeAccess } from '../../core/practice/practice-access';
import type { PracticeScope } from '../../core/practice/practice-history';
import { Guidance, HelpPreferences } from './guidance';
import type { HelpTopic } from './guidance.translations';
import { HelpSymbol } from './help-symbol';

export interface HelpQuestion {
  topic: HelpTopic;
  example?: string;
  practiceTask?: PracticeScope;
}

const PRACTICE_LABEL = { es: 'Practicar esta tarea', en: 'Practice this task' };
const RESUME_LABEL = { es: 'Retomar esta práctica', en: 'Resume this practice' };
let nextCardId = 0;

@Component({
  selector: 'app-context-help-card',
  imports: [CdkConnectedOverlay, MatButton],
  template: `
    <ng-template
      cdkConnectedOverlay
      [cdkConnectedOverlayOrigin]="anchor()"
      [cdkConnectedOverlayOpen]="!!question()"
      [cdkConnectedOverlayPositions]="positions"
      [cdkConnectedOverlayViewportMargin]="12"
      [cdkConnectedOverlayPush]="true"
      cdkConnectedOverlayUsePopover="inline"
      [cdkConnectedOverlayDisableClose]="true"
      (attach)="focusHeading()"
      (overlayOutsideClick)="close(false)"
    >
      @if (question(); as data) {
        <section
          class="context-card"
          [id]="id"
          role="region"
          [attr.aria-labelledby]="headingId"
          (focusout)="closeWhenFocusLeaves($event)"
          (keydown.escape)="closeOnEscape($event)"
        >
          <h2 [id]="headingId" tabindex="-1">{{ title() }}</h2>
          <p>{{ tip()?.body }}</p>
          <div class="context-actions">
            @if (data.practiceTask; as task) {
              @if (practice?.canPractice(task)) {
                <button
                  mat-flat-button
                  type="button"
                  [disabled]="practice?.entryBlocked()"
                  (click)="start(task)"
                >
                  {{ practiceLabel() }}
                </button>
              }
            }
            <button mat-button type="button" (click)="close(true)">
              {{ guidance.text().close }}
            </button>
          </div>
        </section>
      }
    </ng-template>
  `,
  styles: `
    .context-card {
      box-sizing: border-box;
      inline-size: min(23rem, calc(100dvw - 24px));
      max-block-size: min(24rem, calc(100dvh - 24px));
      overflow: auto;
      overflow-wrap: anywhere;
      padding: 1rem;
      color: var(--color-text);
      background: var(--color-surface);
      border: 1px solid var(--color-floating-edge);
      border-inline-start: 4px solid var(--color-primary);
      border-radius: var(--radius-md);
      box-shadow: var(--floating-shadow);
      font: var(--mat-sys-body-medium);
    }
    h2 {
      margin: 0;
      font: var(--mat-sys-title-medium);
    }
    h2:focus {
      outline: none;
    }
    p {
      margin-block: 0.45rem 0.85rem;
    }
    .context-actions {
      display: flex;
      justify-content: flex-end;
      flex-wrap: wrap;
      gap: 0.5rem;
    }
    .context-actions button {
      max-inline-size: 100%;
      min-block-size: 2.75rem;
      block-size: auto;
      white-space: normal;
      overflow-wrap: anywhere;
    }
    @media (max-width: 440px) {
      .context-actions {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
      }
      .context-actions button {
        inline-size: 100%;
      }
    }
  `,
})
export class ContextHelpCard {
  readonly anchor = input.required<CdkOverlayOrigin>();
  readonly question = model<HelpQuestion | null>(null);
  readonly id = 'context-question-' + ++nextCardId;
  protected readonly headingId = this.id + '-title';
  protected readonly positions: ConnectedPosition[] = [
    { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 8 },
    { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 8 },
    { originX: 'end', originY: 'top', overlayX: 'end', overlayY: 'bottom', offsetY: -8 },
    { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -8 },
  ];
  protected readonly guidance = inject(Guidance);
  protected readonly practice = inject(PracticeAccess, { optional: true });
  private readonly i18n = inject(I18nService);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly practiceLabel = computed(() => {
    const task = this.question()?.practiceTask;
    return (task && this.practice?.hasProgress(task) ? RESUME_LABEL : PRACTICE_LABEL)[
      this.i18n.language()
    ];
  });
  protected readonly tip = computed(() => {
    const topic = this.question()?.topic;
    return topic ? this.guidance.text().topics[topic] : null;
  });
  protected readonly title = computed(() =>
    this.tip()?.title.replace('{example}', () => this.question()?.example ?? ''),
  );

  protected focusHeading(): void {
    queueMicrotask(() =>
      this.element.nativeElement.ownerDocument
        .getElementById(this.headingId)
        ?.focus({ preventScroll: true }),
    );
  }

  closeWhenFocusLeaves(event: FocusEvent): void {
    const next = event.relatedTarget;
    if (!this.question() || !(next instanceof Node)) return;
    const anchor = this.anchor().elementRef.nativeElement;
    const card = this.element.nativeElement.ownerDocument.getElementById(this.id);
    if (!anchor.contains(next) && !card?.contains(next)) this.close(false);
  }

  protected closeOnEscape(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.close(true);
  }

  protected close(restoreFocus: boolean): void {
    this.question.set(null);
    if (restoreFocus) this.anchor().elementRef.nativeElement.focus({ preventScroll: true });
  }

  protected start(task: PracticeScope): void {
    if (!this.practice?.canPractice(task) || this.practice.entryBlocked()) return;
    this.close(false);
    this.practice.open(task);
  }
}

@Component({
  selector: 'app-context-help',
  imports: [CdkOverlayOrigin, ContextHelpCard, HelpSymbol],
  host: { '[hidden]': '!visible()' },
  template: `
    @if (visible()) {
      <button
        #anchor="cdkOverlayOrigin"
        cdkOverlayOrigin
        type="button"
        class="context-question"
        [class.context-question--named]="showTitle()"
        [attr.aria-expanded]="!!question()"
        [attr.aria-controls]="question() ? card.id : null"
        [attr.aria-label]="label()"
        (click)="open($event)"
        (focusout)="card.closeWhenFocusLeaves($event)"
      >
        @if (!showTitle()) {
          <app-help-symbol [outlined]="true" />
        }
        <span>{{ title() }}</span>
      </button>
      <app-context-help-card #card [anchor]="anchor" [(question)]="question" />
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      flex: 0 0 auto;
      max-inline-size: 100%;
      vertical-align: middle;
    }

    :host([hidden]) {
      display: none;
    }

    .context-question {
      display: inline-grid;
      place-items: center;
      inline-size: 2.75rem;
      block-size: 2.75rem;
      padding: 0;
      border: 0;
      border-radius: 100vmax;
      background: transparent;
      color: var(--color-text-muted);
      cursor: pointer;
    }

    .context-question:hover {
      background: var(--color-surface-alt);
      color: var(--color-text);
    }

    .context-question span {
      display: var(--cw-topic-label, none);
      overflow-wrap: anywhere;
    }

    :host(:not([matIconSuffix])) .context-question {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 0.4rem;
      inline-size: auto;
      min-inline-size: 2.75rem;
      min-block-size: 2.75rem;
      block-size: auto;
      padding-inline: 0.45rem;
      font: inherit;
      font-size: 0.825rem;
    }

    .context-question--named span {
      display: inline;
      text-decoration: underline;
      text-underline-offset: 0.2em;
      color: var(--color-primary-hover);
    }

    :host([matIconSuffix]) .context-question span {
      display: none;
    }

    .context-question:focus-visible {
      outline: 2px solid var(--color-primary-hover);
      outline-offset: -2px;
    }
  `,
})
export class ContextHelp {
  readonly topic = input<HelpTopic>();
  readonly showTitle = input(false);
  readonly example = input('');
  readonly practiceTask = input<PracticeScope>();
  private readonly guidance = inject(Guidance);
  private readonly preferences = inject(HelpPreferences);
  private readonly auth = inject(AuthSessionService);
  private readonly parentDialog = inject(MatDialogRef, { optional: true });
  private readonly practice = inject(PracticeAccess, { optional: true });
  protected readonly question = signal<HelpQuestion | null>(null);

  protected readonly visible = computed(() => {
    const user = this.auth.authenticated?.()?.username;
    return (
      !!this.topic() && !!user && !this.practice?.active() && !this.preferences.contextHidden(user)
    );
  });

  protected readonly title = computed(() => {
    const topic = this.topic();
    return topic
      ? this.guidance.text().topics[topic].title.replace('{example}', () => this.example())
      : '';
  });
  protected readonly label = computed(() => {
    const copy = this.guidance.text();
    const topic = this.topic();
    return topic ? `${copy.help} · ${this.title()}` : copy.help;
  });

  constructor() {
    effect(() => {
      if (!this.visible()) this.question.set(null);
    });
  }

  protected open(event: Event): void {
    // A question can sit in a record header or on a collapsible control's row.
    event.stopPropagation();
    const topic = this.topic();
    this.question.set(
      !topic || this.question()
        ? null
        : {
            topic,
            example: this.example(),
            practiceTask: this.parentDialog ? undefined : this.practiceTask(),
          },
    );
  }
}
