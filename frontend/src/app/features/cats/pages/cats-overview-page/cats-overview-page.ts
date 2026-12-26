import type { CatPhotoFrame } from '../../models/cat.model';
import {
  afterNextRender,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatSuffix, MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatPaginator, PageEvent } from '@angular/material/paginator';
import { PaginatorLayout } from '../../../../shared/pagination/paginator-layout';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { DeceasedMarker } from '../../../../shared/deceased-marker/deceased-marker';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { createLanguageResetError } from '../../../../core/i18n/language-reset-error';
import { DirectoryDetailReturn } from '../../../../shared/entity-detail/directory-detail-return';
import { EntityDetailDialogService } from '../../../../shared/entity-detail/entity-detail-dialog.service';
import { UiStateComponent } from '../../../../shared/ui-state/ui-state';
import { CatOverviewItem } from '../../models/cat.model';
import { CatApiService } from '../../services/cat-api.service';
import { SectionHelp } from '../../../../shared/guidance/section-help';
import { ContextHelp } from '../../../../shared/guidance/context-help';

@Component({
  selector: 'app-cats-overview-page',
  imports: [
    SectionHelp,
    ContextHelp,
    DeceasedMarker,
    MatButton,
    MatFormField,
    MatSuffix,
    MatInput,
    MatLabel,
    MatPaginator,
    PaginatorLayout,
    RouterLink,
    UiStateComponent,
  ],
  templateUrl: './cats-overview-page.html',
  styleUrl: './cats-overview-page.scss',
})
export class CatsOverviewPage {
  private readonly api = inject(CatApiService);
  private readonly i18n = inject(I18nService);
  private readonly details = inject(EntityDetailDialogService);
  private readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('q');
  private request?: Subscription;
  private emptyStateRequest?: Subscription;
  private timer?: ReturnType<typeof setTimeout>;
  private photoObserverTimer?: ReturnType<typeof setTimeout>;
  private requestId = 0;
  private destroyed = false;
  private observer?: IntersectionObserver;
  private readonly photoRequests = new Map<string, Subscription>();
  private readonly urls = new Map<string, string>();
  readonly text = this.i18n.text;
  readonly cats = signal<CatOverviewItem[]>([]);
  readonly photos = signal<Record<string, { url: string; frame: CatPhotoFrame }>>({});
  readonly loading = signal(false);
  readonly error = createLanguageResetError(this.i18n.language);
  readonly searchText = signal('');
  readonly globallyEmpty = signal(false);
  readonly page = signal(0);
  readonly totalElements = signal(0);
  readonly pageSize = 10;
  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.requestId++;
      clearTimeout(this.timer);
      this.request?.unsubscribe();
      this.emptyStateRequest?.unsubscribe();
      this.retirePhotos();
    });
    afterNextRender(() => this.loadCats());
  }
  loadCats(page = this.page(), refresh?: DirectoryDetailReturn): void {
    if (this.destroyed) return;
    const id = ++this.requestId;
    this.request?.unsubscribe();
    this.emptyStateRequest?.unsubscribe();
    if (!refresh) this.retirePhotos();
    if (!refresh) this.loading.set(true);
    this.error.set(null);
    const query = this.searchText().trim();
    this.request = this.api.getCatOverview(page, query).subscribe({
      next: (r) => {
        if (id !== this.requestId) return;
        const lastValidPage = Math.max(0, Math.ceil(r.totalElements / this.pageSize) - 1);
        if (page > lastValidPage) {
          this.loadCats(lastValidPage, refresh);
          return;
        }
        if (refresh) this.retirePhotos();
        refresh?.replacing(r.items);
        this.cats.set(r.items);
        this.page.set(r.page);
        this.totalElements.set(r.totalElements);
        if (r.totalElements === 0 && query) {
          this.resolveGlobalEmptyState(id);
          return;
        }
        this.globallyEmpty.set(r.totalElements === 0);
        this.loading.set(false);
        this.photoObserverTimer = setTimeout(() => {
          this.photoObserverTimer = undefined;
          if (!this.destroyed && id === this.requestId) this.observePhotos(id);
        });
      },
      error: () => {
        if (id === this.requestId) {
          refresh?.replacing([]);
          this.error.set(this.text().cats.overview.errorLoading);
          this.loading.set(false);
        }
      },
    });
  }
  setSearchText(v: string): void {
    this.requestId++;
    this.request?.unsubscribe();
    this.emptyStateRequest?.unsubscribe();
    this.searchText.set(v);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = undefined;
      if (this.destroyed) return;
      this.page.set(0);
      this.loadCats(0);
    }, 300);
  }
  clearSearch(): void {
    clearTimeout(this.timer);
    this.searchText.set('');
    this.page.set(0);
    this.loadCats(0);
  }
  changePage(e: PageEvent): void {
    this.loadCats(e.pageIndex);
  }
  openCat(c: CatOverviewItem, trigger?: EventTarget | null): void {
    const focus = new DirectoryDetailReturn(c.id, trigger, () => this.searchInput()?.nativeElement);
    this.details.open({ entityType: 'cat', entityId: c.id }).subscribe({
      next: () => this.loadCats(this.page(), focus),
      complete: () => focus.closed(),
    });
  }
  activateCat(e: KeyboardEvent, c: CatOverviewItem): void {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      this.openCat(c, e.currentTarget);
    }
  }
  private resolveGlobalEmptyState(id: number): void {
    if (this.destroyed || id !== this.requestId) return;
    this.emptyStateRequest = this.api.getCatOverview(0, '').subscribe({
      next: (result) => {
        if (this.destroyed || id !== this.requestId) return;
        this.globallyEmpty.set(result.totalElements === 0);
        this.loading.set(false);
      },
      error: () => {
        if (!this.destroyed && id === this.requestId) {
          this.error.set(this.text().cats.overview.errorLoading);
          this.loading.set(false);
        }
      },
    });
  }
  private observePhotos(generation: number): void {
    if (this.destroyed || generation !== this.requestId) return;
    this.observer?.disconnect();
    this.observer = new IntersectionObserver(
      (entries) => {
        if (this.destroyed || generation !== this.requestId) return;
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const id = (entry.target as HTMLElement).dataset['catId'];
          if (id) this.loadPhoto(id, generation);
          this.observer?.unobserve(entry.target);
        }
      },
      { rootMargin: '160px' },
    );
    document
      .querySelectorAll<HTMLElement>('[data-cat-photo="true"]')
      .forEach((el) => this.observer?.observe(el));
  }
  private loadPhoto(id: string, generation: number): void {
    if (
      this.destroyed ||
      generation !== this.requestId ||
      this.photoRequests.has(id) ||
      this.urls.has(id)
    )
      return;
    this.photoRequests.set(
      id,
      this.api.getFramedCatPhoto(id).subscribe({
        next: ({ blob, frame }) => {
          this.photoRequests.delete(id);
          if (this.destroyed || generation !== this.requestId) return;
          const url = URL.createObjectURL(blob);
          this.urls.set(id, url);
          this.photos.update((p) => ({ ...p, [id]: { url, frame } }));
        },
        error: () => this.photoRequests.delete(id),
      }),
    );
  }
  private retirePhotos(): void {
    clearTimeout(this.photoObserverTimer);
    this.photoObserverTimer = undefined;
    this.observer?.disconnect();
    this.observer = undefined;
    this.photoRequests.forEach((r) => r.unsubscribe());
    this.photoRequests.clear();
    this.urls.forEach((url) => URL.revokeObjectURL(url));
    this.urls.clear();
    this.photos.set({});
  }
}
