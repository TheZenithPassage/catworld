import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  model,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatAutocomplete, MatAutocompleteTrigger, MatOption } from '@angular/material/autocomplete';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatError, MatFormField, MatLabel, MatSuffix } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { finalize } from 'rxjs';
import { AuthSessionService } from '../../core/auth/auth-session.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { fieldErrorMatcher } from '../forms/form-field-error';
import { CatalogPublication, CatalogPublicationDialog } from './catalog-publication-dialog';
import {
  catalogOptionKey,
  catProfileOptionTextLimit,
  CatProfileOption,
  CatProfileOptionFieldKey,
  CatProfileOptionsService,
} from './cat-profile-options.service';

@Component({
  selector: 'app-cat-profile-option-field',
  imports: [
    FormsModule,
    MatAutocomplete,
    MatAutocompleteTrigger,
    MatOption,
    MatButton,
    MatIconButton,
    MatError,
    MatFormField,
    MatInput,
    MatLabel,
    MatSuffix,
  ],
  templateUrl: './cat-profile-option-field.html',
  styleUrl: './cat-profile-option-field.scss',
  host: { 'data-feedback-group': '' },
})
export class CatProfileOptionField {
  private readonly options = inject(CatProfileOptionsService);
  private readonly auth = inject(AuthSessionService);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);

  readonly text = inject(I18nService).text;
  readonly field = input.required<CatProfileOptionFieldKey | 'foodDetail'>();
  readonly label = input.required<string>();
  readonly controlName = input<string>();
  readonly disabled = input(false);
  readonly catalogAvailable = input(true);
  readonly brandId = input<string>();
  readonly brandName = input('');
  readonly selectionUnavailable = input(false);
  readonly selectionChanged = input(false);
  readonly retainEquivalentSelection = input(false);
  readonly value = model.required<string>();
  readonly optionId = model<string>();
  readonly textEdited = output<string>();
  readonly optionChosen = output<CatProfileOption>();
  readonly focused = signal(false);
  readonly confirmingPublication = signal(false);
  readonly lengthError = computed(() => {
    const limit = catProfileOptionTextLimit(this.field());
    return this.value().trim().length > limit
      ? this.text().validation.maxLength(this.label(), limit)
      : null;
  });
  readonly lengthMatcher = fieldErrorMatcher(this.lengthError);
  readonly selected = computed(() => !!this.optionId() && !this.selectionUnavailable());

  private readonly entries = computed(() => {
    if (!this.catalogAvailable()) return null;
    const field = this.field();
    if (field !== 'foodDetail') return this.options.catalog()?.[field] ?? null;
    const brandId = this.brandId();
    return brandId
      ? (this.options.varieties()?.filter((option) => option.brandId === brandId) ?? null)
      : [];
  });
  private readonly search = computed(() => catalogOptionKey(this.value()));
  readonly suggestions = computed(() =>
    (this.entries() ?? []).filter(({ name }) => catalogOptionKey(name).includes(this.search())),
  );
  readonly example = computed(() => {
    const field = this.field();
    return this.focused() &&
      !this.value() &&
      (field === 'breed' || field === 'foodBrand' || field === 'foodDetail')
      ? this.text().cats.form.catalogExamples[field]
      : '';
  });
  readonly catalogName = computed(() => {
    const field = this.field();
    if (field === 'coat' || field === 'color') return '';
    const copy = this.text().cats.form;
    return field === 'foodDetail'
      ? copy.varietyCatalog(this.brandName())
      : copy.catalogNames[field];
  });
  readonly canPublish = computed(
    () =>
      !this.disabled() &&
      !this.lengthError() &&
      !this.selectionUnavailable() &&
      !this.selectionChanged() &&
      !this.confirmingPublication() &&
      this.auth.hasRole('ADMIN') &&
      !!this.catalogName() &&
      !!this.search() &&
      !this.optionId() &&
      (this.field() !== 'foodDetail' || !!this.brandId()) &&
      this.entries()?.every(({ name }) => catalogOptionKey(name) !== this.search()) === true,
  );

  readonly displayName = (value: string | CatProfileOption | null): string =>
    typeof value === 'string' ? value : (value?.name ?? '');

  constructor() {
    effect(() => {
      if (this.field() === 'foodDetail' && this.brandId() && !this.options.varieties()) {
        this.options.loadVarieties();
      }
    });
  }

  loadOptions(): void {
    if (!this.catalogAvailable()) return;
    if (this.field() === 'foodDetail') {
      if (this.brandId()) this.options.loadVarieties();
    } else {
      this.options.load();
    }
  }

  changeValue(value: string | CatProfileOption): void {
    if (typeof value !== 'string' || value === this.value()) return;
    const sameName = catalogOptionKey(value) === catalogOptionKey(this.value());
    this.value.set(value);
    if (!this.retainEquivalentSelection() || !sameName) this.optionId.set(undefined);
    this.textEdited.emit(value);
  }

  clear(input: HTMLInputElement): void {
    this.changeValue('');
    input.focus();
  }

  select(option: CatProfileOption): void {
    if (!this.catalogAvailable()) return;
    this.value.set(option.name);
    this.optionId.set(option.id);
    this.optionChosen.emit(option);
  }

  publish(): void {
    if (!this.canPublish()) return;
    const dialog = this.dialog.open<CatalogPublicationDialog, CatalogPublication, CatProfileOption>(
      CatalogPublicationDialog,
      {
        data: {
          field: this.field(),
          name: this.value().trim(),
          brandId: this.brandId(),
          catalog: this.catalogName(),
        },
      },
    );
    this.confirmingPublication.set(true);
    dialog
      .afterClosed()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          dialog.close();
          this.confirmingPublication.set(false);
        }),
      )
      .subscribe((option) => {
        if (!option) return;
        if (this.field() === 'foodDetail') this.options.refreshVarieties();
        else this.options.refreshOptions();
        this.select(option);
      });
  }
}
