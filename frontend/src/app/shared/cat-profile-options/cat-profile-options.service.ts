import { HttpClient } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { Subject, Subscription, take } from 'rxjs';
import { API_BASE_URL } from '../../core/config/api.config';

export type CatProfileOptionFieldKey =
  | 'breed'
  | 'coat'
  | 'color'
  | 'foodBrand'
  | 'litterDetail'
  | 'lastInternalDewormerName'
  | 'lastExternalDewormerName';

export function catProfileOptionTextLimit(field: CatProfileOptionFieldKey | 'foodDetail'): number {
  return field === 'foodDetail' ? 255 : 100;
}

export interface CatProfileOption {
  id: string;
  name: string;
}

export interface FoodVarietyOption extends CatProfileOption {
  brandId: string;
}

export type CatProfileOptions = Record<
  Exclude<CatProfileOptionFieldKey, 'litterDetail'>,
  CatProfileOption[]
> & {
  litterDetail?: CatProfileOption[];
};

export function catalogOptionKey(value: string): string {
  return value
    .replace(/[\t-\r\u0085\p{Z}]+/gu, ' ')
    .replace(/^ | $/g, '')
    .toLowerCase();
}

export function matchingFoodBrandId(
  brands: CatProfileOption[] | undefined,
  name: string,
): string | undefined {
  const key = catalogOptionKey(name);
  return brands?.find((brand) => catalogOptionKey(brand.name) === key)?.id;
}

@Injectable({ providedIn: 'root' })
export class CatProfileOptionsService {
  private readonly http = inject(HttpClient);
  private readonly options = signal<CatProfileOptions | null>(null);
  private catalogRequest?: Subscription;
  private readonly catalogLoaded = new Subject<boolean>();
  private readonly foodVarieties = signal<FoodVarietyOption[] | null>(null);
  private varietiesRequest?: Subscription;
  private readonly varietiesLoaded = new Subject<boolean>();

  readonly catalog = this.options.asReadonly();
  readonly varieties = this.foodVarieties.asReadonly();

  loadVarieties(): void {
    if (this.varietiesRequest?.closed !== false) this.refreshVarieties();
  }

  refreshVarieties(onResult?: (loaded: boolean) => void): Subscription {
    const result = onResult
      ? this.varietiesLoaded.pipe(take(1)).subscribe(onResult)
      : Subscription.EMPTY;
    this.varietiesRequest?.unsubscribe();
    this.varietiesRequest = this.http
      .get<FoodVarietyOption[]>(`${API_BASE_URL}/food-brands/varieties`)
      .subscribe({
        next: (varieties) => {
          this.foodVarieties.set(varieties);
          this.varietiesLoaded.next(true);
        },
        error: () => this.varietiesLoaded.next(false),
      });
    return result;
  }

  publish(field: CatProfileOptionFieldKey | 'foodDetail', name: string, brandId?: string) {
    return this.http.post<CatProfileOption>(`${API_BASE_URL}/cat-profile-options`, {
      field,
      name,
      brandId,
    });
  }

  load(): void {
    if (this.catalogRequest?.closed !== false) this.refreshOptions();
  }

  refreshOptions(onResult?: (loaded: boolean) => void): Subscription {
    const result = onResult
      ? this.catalogLoaded.pipe(take(1)).subscribe(onResult)
      : Subscription.EMPTY;
    this.catalogRequest?.unsubscribe();
    this.catalogRequest = this.http
      .get<CatProfileOptions>(`${API_BASE_URL}/cat-profile-options`)
      .subscribe({
        next: (options) => {
          this.options.set(options);
          this.catalogLoaded.next(true);
        },
        error: () => this.catalogLoaded.next(false),
      });
    return result;
  }
}
