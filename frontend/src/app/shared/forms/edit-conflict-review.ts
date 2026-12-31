import {
  afterNextRender,
  Component,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  viewChild,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatRadioButton, MatRadioGroup } from '@angular/material/radio';
import { I18nService } from '../../core/i18n/i18n.service';
import { EDIT_CONFLICT_TRANSLATIONS } from '../../core/i18n/translations/edit-conflict.translations';

export type EditReviewState = 'loading' | 'failed' | 'comparing' | 'ready';
export type EditReviewChoice = 'saved' | 'draft';

export interface EditReviewComparison {
  label: string;
  saved: string | boolean;
  draft: string | boolean;
  choice?: EditReviewChoice;
  choiceRequired?: boolean;
}

@Component({
  selector: 'app-edit-conflict-review',
  imports: [MatButton, MatRadioButton, MatRadioGroup],
  template: `
    <h3 #heading tabindex="-1">{{ state() === 'ready' ? copy().readyTitle : copy().title }}</h3>
    @switch (state()) {
      @case ('loading') {
        <p role="status">{{ copy().loading }}</p>
      }
      @case ('failed') {
        <p role="alert">{{ copy().failed }}</p>
        <button mat-stroked-button type="button" (click)="retry.emit()">{{ copy().retry }}</button>
      }
      @case ('comparing') {
        <p role="status">{{ copy().compare }}</p>
        @for (comparison of comparisons(); track $index) {
          <div class="comparison">
            <h4>{{ comparison.label }}</h4>
            @if (comparison.choiceRequired === false) {
              <dl class="comparison-values">
                <dt>{{ copy().savedValue }}</dt>
                <dd class="comparison-value">{{ format(comparison.saved) }}</dd>
                <dt>{{ copy().draftValue }}</dt>
                <dd class="comparison-value">{{ format(comparison.draft) }}</dd>
              </dl>
            } @else {
              <mat-radio-group
                [attr.aria-label]="comparison.label"
                [value]="comparison.choice"
                (change)="choiceChanged.emit({ index: $index, choice: $event.value })"
              >
                <mat-radio-button value="saved">
                  <span>{{ copy().saved }}</span>
                  <span class="comparison-value">{{ format(comparison.saved) }}</span>
                </mat-radio-button>
                <mat-radio-button value="draft">
                  <span>{{ copy().draft }}</span>
                  <span class="comparison-value">{{ format(comparison.draft) }}</span>
                </mat-radio-button>
              </mat-radio-group>
            }
          </div>
        }
        <button
          mat-stroked-button
          type="button"
          [disabled]="!readyToApply()"
          (click)="applied.emit()"
        >
          {{ copy().apply }}
        </button>
      }
      @case ('ready') {
        <p role="status">{{ copy().ready }}</p>
      }
    }
  `,
  styles: `
    :host {
      display: block;
      grid-column: 1 / -1;
      border: 1px solid var(--mat-sys-outline-variant);
      border-radius: 0.75rem;
      padding: 1rem;
      min-inline-size: 0;
    }

    h3,
    h4,
    p,
    dl,
    dd {
      margin: 0;
    }

    h3,
    h4,
    p:not(:last-child),
    .comparison {
      margin-block-end: 0.5rem;
    }

    mat-radio-group,
    .comparison-value {
      display: block;
    }

    .comparison {
      border-block-start: 1px solid var(--mat-sys-outline-variant);
      padding-block-start: 0.5rem;
    }

    mat-radio-button {
      display: block;
    }

    .comparison-values dd + dt {
      margin-block-start: 0.5rem;
    }

    .comparison-value {
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
  `,
})
export class EditConflictReview {
  private readonly i18n = inject(I18nService);
  private readonly injector = inject(Injector);
  private readonly heading = viewChild<ElementRef<HTMLHeadingElement>>('heading');
  private previousState?: EditReviewState;

  readonly state = input.required<EditReviewState>();
  readonly comparisons = input<EditReviewComparison[]>([]);
  readonly readyToApply = input(false);
  readonly choiceChanged = output<{ index: number; choice: EditReviewChoice }>();
  readonly applied = output<void>();
  readonly retry = output<void>();

  readonly copy = () => EDIT_CONFLICT_TRANSLATIONS[this.i18n.language()];

  constructor() {
    effect(() => {
      const state = this.state();
      if (state === 'loading' || state === 'ready' || this.previousState !== 'loading') {
        this.focusHeading();
      }
      this.previousState = state;
    });
  }

  format(value: string | boolean): string {
    if (typeof value === 'boolean') return value ? this.copy().yes : this.copy().no;
    return value || this.copy().empty;
  }

  private focusHeading(): void {
    afterNextRender(
      () => {
        const heading = this.heading()?.nativeElement;
        if (!heading?.isConnected) return;
        heading.focus({ preventScroll: true });
        heading.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
      },
      { injector: this.injector },
    );
  }
}
