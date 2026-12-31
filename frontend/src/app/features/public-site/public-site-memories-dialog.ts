import {
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import {
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogRef,
  MatDialogTitle,
} from '@angular/material/dialog';
import { catchError, EMPTY, finalize } from 'rxjs';
import { AuthSessionService } from '../../core/auth/auth-session.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { STAY_MEMORIES_TRANSLATIONS } from '../../core/i18n/translations/stay-memories.translations';
import { UiStateComponent } from '../../shared/ui-state/ui-state';
import {
  PublishedStayMemory,
  StayMemoryApiService,
} from '../stays/services/stay-memory-api.service';

type VisibilityChange = Pick<PublishedStayMemory, 'id' | 'title' | 'onWebsite'>;
type VisibilityFeedback = VisibilityChange & {
  state: 'saving' | 'checking' | 'confirmed' | 'unchanged';
};
type LinkCheck = { id: string; state: 'checking' | 'pending' | 'unavailable' };

@Component({
  selector: 'app-public-site-memories-dialog',
  imports: [
    MatButton,
    MatDialogActions,
    MatDialogClose,
    MatDialogContent,
    MatDialogTitle,
    UiStateComponent,
  ],
  templateUrl: './public-site-memories-dialog.html',
  styleUrl: './public-site-memories-dialog.scss',
})
export class PublicSiteMemoriesDialog {
  private readonly ref = inject(MatDialogRef<PublicSiteMemoriesDialog>);
  private readonly destroyRef = inject(DestroyRef);
  private readonly auth = inject(AuthSessionService);
  private readonly api = inject(StayMemoryApiService);
  private readonly i18n = inject(I18nService);
  private readonly checkButton = viewChild('checkButton', { read: ElementRef<HTMLButtonElement> });
  private readonly backButton = viewChild.required('backButton', {
    read: ElementRef<HTMLButtonElement>,
  });
  private readonly accountId = this.auth.getAccountId();
  private readonly hasAccess = computed(
    () => this.auth.hasRole('ADMIN') && this.auth.getAccountId() === this.accountId,
  );

  protected readonly text = computed(() => STAY_MEMORIES_TRANSLATIONS[this.i18n.language()]);
  protected readonly items = signal<PublishedStayMemory[] | null>(null);
  protected readonly loading = signal(false);
  protected readonly loadFailed = signal(false);
  protected readonly saving = signal(false);
  protected readonly visibilityFeedback = signal<VisibilityFeedback | null>(null);
  protected readonly checkingVisibility = computed(
    () => this.visibilityFeedback()?.state === 'checking',
  );
  protected readonly linkCheck = signal<LinkCheck | null>(null);
  protected readonly canAct = computed(
    () => !this.loading() && !this.saving() && !this.loadFailed() && !this.checkingVisibility(),
  );

  constructor() {
    effect(() => {
      if (!this.hasAccess()) this.ref.close();
    });
    this.auth.sessionResumed.pipe(takeUntilDestroyed()).subscribe(() => this.load(true));
    this.load();
  }

  protected load(background = false): void {
    if (!this.hasAccess() || this.auth.idle.locked() || this.loading() || this.saving()) return;

    this.loading.set(true);
    this.loadFailed.set(false);
    this.api
      .listPublished(background)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: ({ items }) => {
          this.items.set(items);
          const change = this.visibilityFeedback();
          if (change?.state === 'checking') {
            const checkButton = this.checkButton()?.nativeElement;
            if (checkButton && checkButton.ownerDocument.activeElement === checkButton) {
              this.backButton().nativeElement.focus({ preventScroll: true });
            }
            const item = items.find(({ id }) => id === change.id);
            if (item) {
              this.reportVisibility(change, item.onWebsite);
              return;
            }
          }
          this.visibilityFeedback.set(null);
        },
        error: () => this.loadFailed.set(true),
      });
  }

  protected act(item: PublishedStayMemory): void {
    if (!this.hasAccess() || this.auth.idle.locked() || !this.canAct()) return;

    if (item.permalink) this.setVisibility(item);
    else this.retrievePermalink(item.id);
  }

  private reportVisibility(change: VisibilityChange, onWebsite: boolean): void {
    this.visibilityFeedback.set({
      ...change,
      state: onWebsite === change.onWebsite ? 'confirmed' : 'unchanged',
    });
  }

  private setVisibility(item: PublishedStayMemory): void {
    const change = { id: item.id, title: item.title, onWebsite: !item.onWebsite };
    let confirmed = false;
    this.saving.set(true);
    this.ref.disableClose = true;
    this.visibilityFeedback.set({ ...change, state: 'saving' });
    this.api
      .setVisibility(change.id, change.onWebsite)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        catchError(() => EMPTY),
        finalize(() => {
          this.saving.set(false);
          this.ref.disableClose = false;
          if (!confirmed && !this.destroyRef.destroyed) {
            this.visibilityFeedback.set({ ...change, state: 'checking' });
            this.load(true);
          }
        }),
      )
      .subscribe((updated) => {
        confirmed = true;
        this.items.update(
          (items) =>
            items?.map((row) =>
              row.id === change.id ? { ...row, onWebsite: updated.onWebsite } : row,
            ) ?? null,
        );
        this.reportVisibility(change, updated.onWebsite);
      });
  }

  private retrievePermalink(id: string): void {
    this.saving.set(true);
    this.ref.disableClose = true;
    this.visibilityFeedback.set(null);
    this.linkCheck.set({ id, state: 'checking' });
    this.api
      .retrievePermalink(id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.saving.set(false);
          this.ref.disableClose = false;
        }),
      )
      .subscribe({
        next: (updated) => {
          if (updated.id !== id || updated.status !== 'PUBLISHED' || !updated.permalink) {
            this.linkCheck.set({ id, state: updated.retrievingLink ? 'pending' : 'unavailable' });
            return;
          }
          const { permalink, onWebsite } = updated;
          this.items.update(
            (items) =>
              items?.map((row) => (row.id === id ? { ...row, permalink, onWebsite } : row)) ?? null,
          );
          this.linkCheck.set(null);
        },
        error: () => this.linkCheck.set({ id, state: 'unavailable' }),
      });
  }
}
