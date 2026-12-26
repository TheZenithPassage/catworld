import { Component, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatSuffix, MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatPaginator, PageEvent } from '@angular/material/paginator';
import { PaginatorLayout } from '../../../../shared/pagination/paginator-layout';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { createLanguageResetError } from '../../../../core/i18n/language-reset-error';
import { DirectoryDetailReturn } from '../../../../shared/entity-detail/directory-detail-return';
import { EntityDetailDialogService } from '../../../../shared/entity-detail/entity-detail-dialog.service';
import { UiStateComponent } from '../../../../shared/ui-state/ui-state';
import { VetOverviewItem } from '../../models/vet.model';
import { VetApiService } from '../../services/vet-api.service';
import { SectionHelp } from '../../../../shared/guidance/section-help';
import { ContextHelp } from '../../../../shared/guidance/context-help';

@Component({
  selector: 'app-vets-overview-page',
  imports: [
    SectionHelp,
    ContextHelp,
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
  templateUrl: './vets-overview-page.html',
})
export class VetsOverviewPage {
  private readonly api = inject(VetApiService);
  private readonly i18n = inject(I18nService);
  private readonly details = inject(EntityDetailDialogService);
  private readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('q');
  private request?: Subscription;
  private emptyStateRequest?: Subscription;
  private timer?: ReturnType<typeof setTimeout>;
  private requestId = 0;
  private destroyed = false;
  readonly text = this.i18n.text;
  readonly vets = signal<VetOverviewItem[]>([]);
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
    });
    this.loadVets();
  }
  loadVets(page = this.page(), refresh?: DirectoryDetailReturn): void {
    if (this.destroyed) return;
    const id = ++this.requestId;
    this.request?.unsubscribe();
    this.emptyStateRequest?.unsubscribe();
    if (!refresh) this.loading.set(true);
    this.error.set(null);
    const query = this.searchText().trim();
    this.request = this.api.getVetOverview(page, query).subscribe({
      next: (r) => {
        if (id !== this.requestId) return;
        const lastValidPage = Math.max(0, Math.ceil(r.totalElements / this.pageSize) - 1);
        if (page > lastValidPage) {
          this.loadVets(lastValidPage, refresh);
          return;
        }
        refresh?.replacing(r.items);
        this.vets.set(r.items);
        this.page.set(r.page);
        this.totalElements.set(r.totalElements);
        if (r.totalElements === 0 && query) {
          this.resolveGlobalEmptyState(id);
          return;
        }
        this.globallyEmpty.set(r.totalElements === 0);
        this.loading.set(false);
      },
      error: () => {
        if (id === this.requestId) {
          refresh?.replacing([]);
          this.error.set(this.text().vets.overview.errorLoading);
          this.loading.set(false);
        }
      },
    });
  }
  setSearchText(value: string): void {
    this.requestId++;
    this.request?.unsubscribe();
    this.emptyStateRequest?.unsubscribe();
    this.searchText.set(value);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = undefined;
      if (this.destroyed) return;
      this.page.set(0);
      this.loadVets(0);
    }, 300);
  }
  clearSearch(): void {
    clearTimeout(this.timer);
    this.searchText.set('');
    this.page.set(0);
    this.loadVets(0);
  }
  changePage(e: PageEvent): void {
    this.loadVets(e.pageIndex);
  }
  formatOptionalValue(v: string | null): string {
    return v || this.text().vets.emptyValue;
  }
  openVet(v: VetOverviewItem, trigger?: EventTarget | null): void {
    const focus = new DirectoryDetailReturn(v.id, trigger, () => this.searchInput()?.nativeElement);
    this.details.open({ entityType: 'vet', entityId: v.id }).subscribe({
      next: () => this.loadVets(this.page(), focus),
      complete: () => focus.closed(),
    });
  }
  activateVet(e: KeyboardEvent, v: VetOverviewItem): void {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      this.openVet(v, e.currentTarget);
    }
  }
  private resolveGlobalEmptyState(id: number): void {
    if (this.destroyed || id !== this.requestId) return;
    this.emptyStateRequest = this.api.getVetOverview(0, '').subscribe({
      next: (result) => {
        if (this.destroyed || id !== this.requestId) return;
        this.globallyEmpty.set(result.totalElements === 0);
        this.loading.set(false);
      },
      error: () => {
        if (!this.destroyed && id === this.requestId) {
          this.error.set(this.text().vets.overview.errorLoading);
          this.loading.set(false);
        }
      },
    });
  }
}
