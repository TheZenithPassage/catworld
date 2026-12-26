import { HttpErrorResponse } from '@angular/common/http';
import { computed, DestroyRef, inject, signal, WritableSignal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable } from 'rxjs';
import type { EditReviewChoice, EditReviewComparison } from './edit-conflict-review';
import { keepsMatchingDraftEdit } from './matching-draft-edit';

export interface VersionedContact {
  id: string;
  editVersion: number;
}

type ContactValue = string | boolean;

interface ContactField<T> {
  label: () => string;
  draft: () => ContactValue;
  saved: (contact: T) => ContactValue;
  useSaved: (contact: T) => void;
}

export function contactField<T, V extends ContactValue>(
  label: () => string,
  draft: WritableSignal<V>,
  saved: (contact: T) => V,
): ContactField<T> {
  return { label, draft, saved, useSaved: (contact) => draft.set(saved(contact)) };
}

type Review<T> = { kind: 'loading' | 'failed' | 'ready' } | { kind: 'comparing'; latest: T };

type Comparison<T> = EditReviewComparison & { field: ContactField<T> };
type Selection = { choice: EditReviewChoice; draft: ContactValue };

export class ContactEditReview<T extends VersionedContact> {
  private readonly destroyRef = inject(DestroyRef);
  private readonly baseline = signal<T | null>(null);
  private readonly review = signal<Review<T> | null>(null);
  private readonly selections = signal<ReadonlyMap<ContactField<T>, Selection>>(new Map());
  // A new server revision can match a deliberate edit without making it a prefill.
  private readonly matchingEdits = signal<ReadonlySet<ContactField<T>>>(new Set());

  readonly version = computed(() => this.baseline()?.editVersion);
  readonly state = computed(() => this.review()?.kind ?? null);
  readonly blocked = computed(() => !!this.state() && this.state() !== 'ready');
  private readonly rows = computed<Comparison<T>[]>(() => {
    const review = this.review();
    const baseline = this.baseline();
    if (review?.kind !== 'comparing' || !baseline) return [];
    return this.fields.flatMap((field) => {
      const saved = field.saved(review.latest);
      const draft = field.draft();
      if (saved === field.saved(baseline) || saved === draft) return [];

      const choiceRequired = this.isEdited(field, baseline, draft);
      const selection = this.selections().get(field);
      return [
        {
          field,
          label: field.label(),
          saved,
          draft,
          choiceRequired,
          choice: choiceRequired && selection?.draft === draft ? selection.choice : undefined,
        },
      ];
    });
  });
  readonly comparisons: () => EditReviewComparison[] = this.rows;
  readonly readyToApply = computed(
    () =>
      this.state() === 'comparing' && this.rows().every((row) => !row.choiceRequired || row.choice),
  );

  constructor(
    private readonly fields: ContactField<T>[],
    private readonly fetch: (id: string) => Observable<T>,
  ) {}

  setInitial(contact: T | null): void {
    this.baseline.set(contact);
    this.review.set(null);
    this.selections.set(new Map());
    this.matchingEdits.set(new Set());
    if (contact) this.fields.forEach((field) => field.useSaved(contact));
  }

  handleSaveFailure(error: unknown): boolean {
    if (
      !(error instanceof HttpErrorResponse) ||
      error.status !== 409 ||
      error.error?.code !== 'CONTACT_EDIT_STALE'
    )
      return false;

    this.loadLatest();
    return true;
  }

  loadLatest(): void {
    const baseline = this.baseline();
    if (!baseline || this.state() === 'loading') return;

    this.review.set({ kind: 'loading' });
    this.selections.set(new Map());
    this.fetch(baseline.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (latest) => {
          if (this.baseline() !== baseline) return;
          if (latest.id !== baseline.id || !(latest.editVersion > baseline.editVersion)) {
            this.review.set({ kind: 'failed' });
            return;
          }
          this.review.set({ kind: 'comparing', latest });
          if (!this.rows().length) this.finishReview(baseline, latest);
        },
        error: () => {
          if (this.baseline() === baseline) this.review.set({ kind: 'failed' });
        },
      });
  }

  choose(index: number, choice: EditReviewChoice): void {
    const row = this.rows()[index];
    if (!row?.choiceRequired) return;
    this.selections.update((selections) =>
      new Map(selections).set(row.field, { choice, draft: row.draft }),
    );
  }

  apply(): void {
    const review = this.review();
    const baseline = this.baseline();
    if (review?.kind !== 'comparing' || !baseline || !this.readyToApply()) return;
    const useSaved = this.rows()
      .filter((row) => !row.choiceRequired || row.choice === 'saved')
      .map((row) => row.field);
    this.finishReview(baseline, review.latest, useSaved);
  }

  private isEdited(field: ContactField<T>, baseline: T, draft: ContactValue): boolean {
    return draft !== field.saved(baseline) || this.matchingEdits().has(field);
  }

  private finishReview(baseline: T, latest: T, useSaved: ContactField<T>[] = []): void {
    this.matchingEdits.set(
      new Set(
        this.fields.filter(
          (field) =>
            !useSaved.includes(field) &&
            keepsMatchingDraftEdit(
              field.draft(),
              field.saved(baseline),
              field.saved(latest),
              this.matchingEdits().has(field),
            ),
        ),
      ),
    );
    useSaved.forEach((field) => field.useSaved(latest));
    this.baseline.set(latest);
    this.review.set({ kind: 'ready' });
    this.selections.set(new Map());
  }
}
