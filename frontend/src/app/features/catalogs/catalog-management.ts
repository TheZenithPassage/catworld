import { NgTemplateOutlet } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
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

interface CatalogMutation {
  option?: ManagedOption;
  draft?: WritableSignal<string>;
  input?: HTMLInputElement;
  deleting?: boolean;
}

type CatalogError =
  | { message: 'saveError' | 'deleteError'; optionId?: string }
  | { message: 'varietyBlocked'; optionId?: string; brand: string; variety: string }
  | { message: 'optionUnavailable'; optionId?: string; name: string };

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
  private readonly injector = inject(Injector);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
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
  protected readonly loaded = signal(false);
  protected readonly saving = signal(false);
  protected readonly loadError = signal(false);
  protected readonly saveError = signal<CatalogError | null>(null);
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
  protected readonly inUse = signal<string | null>(null);
  protected readonly saved = signal(false);
  protected readonly options = computed(() =>
    this.items().filter((option) => option.field === this.field()),
  );
  protected readonly varieties = computed(() =>
    this.items().filter(
      (option) => option.field === 'foodDetail' && option.brandId === this.brandId(),
    ),
  );
  protected readonly disabled = computed(() => this.loading() || this.saving() || this.loadError());

  constructor() {
    this.load();
  }

  protected load(afterLoad?: () => void): void {
    this.loading.set(true);
    this.loadError.set(false);
    this.http
      .get<ManagedOption[]>(this.endpoint)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.loading.set(false);
          if (!this.destroyRef.destroyed) afterLoad?.();
        }),
      )
      .subscribe({
        next: (items) => {
          const selected = this.brandId();
          const brand = items.find((item) => item.field === 'foodBrand' && item.id === selected);
          const previous = this.options().find((item) => item.id === selected);
          const variety = this.varietyName().trim();
          if (previous && variety && (!brand || (previous.active && !brand.active))) {
            this.saveError.set({
              message: 'varietyBlocked',
              optionId: brand?.id,
              brand: brand?.name ?? previous.name,
              variety,
            });
          }
          this.items.set(items);
          this.loaded.set(true);
          if (!brand) {
            this.brandId.set('');
            this.varietyName.set('');
            this.setDuplicate(this.varietyName, null);
          }
          if (this.renameId() && !items.some((option) => option.id === this.renameId())) {
            this.cancelRename();
          }
        },
        error: () => this.loadError.set(true),
      });
  }

  protected retryLoad(): void {
    const origin = this.element.ownerDocument.activeElement;
    this.load(() =>
      this.restoreFocus(
        origin,
        () => this.varietyError() ?? this.rowAction(this.inUse(), 'in-use'),
      ),
    );
  }

  private varietyError(): HTMLElement | null {
    const error = this.saveError();
    if (error?.message === 'saveError' && error.optionId === this.brandId())
      return this.rowAction(error.optionId, 'error');
    if (error?.message !== 'varietyBlocked') return null;
    return error.optionId
      ? this.rowAction(error.optionId, 'error')
      : this.element.querySelector<HTMLElement>('.catalog-error');
  }

  protected errorText(error: CatalogError): string {
    if (error.message === 'varietyBlocked') {
      return error.optionId
        ? this.copy().brandHidden(error.brand, error.variety)
        : this.copy().brandRemoved(error.brand, error.variety);
    }
    return error.message === 'optionUnavailable'
      ? this.copy().optionUnavailable(error.name)
      : this.copy()[error.message];
  }

  protected selectField(field: string): void {
    if (!this.fields.some((option) => option === field)) return;
    this.field.set(field as Field);
    this.brandId.set('');
    this.resetForm();
  }

  protected toggleBrand(option: ManagedOption): void {
    if (this.saveError()?.message === 'varietyBlocked') this.saveError.set(null);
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
      input,
    });
  }

  protected beginRename(option: ManagedOption): void {
    this.saved.set(false);
    this.setDuplicate(this.renameName, null);
    this.renameId.set(option.id);
    this.renameName.set(option.name);
    this.focusAfterRender(() => this.rowAction(option.id, 'name'));
  }

  protected cancelRename(option?: ManagedOption): void {
    this.renameId.set(null);
    this.renameName.set('');
    this.setDuplicate(this.renameName, null);
    if (option) this.focusAfterRender(() => this.rowAction(option.id, 'rename'));
  }

  protected rename(option: ManagedOption, input: HTMLInputElement): void {
    const name = this.renameName().trim();
    if (!name || this.disabled()) return;
    if (this.renameFeedback.lengthError()) {
      input.focus();
      return;
    }
    this.change(option, { name }, this.renameName, input);
  }

  protected toggleVisibility(option: ManagedOption): void {
    if (this.disabled()) return;
    this.change(option, { active: !option.active });
  }

  protected deleteOption(option: ManagedOption, brand?: ManagedOption): void {
    if (this.disabled()) return;
    this.dialog
      .open(PermanentDeletionConfirmationDialog, {
        data: {
          subject: brand ? this.copy().varietySubject(option.name, brand.name) : option.name,
          extraDescription:
            option.field === 'foodBrand' ? this.copy().deleteBrand : this.copy().deleteOption,
        },
      })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((confirmed) => {
        if (confirmed === true && !this.disabled()) {
          this.mutate(this.http.delete(this.optionEndpoint(option)), { option, deleting: true });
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
    input?: HTMLInputElement,
  ): void {
    this.mutate(this.http.patch(this.optionEndpoint(option), change), { option, draft, input });
  }

  private mutate(
    request: Observable<unknown>,
    { option, draft, input, deleting }: CatalogMutation,
  ): void {
    const origin = this.element.ownerDocument.activeElement;
    const neighboringId = option && this.neighboringOptionId(option);
    const nearOption = () =>
      this.rowAction(neighboringId, 'label') ?? this.rowAction(option?.brandId, 'varieties');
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
          this.load(() =>
            this.restoreFocus(origin, () => {
              if (deleting) return nearOption();
              if (option) return this.rowAction(option.id, draft ? 'rename' : 'visibility');
              return input;
            }),
          );
          this.optionsService.refreshOptions();
          this.optionsService.refreshVarieties();
        },
        error: (error: HttpErrorResponse) => {
          if (
            deleting &&
            option &&
            error.status === 409 &&
            error.error?.code === 'CAT_CATALOG_OPTION_IN_USE'
          ) {
            this.inUse.set(option.id);
            this.load(() =>
              this.restoreFocus(origin, () => this.rowAction(option.id, 'in-use') ?? nearOption()),
            );
          } else if (error.status === 400 && draft === this.varietyName) {
            // Only a fresh catalog can tell whether the parent is still available.
            this.load(() => {
              if (!this.saveError())
                this.saveError.set({ message: 'saveError', optionId: this.brandId() });
              this.restoreFocus(origin, () => this.varietyError() ?? input);
            });
          } else if (error.status === 409 && draft && submittedName !== undefined) {
            this.setDuplicate(draft, catalogOptionKey(submittedName.trim()));
            this.restoreFocus(origin, () => input);
          } else if (error.status === 404 && option) {
            this.load(() => {
              if (this.saveError()?.message === 'varietyBlocked') {
                this.restoreFocus(origin, () => this.varietyError());
                return;
              }
              const optionId = [neighboringId, option.brandId ?? undefined].find((candidate) =>
                this.items().some(({ id }) => id === candidate),
              );
              this.saveError.set({ message: 'optionUnavailable', name: option.name, optionId });
              this.restoreFocus(origin, () =>
                this.element.querySelector<HTMLElement>('.catalog-error'),
              );
            });
          } else {
            this.saveError.set({
              message: deleting ? 'deleteError' : 'saveError',
              optionId: option?.id,
            });
            this.restoreFocus(origin, () => input ?? this.rowAction(option?.id, 'error'));
          }
        },
      });
  }

  private neighboringOptionId(option: ManagedOption): string | undefined {
    const siblings = option.brandId ? this.varieties() : this.options();
    const index = siblings.findIndex(({ id }) => id === option.id);
    return (siblings[index + 1] ?? siblings[index - 1])?.id;
  }

  private rowAction(id: string | null | undefined, action: string): HTMLElement | null {
    if (!id) return null;
    const row = Array.from(
      this.element.querySelectorAll<HTMLElement>('[data-catalog-option]'),
    ).find((element) => element.dataset['catalogOption'] === id);
    return row?.querySelector(`[data-catalog-action="${action}"]`) ?? null;
  }

  private restoreFocus(origin: Element | null, target: () => HTMLElement | null | undefined): void {
    this.focusAfterRender(
      () =>
        (this.loadError()
          ? this.element.querySelector<HTMLElement>('.catalog-load-retry')
          : target()) ?? this.element.querySelector<HTMLElement>('select'),
      origin,
    );
  }

  private focusAfterRender(
    target: () => HTMLElement | null | undefined,
    origin = this.element.ownerDocument.activeElement,
  ): void {
    afterNextRender(
      () => {
        // NgModel applies the enabled state of the input in a microtask after rendering.
        queueMicrotask(() => {
          if (!this.element.isConnected) return;
          const document = this.element.ownerDocument;
          if (document.activeElement === origin || document.activeElement === document.body) {
            target()?.focus();
          }
        });
      },
      { injector: this.injector },
    );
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
