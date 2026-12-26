import { HttpErrorResponse } from '@angular/common/http';
import { computed, effect, signal, untracked, WritableSignal } from '@angular/core';
import {
  catalogOptionKey,
  CatProfileOption,
  CatProfileOptionsService,
  matchingFoodBrandId,
} from '../../../shared/cat-profile-options/cat-profile-options.service';
import type {
  CatCatalogSelection,
  CatCatalogText,
  CatCatalogSelectionField,
} from '../models/cat.model';

const ordinaryFields = [
  'foodBrand',
  'breed',
  'litterDetail',
  'lastInternalDewormerName',
  'lastExternalDewormerName',
] as const;
const fields = [...ordinaryFields, 'foodDetail'] as const;

export class CatCatalogDraft {
  readonly brand = signal('');
  readonly detail = signal('');
  private readonly unavailable = signal<CatCatalogSelectionField[]>([]);
  private readonly changed = signal<CatCatalogSelectionField | undefined>(undefined);
  private readonly savedBrandName = signal('');
  private savedSelection: CatCatalogSelection = {};

  readonly unavailableFields = this.unavailable.asReadonly();
  readonly changedField = this.changed.asReadonly();
  readonly brandId = computed(() => {
    if (this.unavailable().includes('foodBrand')) return undefined;
    const brands = this.options.catalog()?.foodBrand;
    const selected = this.selection().foodBrand;
    if (selected) {
      return brands && !brands.some(({ id }) => id === selected) ? undefined : selected;
    }
    return this.brand() !== this.savedBrandName()
      ? matchingFoodBrandId(brands, this.brand())
      : undefined;
  });

  constructor(
    private readonly options: CatProfileOptionsService,
    private readonly selection: WritableSignal<CatCatalogSelection>,
  ) {
    effect(() => {
      const catalog = this.options.catalog();
      if (!catalog) return;
      untracked(() => {
        for (const field of ordinaryFields) {
          const selected = this.selection()[field];
          const options = catalog[field];
          if (selected && options && !options.some(({ id }) => id === selected)) {
            this.markUnavailable(field);
            if (field === 'foodBrand') this.markUnavailable('foodDetail');
          }
        }
      });
    });
    effect(() => {
      const varieties = this.options.varieties();
      if (!varieties) return;
      untracked(() => {
        const { foodBrand, foodDetail } = this.selection();
        if (
          foodDetail &&
          !varieties.some(({ id, brandId }) => id === foodDetail && brandId === foodBrand)
        ) {
          this.markUnavailable('foodDetail');
        }
      });
    });
  }

  loadSaved(brand: string, detail: string, selection: CatCatalogSelection): void {
    this.savedBrandName.set(brand);
    this.savedSelection = selection;
    this.restore(brand, detail, selection);
  }

  restore(
    brand: string,
    detail: string,
    selection: CatCatalogSelection,
    unavailableFields: CatCatalogSelectionField[] = [],
    changedField?: CatCatalogSelectionField,
  ): void {
    this.brand.set(brand);
    this.detail.set(detail);
    this.selection.set(selection);
    this.unavailable.set(unavailableFields);
    this.changed.set(changedField);
  }

  editBrand(name: string): void {
    if (catalogOptionKey(name) !== catalogOptionKey(this.brand())) this.clearDetail();
    this.edit('foodBrand', this.brand, name);
  }

  chooseBrand(option: CatProfileOption): void {
    if (option.id !== this.brandId()) this.clearDetail();
    this.brand.set(option.name);
    this.setSelection('foodBrand', option.id);
  }

  editDetail(name: string): void {
    this.edit('foodDetail', this.detail, name);
  }

  chooseDetail(option: CatProfileOption): void {
    const brandId = this.brandId();
    if (!brandId) return;
    // Choosing a variety also commits the brand identity it was offered under.
    if (!this.selection().foodBrand) {
      this.setSelection('foodBrand', brandId);
    }
    this.detail.set(option.name);
    this.setSelection('foodDetail', option.id);
  }

  edit(field: CatCatalogSelectionField, name: WritableSignal<string>, value: string): void {
    const changedName = catalogOptionKey(value) !== catalogOptionKey(name());
    name.set(value);
    if (changedName) this.setSelection(field);
  }

  choose(
    field: CatCatalogSelectionField,
    name: WritableSignal<string>,
    option: CatProfileOption,
  ): void {
    name.set(option.name);
    this.setSelection(field, option.id);
  }

  clear(field: CatCatalogSelectionField): void {
    this.setSelection(field);
  }

  markRejected(values: CatCatalogText): void {
    for (const field of fields) {
      if (values[field]) this.markUnavailable(field);
    }
  }

  markChanged(error: unknown): boolean {
    if (
      !(error instanceof HttpErrorResponse) ||
      error.status !== 409 ||
      error.error?.code !== 'CAT_CATALOG_SELECTION_CHANGED'
    ) {
      return false;
    }
    const field = error.error.field as CatCatalogSelectionField;
    if (!fields.includes(field)) return false;
    this.rememberUnavailable(field);
    if (field === 'foodBrand') this.markUnavailable('foodDetail');
    this.changed.set(field);
    this.options.refreshOptions();
    if (field === 'foodBrand' || field === 'foodDetail') this.options.refreshVarieties();
    return true;
  }

  private markUnavailable(field: CatCatalogSelectionField): void {
    const selected = this.selection()[field];
    if (selected && selected !== this.savedSelection[field]) this.rememberUnavailable(field);
  }

  private rememberUnavailable(field: CatCatalogSelectionField): void {
    if (!this.unavailable().includes(field))
      this.unavailable.update((current) => [...current, field]);
  }

  private clearDetail(): void {
    this.detail.set('');
    this.setSelection('foodDetail', undefined);
  }

  private setSelection(field: CatCatalogSelectionField, id?: string): void {
    this.selection.update((current) => ({ ...current, [field]: id }));
    this.unavailable.update((current) => current.filter((entry) => entry !== field));
    if (this.changed() === field) this.changed.set(undefined);
  }
}
