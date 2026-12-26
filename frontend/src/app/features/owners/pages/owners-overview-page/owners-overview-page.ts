import { SectionHelp } from '../../../../shared/guidance/section-help';
import { Guidance, HelpTarget } from '../../../../shared/guidance/guidance';
import { AuthSessionService } from '../../../../core/auth/auth-session.service';
import {
  Component,
  computed,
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
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { DeceasedMarker } from '../../../../shared/deceased-marker/deceased-marker';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { createLanguageResetError } from '../../../../core/i18n/language-reset-error';
import { DirectoryDetailReturn } from '../../../../shared/entity-detail/directory-detail-return';
import { EntityDetailDialogService } from '../../../../shared/entity-detail/entity-detail-dialog.service';
import { UiStateComponent } from '../../../../shared/ui-state/ui-state';
import { OwnerOverviewItem } from '../../models/owner.model';
import { OwnerApiService } from '../../services/owner-api.service';

import { ContextHelp } from '../../../../shared/guidance/context-help';

@Component({
  selector: 'app-owners-overview-page',
  imports: [
    ContextHelp,
    SectionHelp,
    HelpTarget,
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
  templateUrl: './owners-overview-page.html',
})
export class OwnersOverviewPage {
  private readonly api = inject(OwnerApiService);
  private readonly i18n = inject(I18nService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly details = inject(EntityDetailDialogService);
  private readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('searchInput');
  private request?: Subscription;
  private emptyStateRequest?: Subscription;
  private selectedRequest?: Subscription;
  private searchTimer?: ReturnType<typeof setTimeout>;
  private scrollTimer?: ReturnType<typeof setTimeout>;
  private requestId = 0;
  private destroyed = false;
  private readonly auth = inject(AuthSessionService);
  readonly canShare = computed(() => this.auth.hasRole('ADMIN'));
  readonly guidance = inject(Guidance);
  readonly text = this.i18n.text;
  readonly owners = signal<OwnerOverviewItem[]>([]);
  readonly loading = signal(false);
  readonly error = createLanguageResetError(this.i18n.language);
  readonly searchText = signal('');
  readonly globallyEmpty = signal(false);
  readonly page = signal(0);
  readonly totalElements = signal(0);
  readonly pageSize = 10;
  readonly selectedOwnerId = signal<string | null>(null);
  readonly selectedOwner = signal<OwnerOverviewItem | null>(null);
  readonly visibleOwners = computed(() => {
    const owners = this.owners();
    const selected = this.selectedOwner();
    return selected && !owners.some((owner) => owner.id === selected.id)
      ? [selected, ...owners]
      : owners;
  });
  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.requestId++;
      clearTimeout(this.searchTimer);
      clearTimeout(this.scrollTimer);
      this.request?.unsubscribe();
      this.emptyStateRequest?.unsubscribe();
      this.selectedRequest?.unsubscribe();
    });
    const q = this.route.snapshot.queryParamMap;
    this.searchText.set(q.get('search') ?? '');
    this.selectedOwnerId.set(q.get('selectedOwnerId'));
    this.loadOwners();
  }
  loadOwners(page = this.page(), refresh?: DirectoryDetailReturn): void {
    if (this.destroyed) return;
    const id = ++this.requestId;
    this.request?.unsubscribe();
    this.emptyStateRequest?.unsubscribe();
    if (!refresh) this.loading.set(true);
    this.error.set(null);
    const query = this.searchText().trim();
    this.request = this.api.getOwnerOverview(page, query).subscribe({
      next: (result) => {
        if (id !== this.requestId) return;
        const lastValidPage = Math.max(0, Math.ceil(result.totalElements / this.pageSize) - 1);
        if (page > lastValidPage) {
          this.loadOwners(lastValidPage, refresh);
          return;
        }
        refresh?.replacing(result.items);
        this.owners.set(result.items);
        this.page.set(result.page);
        this.totalElements.set(result.totalElements);
        if (result.totalElements === 0 && query) {
          this.resolveGlobalEmptyState(id);
          return;
        }
        this.globallyEmpty.set(result.totalElements === 0);
        this.loading.set(false);
        this.resolveSelectedOwner(result.items);
      },
      error: () => {
        if (id === this.requestId) {
          refresh?.replacing([]);
          this.error.set(this.text().owners.overview.errorLoading);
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
    this.selectedOwnerId.set(null);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => {
      this.searchTimer = undefined;
      if (this.destroyed) return;
      this.page.set(0);
      this.loadOwners(0);
    }, 300);
  }
  clearSearch(): void {
    clearTimeout(this.searchTimer);
    this.searchText.set('');
    this.selectedOwnerId.set(null);
    this.page.set(0);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { search: null, selectedOwnerId: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    this.loadOwners(0);
  }
  changePage(event: PageEvent): void {
    this.loadOwners(event.pageIndex);
  }
  openOwner(owner: Pick<OwnerOverviewItem, 'id'>, trigger?: EventTarget | null): void {
    const focus = new DirectoryDetailReturn(
      owner.id,
      trigger,
      () => this.searchInput()?.nativeElement,
    );
    this.details.open({ entityType: 'owner', entityId: owner.id }).subscribe({
      next: () => this.loadOwners(this.page(), focus),
      complete: () => focus.closed(),
    });
  }
  activateOwner(event: KeyboardEvent, owner: OwnerOverviewItem): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.openOwner(owner, event.currentTarget);
    }
  }
  isSelectedOwner(owner: OwnerOverviewItem): boolean {
    return owner.id === this.selectedOwnerId();
  }
  private resolveGlobalEmptyState(id: number): void {
    if (this.destroyed || id !== this.requestId) return;
    this.emptyStateRequest = this.api.getOwnerOverview(0, '').subscribe({
      next: (result) => {
        if (this.destroyed || id !== this.requestId) return;
        this.globallyEmpty.set(result.totalElements === 0);
        this.loading.set(false);
        this.resolveSelectedOwner([]);
      },
      error: () => {
        if (!this.destroyed && id === this.requestId) {
          this.error.set(this.text().owners.overview.errorLoading);
          this.loading.set(false);
        }
      },
    });
  }
  private resolveSelectedOwner(items: OwnerOverviewItem[]): void {
    const selectedId = this.selectedOwnerId();
    this.selectedRequest?.unsubscribe();
    if (!selectedId || items.some((owner) => owner.id === selectedId)) {
      this.selectedOwner.set(null);
      this.scrollSelected();
      return;
    }
    this.selectedRequest = this.api.getOwnerLookup(selectedId).subscribe({
      next: (owner) => {
        if (this.selectedOwnerId() !== selectedId) return;
        this.selectedOwner.set({
          id: owner.id,
          fullName: owner.fullName,
          deceased: owner.deceased,
          cats: owner.currentCats,
        });
        this.scrollSelected();
      },
      error: () => this.selectedOwner.set(null),
    });
  }
  private scrollSelected(): void {
    clearTimeout(this.scrollTimer);
    const id = this.selectedOwnerId();
    if (id) {
      this.scrollTimer = setTimeout(() => {
        this.scrollTimer = undefined;
        if (!this.destroyed)
          document.getElementById(`owner-${id}`)?.scrollIntoView({ block: 'center' });
      });
    }
  }
}
