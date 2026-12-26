import { NgTemplateOutlet } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
  WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatError, MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { finalize, Observable } from 'rxjs';

import { API_BASE_URL } from '../../core/config/api.config';
import { I18nService } from '../../core/i18n/i18n.service';
import {
  catalogOptionKey,
  catProfileOptionTextLimit,
  CatProfileOptionsService,
} from '../../shared/cat-profile-options/cat-profile-options.service';
import { fieldErrorMatcher } from '../../shared/forms/form-field-error';
import { PermanentDeletionConfirmationDialog } from '../../shared/permanent-deletion/permanent-deletion-confirmation-dialog';

const FIELDS = [
  'breed',
  'foodBrand',
  'litterDetail',
  'lastInternalDewormerName',
  'lastExternalDewormerName',
] as const;
type Field = (typeof FIELDS)[number];

interface ManagedOption {
  id: string;
  name: string;
  field: Field | 'foodDetail';
  brandId: string | null;
  active: boolean;
}

import { SectionHelp } from '../../shared/guidance/section-help';
import { ContextHelp } from '../../shared/guidance/context-help';

@Component({
  selector: 'app-catalog-management',
  imports: [
    SectionHelp,
    ContextHelp,
    NgTemplateOutlet,
    FormsModule,
    MatButton,
    MatError,
    MatFormField,
    MatLabel,
    MatInput,
  ],
  templateUrl: './catalog-management.html',
  styleUrl: './catalog-management.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CatalogManagement {
  private readonly http = inject(HttpClient);
  private readonly dialog = inject(MatDialog);
  private readonly optionsService = inject(CatProfileOptionsService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly endpoint = `${API_BASE_URL}/cat-profile-options/manage`;
  private readonly i18n = inject(I18nService);

  protected readonly copy = computed(() => this.i18n.text().catalogs);
  protected readonly fields = FIELDS;
  protected readonly field = signal<Field>('breed');
  protected readonly brandId = signal('');
  protected readonly name = signal('');
  protected readonly varietyName = signal('');
  protected readonly renameId = signal<string | null>(null);
  protected readonly renameName = signal('');
  protected readonly items = signal<ManagedOption[]>([]);
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly loadError = signal(false);
  protected readonly saveError = signal<'saveError' | 'deleteError' | null>(null);
  private readonly duplicateKeys = signal(new Map<WritableSignal<string>, string>());
  protected readonly nameFeedback = this.nameFieldFeedback(
    this.name,
    this.field,
    () => this.copy().name,
  );
  protected readonly varietyFeedback = this.nameFieldFeedback(
    this.varietyName,
    () => 'foodDetail',
    () => this.copy().varietyName,
  );
  protected readonly renameFeedback = this.nameFieldFeedback(
    this.renameName,
    () => this.items().find((option) => option.id === this.renameId())?.field ?? this.field(),
    () => this.copy().name,
  );
  protected readonly inUse = signal<ManagedOption | null>(null);
  protected readonly saved = signal(false);
  protected readonly options = computed(() =>
    this.items().filter((option) => option.field === this.field()),
  );
  protected readonly varieties = computed(() =>
    this.items().filter(
      (option) => option.field === 'foodDetail' && option.brandId === this.brandId(),
    ),
  );
  protected readonly disabled = computed(() => this.loading() || this.saving());

  constructor() {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    this.http
      .get<ManagedOption[]>(this.endpoint)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (items) => {
          this.items.set(items);
          if (
            !items.some((option) => option.field === 'foodBrand' && option.id === this.brandId())
          ) {
            this.brandId.set('');
          }
        },
        error: () => this.loadError.set(true),
      });
  }

  protected selectField(field: string): void {
    if (!this.fields.some((option) => option === field)) return;
    this.field.set(field as Field);
    this.brandId.set('');
    this.resetForm();
  }

  protected toggleBrand(option: ManagedOption): void {
    this.brandId.update((id) => (id === option.id ? '' : option.id));
    this.varietyName.set('');
    this.setDuplicate(this.varietyName, null);
    this.cancelRename();
    this.inUse.set(null);
  }

  protected add(input: HTMLInputElement, brand?: ManagedOption): void {
    const draft = brand ? this.varietyName : this.name;
    const name = draft().trim();
    if (!name || this.disabled() || brand?.active === false) return;
    const feedback = brand ? this.varietyFeedback : this.nameFeedback;
    if (feedback.lengthError()) {
      input.focus();
      return;
    }
    const options = brand ? this.varieties() : this.options();
    const key = catalogOptionKey(name);
    if (options.some((option) => key === catalogOptionKey(option.name))) {
      this.saved.set(false);
      this.setDuplicate(draft, key);
      input.focus();
      return;
    }
    this.mutate(this.optionsService.publish(brand ? 'foodDetail' : this.field(), name, brand?.id), {
      draft,
    });
  }

  protected beginRename(option: ManagedOption): void {
    this.saved.set(false);
    this.setDuplicate(this.renameName, null);
    this.renameId.set(option.id);
    this.renameName.set(option.name);
  }

  protected cancelRename(): void {
    this.renameId.set(null);
    this.renameName.set('');
    this.setDuplicate(this.renameName, null);
  }

  protected rename(option: ManagedOption, input: HTMLInputElement): void {
    const name = this.renameName().trim();
    if (!name || this.disabled()) return;
    if (this.renameFeedback.lengthError()) {
      input.focus();
      return;
    }
    this.change(option, { name }, this.renameName);
  }

  protected toggleVisibility(option: ManagedOption): void {
    if (this.disabled()) return;
    this.change(option, { active: !option.active });
  }

  protected hideInUse(option: ManagedOption): void {
    if (!this.disabled() && option.active) this.change(option, { active: false });
  }

  protected deleteOption(option: ManagedOption): void {
    if (this.disabled()) return;
    this.dialog
      .open(PermanentDeletionConfirmationDialog, {
        data: {
          subject: option.name,
          extraDescription:
            option.field === 'foodBrand' ? this.copy().deleteBrand : this.copy().deleteOption,
        },
      })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((confirmed) => {
        if (confirmed === true) {
          this.mutate(this.http.delete(this.optionEndpoint(option)), { deleting: option });
        }
      });
  }

  private optionEndpoint(option: ManagedOption): string {
    return [this.endpoint, option.field, option.id].join('/');
  }

  private change(
    option: ManagedOption,
    change: { name: string } | { active: boolean },
    draft?: WritableSignal<string>,
  ): void {
    this.mutate(this.http.patch(this.optionEndpoint(option), change), { draft });
  }

  private mutate(
    request: Observable<unknown>,
    { deleting, draft }: { deleting?: ManagedOption; draft?: WritableSignal<string> } = {},
  ): void {
    const submittedName = draft?.();
    this.saving.set(true);
    this.saved.set(false);
    this.saveError.set(null);
    if (draft) this.setDuplicate(draft, null);
    this.inUse.set(null);
    request
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: () => {
          if (draft && draft() === submittedName) {
            if (draft === this.renameName) this.cancelRename();
            else draft.set('');
          }
          this.saved.set(true);
          this.load();
          this.optionsService.refreshOptions();
          this.optionsService.refreshVarieties();
        },
        error: (error: HttpErrorResponse) => {
          if (
            deleting &&
            error.status === 409 &&
            error.error?.code === 'CAT_CATALOG_OPTION_IN_USE'
          ) {
            this.inUse.set(deleting);
          } else if (error.status === 409 && draft && submittedName !== undefined) {
            this.setDuplicate(draft, catalogOptionKey(submittedName.trim()));
          } else {
            this.saveError.set(deleting ? 'deleteError' : 'saveError');
          }
        },
      });
  }

  private nameFieldFeedback(
    draft: WritableSignal<string>,
    field: () => ManagedOption['field'],
    label: () => string,
  ) {
    const lengthError = computed(() => {
      const limit = catProfileOptionTextLimit(field());
      return draft().length > limit ? this.i18n.text().validation.maxLength(label(), limit) : null;
    });
    const error = computed(() => {
      const duplicate = this.duplicateKeys().get(draft);
      return (
        lengthError() ??
        (duplicate === catalogOptionKey(draft().trim()) ? this.copy().duplicate : null)
      );
    });
    return { lengthError, error, matcher: fieldErrorMatcher(error) };
  }

  private setDuplicate(draft: WritableSignal<string>, nameKey: string | null): void {
    this.duplicateKeys.update((keys) => {
      const next = new Map(keys);
      if (nameKey === null) next.delete(draft);
      else next.set(draft, nameKey);
      return next;
    });
  }

  private resetForm(): void {
    this.name.set('');
    this.varietyName.set('');
    this.cancelRename();
    this.saveError.set(null);
    this.duplicateKeys.set(new Map());
    this.inUse.set(null);
    this.saved.set(false);
  }
}
