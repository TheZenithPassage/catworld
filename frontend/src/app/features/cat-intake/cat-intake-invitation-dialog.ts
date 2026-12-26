import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatCheckbox } from '@angular/material/checkbox';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogRef,
  MatDialogTitle,
} from '@angular/material/dialog';
import { forkJoin } from 'rxjs';

import { AuthSessionService } from '../../core/auth/auth-session.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { CAT_INTAKE_TRANSLATIONS } from '../../core/i18n/translations/cat-intake.translations';
import { BusinessTimeService } from '../../core/time/business-time.service';
import { CatIntakeApi } from './cat-intake-api';
import { catIntakeFieldLabel } from './cat-intake-field-label';
import {
  ActiveCatIntakeInvitation,
  CAT_INTAKE_VACCINE_FIELDS,
  CatIntakeCatRequest,
  CatIntakeEligibleCat,
  CatIntakeInvitationRequest,
  CatIntakeRequestField,
  CatIntakeReviewField,
} from './cat-intake-models';

export interface CatIntakeInvitationDialogData {
  ownerId: string;
  ownerName: string;
  stayId?: string;
}

import { ContextHelp } from '../../shared/guidance/context-help';

@Component({
  selector: 'app-cat-intake-invitation-dialog',
  imports: [
    ContextHelp,
    MatButton,
    MatFormField,
    MatLabel,
    MatInput,
    MatCheckbox,
    MatDialogActions,
    MatDialogClose,
    MatDialogContent,
    MatDialogTitle,
  ],
  templateUrl: './cat-intake-invitation-dialog.html',
  styleUrl: './cat-intake-invitation-dialog.scss',
})
export class CatIntakeInvitationDialog {
  private readonly intake = inject(CatIntakeApi);
  private readonly auth = inject(AuthSessionService);
  private readonly i18n = inject(I18nService);
  private readonly businessTime = inject(BusinessTimeService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly ref = inject(MatDialogRef<CatIntakeInvitationDialog>);
  private readonly linkInput = viewChild('linkInput', { read: ElementRef<HTMLInputElement> });

  readonly data = inject<CatIntakeInvitationDialogData>(MAT_DIALOG_DATA);
  private readonly translations = computed(() => CAT_INTAKE_TRANSLATIONS[this.i18n.language()]);
  readonly copy = computed(() => this.translations().invite);
  readonly cats = signal<CatIntakeEligibleCat[]>([]);
  readonly selected = signal<Partial<Record<string, CatIntakeRequestField[]>>>({});
  readonly showUpdates = signal<Partial<Record<string, boolean>>>({});
  readonly allowNewCats = signal(false);
  readonly active = signal<ActiveCatIntakeInvitation | null>(null);
  readonly link = signal<string | null>(null);
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly feedback = signal<
    'loadFailed' | 'issueFailed' | 'revokeFailed' | 'copied' | 'copyFailed' | null
  >(null);
  private readonly requests = computed<CatIntakeCatRequest[]>(() =>
    this.cats().flatMap(({ catId }) => {
      const fields = this.selected()[catId] ?? [];
      if (!fields.length) return [];
      return [
        {
          catId,
          fields: this.needsEvidence(fields) ? [...fields, 'vaccineEvidence'] : fields,
        },
      ];
    }),
  );
  readonly hasRequest = computed(() => this.allowNewCats() || this.requests().length > 0);
  readonly canIssue = computed(() => !this.loading() && !this.busy() && this.hasRequest());

  constructor() {
    if (this.auth.hasRole('ADMIN')) {
      effect(() => {
        if (!this.auth.hasRole('ADMIN')) this.ref.close();
      });
    }
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.feedback.set(null);
    forkJoin({
      eligibility: this.intake.getEligibleCats(this.data.ownerId, this.data.stayId),
      active: this.intake.getActiveInvitation(this.data.ownerId),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ eligibility: { cats }, active }) => {
          this.cats.set(cats);
          this.active.set(active);
          this.allowNewCats.set(active?.allowNewCats ?? false);
          this.selected.set(
            Object.fromEntries(
              cats.map(({ catId, requestedFields, updateFields, outstandingFields }) => [
                catId,
                [
                  ...this.selectableFields(requestedFields),
                  ...updateFields.filter((field) => outstandingFields?.includes(field)),
                ],
              ]),
            ),
          );
          this.showUpdates.set({});
          this.loading.set(false);
        },
        error: () => {
          this.feedback.set('loadFailed');
          this.loading.set(false);
        },
      });
  }

  issue(): void {
    if (!this.canIssue()) return;
    const request: CatIntakeInvitationRequest = {
      ownerId: this.data.ownerId,
      allowNewCats: this.allowNewCats(),
      ...(this.data.stayId ? { stayId: this.data.stayId } : {}),
      requests: this.requests(),
    };
    this.setBusy(true);
    this.feedback.set(null);
    this.intake
      .issueInvitation(request)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ id, url, expiresAt }) => {
          this.active.set({
            id,
            ownerId: request.ownerId,
            allowNewCats: request.allowNewCats,
            expiresAt,
          });
          const issuedFields = new Map(
            request.requests.map(({ catId, fields }) => [catId, fields]),
          );
          this.cats.update((cats) =>
            cats.map((cat) => ({
              ...cat,
              outstandingFields: issuedFields.get(cat.catId) ?? [],
            })),
          );
          this.link.set(url);
          this.setBusy(false);
          void this.copyLink();
          afterNextRender(() => this.linkInput()?.nativeElement.focus(), {
            injector: this.injector,
          });
          this.intake
            .getEligibleCats(this.data.ownerId, this.data.stayId)
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe({
              next: ({ cats }) => {
                if (this.active()?.id === id) this.cats.set(cats);
              },
              error: () => {
                /* Keep the just-issued request visible. */
              },
            });
        },
        error: () => {
          this.feedback.set('issueFailed');
          this.setBusy(false);
        },
      });
  }

  revoke(): void {
    const active = this.active();
    if (!active || this.busy()) return;
    this.setBusy(true);
    this.feedback.set(null);
    this.intake
      .revokeInvitation(active.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.active.set(null);
          this.link.set(null);
          this.setBusy(false);
        },
        error: () => {
          this.feedback.set('revokeFailed');
          this.setBusy(false);
        },
      });
  }

  async copyLink(input?: HTMLInputElement): Promise<void> {
    const link = this.link();
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      if (this.link() === link) this.feedback.set('copied');
    } catch {
      if (this.link() !== link) return;
      input?.focus();
      input?.select();
      this.feedback.set('copyFailed');
    }
  }

  displayInstant(value: string): string {
    return this.businessTime.formatInstant(value, this.i18n.dateLocale());
  }

  selectableFields(fields: CatIntakeRequestField[]): CatIntakeRequestField[] {
    return fields.filter((field) => field !== 'vaccineEvidence');
  }

  visibleUpdates(cat: CatIntakeEligibleCat): CatIntakeRequestField[] {
    const fields = this.selectableFields(cat.updateFields);
    if (this.showUpdates()[cat.catId]) return fields;
    return fields.filter((field) => this.isSelected(cat.catId, field));
  }

  toggleUpdates(catId: string): void {
    this.showUpdates.update((current) => ({ ...current, [catId]: !current[catId] }));
  }

  isSelected(catId: string, field: CatIntakeRequestField): boolean {
    return this.selected()[catId]?.includes(field) ?? false;
  }

  setSelected(catId: string, field: CatIntakeRequestField, checked: boolean): void {
    this.selected.update((selected) => {
      const current = selected[catId] ?? [];
      return {
        ...selected,
        [catId]: checked
          ? [...new Set([...current, field])]
          : current.filter((key) => key !== field),
      };
    });
  }

  needsEvidence(fields: CatIntakeRequestField[]): boolean {
    return CAT_INTAKE_VACCINE_FIELDS.some((field) => fields.includes(field));
  }

  fieldLabel(field: CatIntakeReviewField): string {
    return catIntakeFieldLabel(field, this.i18n.text().cats, this.translations().review);
  }

  outstandingLabels(cat: CatIntakeEligibleCat): string {
    return (cat.outstandingFields ?? []).map((field) => this.fieldLabel(field)).join(', ');
  }

  private setBusy(value: boolean): void {
    this.busy.set(value);
    this.ref.disableClose = value;
  }
}
