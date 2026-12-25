import { Component, computed, DestroyRef, effect, inject, input } from '@angular/core';
import { MatButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogRef,
  MatDialogTitle,
} from '@angular/material/dialog';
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

@Component({
  imports: [MatButton, MatDialogTitle, MatDialogContent, MatDialogActions, MatDialogClose],
  template: `
    <h2 mat-dialog-title>{{ title() }}</h2>
    <mat-dialog-content>{{ tip().body }}</mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>{{ guidance.text().close }}</button>
      @if (data.practiceTask && practice?.canPractice(data.practiceTask)) {
        <button
          mat-flat-button
          type="button"
          [disabled]="practice?.entryBlocked()"
          [mat-dialog-close]="data.practiceTask"
        >
          {{ practiceLabel() }}
        </button>
      }
    </mat-dialog-actions>
  `,
  styles: `
    h2[mat-dialog-title],
    mat-dialog-content {
      overflow-wrap: anywhere;
    }

    mat-dialog-actions {
      flex-wrap: wrap;
      gap: 0.5rem;
    }

    mat-dialog-actions button {
      margin: 0;
      max-inline-size: 100%;
      min-block-size: 2.5rem;
      block-size: auto;
      white-space: normal;
      overflow-wrap: anywhere;
    }
  `,
})
class ContextHelpDialog {
  protected readonly data = inject<HelpQuestion>(MAT_DIALOG_DATA);
  protected readonly guidance = inject(Guidance);
  protected readonly practice = inject(PracticeAccess, { optional: true });
  private readonly i18n = inject(I18nService);
  protected readonly practiceLabel = computed(
    () =>
      (this.data.practiceTask && this.practice?.hasProgress(this.data.practiceTask)
        ? RESUME_LABEL
        : PRACTICE_LABEL)[this.i18n.language()],
  );
  protected readonly tip = computed(() => this.guidance.text().topics[this.data.topic]);
  protected readonly title = computed(() =>
    this.tip().title.replace('{example}', () => this.data.example ?? ''),
  );
}

export function explainQuestion(
  dialog: MatDialog,
  data: HelpQuestion,
  practice: PracticeAccess | null,
) {
  const opened = dialog.open<ContextHelpDialog, HelpQuestion, PracticeScope>(ContextHelpDialog, {
    width: '28rem',
    maxWidth: 'calc(100vw - 1rem)',
    autoFocus: 'first-heading',
    data,
  });
  opened.afterClosed().subscribe((task) => {
    if (task && practice?.canPractice(task)) practice.open(task);
  });
  return opened;
}

@Component({
  selector: 'app-context-help',
  imports: [HelpSymbol],
  host: { '[hidden]': '!visible()' },
  template: `
    @if (visible()) {
      <button
        type="button"
        class="context-question"
        aria-haspopup="dialog"
        [attr.aria-label]="label()"
        (click)="open($event)"
      >
        <app-help-symbol [outlined]="true" />
        <span>{{ title() }}</span>
      </button>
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

    :host([matIconSuffix]) .context-question span {
      display: none;
    }

    .context-question:focus-visible {
      outline: 2px solid var(--color-primary);
      outline-offset: -2px;
    }
  `,
})
export class ContextHelp {
  readonly topic = input<HelpTopic>();
  readonly example = input('');
  readonly practiceTask = input<PracticeScope>();
  private readonly guidance = inject(Guidance);
  private readonly preferences = inject(HelpPreferences);
  private readonly auth = inject(AuthSessionService);
  private readonly dialog = inject(MatDialog);
  private readonly parentDialog = inject(MatDialogRef, { optional: true });
  private readonly practice = inject(PracticeAccess, { optional: true });
  private opened?: MatDialogRef<ContextHelpDialog, PracticeScope>;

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
      if (!this.visible()) this.opened?.close();
    });
    inject(DestroyRef).onDestroy(() => this.opened?.close());
  }

  protected open(event: Event): void {
    // A question can sit in a record header or on a collapsible control's row.
    event.stopPropagation();
    const topic = this.topic();
    if (!topic || this.opened) return;
    const origin = event.currentTarget as HTMLButtonElement;
    origin.focus({ preventScroll: true });
    const opened = explainQuestion(
      this.dialog,
      {
        topic,
        example: this.example(),
        practiceTask: this.parentDialog ? undefined : this.practiceTask(),
      },
      this.practice,
    );
    this.opened = opened;
    opened.afterClosed().subscribe(() => {
      this.opened = undefined;
    });
  }
}
