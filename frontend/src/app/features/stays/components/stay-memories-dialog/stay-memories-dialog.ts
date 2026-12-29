import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogActions,
  MatDialogContent,
  MatDialogRef,
  MatDialogState,
  MatDialogTitle,
} from '@angular/material/dialog';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { filter, finalize, map, merge, Observable } from 'rxjs';
import { AuthSessionService } from '../../../../core/auth/auth-session.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { STAY_MEMORIES_TRANSLATIONS } from '../../../../core/i18n/translations/stay-memories.translations';
import {
  DiscardChangesDialog,
  openDiscardChangesDialog,
} from '../../../../shared/discard-changes-dialog/discard-changes-dialog';
import { stayForegroundReturns } from '../../services/stay-status-reads';
import {
  StayMemories,
  StayMemory,
  StayMemoryApiService,
} from '../../services/stay-memory-api.service';
import {
  MEMORY_PHOTO_ACCEPT,
  MEMORY_VIDEO_ACCEPT,
  memoryVideo,
  photoMemoryCover,
  videoFrameCover,
} from './stay-memory-media';

export interface StayMemoriesDialogData {
  stayId: string;
  accountId: string;
  staySummary: string;
}

type VideoError = 'videoRejected' | 'videoRequired';
type CoverError = 'coverRequired' | 'coverFailed' | 'frameFailed';
type VisibilityChange = { kind: 'visibility'; id: string; onWebsite: boolean };
type WriteAction = 'publish' | VisibilityChange | { kind: 'permalink'; id: string };

const TITLE_LIMIT = 80;
const CAPTION_LIMIT = 2200;
const POLL_DELAY = 15_000;

@Component({
  selector: 'app-stay-memories-dialog',
  imports: [
    FormsModule,
    MatButton,
    MatCheckbox,
    MatDialogActions,
    MatDialogContent,
    MatDialogTitle,
    MatFormField,
    MatInput,
    MatLabel,
  ],
  templateUrl: './stay-memories-dialog.html',
  styleUrl: './stay-memories-dialog.scss',
  host: { '(window:beforeunload)': 'beforeUnload($event)' },
})
export class StayMemoriesDialog {
  readonly data = inject<StayMemoriesDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<StayMemoriesDialog>);
  private readonly document = inject(DOCUMENT);
  private readonly auth = inject(AuthSessionService);
  private readonly api = inject(StayMemoryApiService);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly i18n = inject(I18nService);
  private readonly attemptKey = `catworld.memory-attempt:${this.data.accountId}:${this.data.stayId}`;
  private readonly video = signal<File | null>(null);
  private readonly cover = signal<Blob | null>(null);
  private readonly reviewedUnconfirmed = signal<string | null>(null);
  private coverSelection = 0;
  private rejectedDraft = false;
  private discardConfirmation?: MatDialogRef<DiscardChangesDialog, boolean>;

  protected readonly text = computed(() => STAY_MEMORIES_TRANSLATIONS[this.i18n.language()]);
  protected readonly response = signal<StayMemories | null>(null);
  protected readonly reading = signal(false);
  protected readonly readFailed = signal(false);
  protected readonly writing = signal<WriteAction | null>(null);
  protected readonly linkLookupFailed = signal<string | null>(null);
  protected readonly pendingId = signal<string | null>(this.storedAttempt());
  protected readonly checkedPending = signal(false);
  protected readonly visibilityCheck = signal<VisibilityChange | null>(null);
  protected readonly visibilityUnchanged = signal(false);
  protected readonly composing = signal(true);
  protected readonly videoUrl = signal<string | null>(null);
  protected readonly coverUrl = signal<string | null>(null);
  protected readonly videoError = signal<VideoError | null>(null);
  protected readonly coverError = signal<CoverError | null>(null);
  protected readonly previewFailed = signal(false);
  protected readonly frameReady = signal(false);
  protected readonly makingCover = signal(false);
  protected readonly caption = signal('');
  protected readonly title = signal('');
  protected readonly permissionConfirmed = signal(false);
  protected readonly onWebsite = signal(false);
  protected readonly validationShown = signal(false);
  protected readonly titleLimit = TITLE_LIMIT;
  protected readonly captionLimit = CAPTION_LIMIT;
  protected readonly videoAccept = MEMORY_VIDEO_ACCEPT;
  protected readonly photoAccept = MEMORY_PHOTO_ACCEPT;

  protected readonly items = computed(() => this.response()?.items ?? []);
  protected readonly processing = computed(() =>
    this.items().some((item) => item.status === 'PROCESSING'),
  );
  protected readonly unconfirmedKey = computed(() =>
    this.items()
      .filter((item) => item.status === 'UNCONFIRMED')
      .map((item) => item.id)
      .sort()
      .join(','),
  );
  protected readonly missingPublishedLink = computed(() =>
    this.items().some((item) => item.status === 'PUBLISHED' && !this.instagramLink(item)),
  );
  private readonly polling = computed(
    () =>
      this.processing() ||
      this.items().some(
        (item) => item.status === 'PUBLISHED' && item.retrievingLink && !this.instagramLink(item),
      ),
  );
  protected readonly writingVisibility = computed(() => {
    const action = this.writing();
    return action !== null && action !== 'publish' && action.kind === 'visibility';
  });
  protected readonly linkLookupId = computed(() => {
    const action = this.writing();
    return action !== null && action !== 'publish' && action.kind === 'permalink'
      ? action.id
      : null;
  });
  private readonly publishingAvailable = computed(
    () => this.response()?.configured === true && !this.processing(),
  );
  protected readonly canCompose = computed(
    () =>
      this.publishingAvailable() &&
      (!this.unconfirmedKey() || this.reviewedUnconfirmed() === this.unconfirmedKey()),
  );
  protected readonly showComposer = computed(() => this.canCompose() && this.composing());
  protected readonly canWrite = computed(
    () => !!this.response() && !this.writing() && !this.readFailed() && !this.visibilityCheck(),
  );
  protected readonly newMemoryAvailable = computed(
    () =>
      this.publishingAvailable() &&
      !this.readFailed() &&
      (!this.pendingId() || this.checkedPending()) &&
      !this.visibilityCheck(),
  );
  protected readonly changed = computed(
    () =>
      !!(
        this.video() ||
        this.cover() ||
        this.title() ||
        this.caption() ||
        this.permissionConfirmed() ||
        this.onWebsite()
      ),
  );

  constructor() {
    merge(
      this.ref.backdropClick(),
      this.ref.keydownEvents().pipe(filter((event) => event.key === 'Escape')),
    )
      .pipe(takeUntilDestroyed())
      .subscribe((event) => {
        event.preventDefault();
        this.dismiss();
      });
    this.ref
      .beforeClosed()
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        this.discardConfirmation?.close(false);
        this.clearDraft();
      });
    this.destroyRef.onDestroy(() => this.clearDraft());

    effect(() => {
      if (this.auth.idle.locked()) this.element.querySelector('video')?.pause();
    });
    effect(() => {
      const reviewed = this.reviewedUnconfirmed();
      if (reviewed && reviewed !== this.unconfirmedKey()) this.reviewedUnconfirmed.set(null);
    });
    effect((onCleanup) => {
      if (!this.polling()) return;
      const handle = setInterval(() => this.read(true), POLL_DELAY);
      onCleanup(() => clearInterval(handle));
    });
    stayForegroundReturns(this.document)
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        if (
          this.processing() ||
          this.missingPublishedLink() ||
          this.unconfirmedKey() ||
          this.pendingId() ||
          this.visibilityCheck() ||
          this.readFailed()
        )
          this.read(true);
      });
    this.auth.sessionResumed.pipe(takeUntilDestroyed()).subscribe(() => this.read(true));
    this.read();
  }

  dismiss(): void {
    const decision = this.canDismiss();
    if (decision === true) this.ref.close();
    else if (decision !== false) {
      decision.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((discard) => {
        if (discard) this.ref.close();
      });
    }
  }

  canDismiss(): boolean | Observable<boolean> {
    if (this.ref.getState() !== MatDialogState.OPEN || this.discardConfirmation || this.writing())
      return false;
    if (!this.changed()) return true;
    this.element.querySelector('video')?.pause();
    const confirmation = openDiscardChangesDialog(this.dialog);
    this.discardConfirmation = confirmation;
    confirmation
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => (this.discardConfirmation = undefined));
    return confirmation
      .afterClosed()
      .pipe(map((discard) => discard === true && this.ref.getState() === MatDialogState.OPEN));
  }

  protected beforeUnload(event: BeforeUnloadEvent): void {
    if (this.changed() || this.writing()) event.preventDefault();
  }

  protected read(background = false): void {
    if (
      this.reading() ||
      this.writing() ||
      this.ref.getState() !== MatDialogState.OPEN ||
      this.auth.idle.locked() ||
      (background && this.document.visibilityState === 'hidden')
    )
      return;
    this.reading.set(true);
    this.api
      .list(this.data.stayId, background)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.reading.set(false)),
      )
      .subscribe({
        next: (response) => {
          if (!this.response() && response.items.length && !this.pendingId())
            this.composing.set(false);
          this.response.set(response);
          this.readFailed.set(false);
          const pending = this.pendingId();
          if (pending) {
            const attempt = response.items.find((item) => item.id === pending);
            if (attempt) this.acceptAttempt(attempt);
            else this.checkedPending.set(true);
          }
          const visibility = this.visibilityCheck();
          if (visibility) {
            const item = response.items.find((item) => item.id === visibility.id);
            this.visibilityUnchanged.set(item?.onWebsite !== visibility.onWebsite);
            this.visibilityCheck.set(null);
          }
        },
        error: () => this.readFailed.set(true),
      });
  }

  protected chooseVideo(input: HTMLInputElement): void {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    this.invalidateCoverSelection();
    this.frameReady.set(false);
    this.previewFailed.set(false);
    const video = memoryVideo(file);
    this.setVideo(video);
    this.videoError.set(video ? null : 'videoRejected');
  }

  protected async choosePhoto(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    input.value = '';
    if (file) await this.prepareCover(() => photoMemoryCover(file), 'coverFailed');
  }

  protected async useFrame(video: HTMLVideoElement): Promise<void> {
    if (video.src !== this.videoUrl()) return;
    await this.prepareCover(() => videoFrameCover(video), 'frameFailed');
  }

  protected markFrameReady(video: HTMLVideoElement): void {
    this.frameReady.set(!video.seeking && video.readyState >= 2 && !!video.videoWidth);
    this.previewFailed.set(false);
  }

  protected markPreviewFailed(): void {
    this.frameReady.set(false);
    this.previewFailed.set(true);
  }

  protected startNewMemory(reviewedInstagram: string | null = null): void {
    if (!this.newMemoryAvailable() || !this.canWrite() || this.reading()) return;
    const unconfirmed = this.unconfirmedKey();
    if (unconfirmed) {
      if (reviewedInstagram !== unconfirmed) return;
      if (!this.rejectedDraft && !(this.pendingId() && this.checkedPending())) this.clearDraft();
      this.reviewedUnconfirmed.set(unconfirmed);
    }
    this.rejectedDraft = false;
    this.composing.set(true);
    this.focusAfterRender('#memory-media');
  }

  protected publish(): void {
    if (
      !this.showComposer() ||
      !this.canWrite() ||
      this.reading() ||
      this.makingCover() ||
      (this.pendingId() && !this.checkedPending())
    )
      return;

    this.validationShown.set(true);
    const title = this.title().trim();
    const caption = this.caption().trim();
    const video = this.video();
    const cover = this.cover();
    if (!video && !this.videoError()) this.videoError.set('videoRequired');
    if (!cover && !this.coverError()) this.coverError.set('coverRequired');
    if (
      !video ||
      !cover ||
      !title ||
      title.length > TITLE_LIMIT ||
      !caption ||
      caption.length > CAPTION_LIMIT ||
      !this.permissionConfirmed()
    ) {
      this.focusAfterRender('[aria-invalid="true"], [data-invalid] input');
      return;
    }

    const id = this.pendingId() ?? crypto.randomUUID();
    this.rejectedDraft = false;
    this.rememberAttempt(id);
    this.checkedPending.set(false);
    this.writing.set('publish');
    this.focusAfterRender('#memory-result');
    this.api
      .publish({
        id,
        stayId: this.data.stayId,
        title,
        caption,
        onWebsite: this.onWebsite(),
        reviewedUnconfirmed: this.reviewedUnconfirmed() ?? '',
        video,
        cover,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (item) => {
          this.writing.set(null);
          this.updateItem(item);
          this.acceptAttempt(item);
        },
        error: (error) => {
          if (error instanceof HttpErrorResponse && error.status === 409) {
            this.rejectedDraft = true;
            this.rememberAttempt(null);
            this.readFailed.set(true);
          }
          this.checkUncertainWrite();
        },
        complete: () => {
          if (this.writing() === 'publish') this.checkUncertainWrite();
        },
      });
  }

  protected instagramLink(item: StayMemory): string | null {
    const url = item.permalink;
    return item.status === 'PUBLISHED' &&
      url &&
      /^https:\/\/www\.instagram\.com\/(?:reel|p)\/[A-Za-z0-9_-]+\/$/.exec(url)?.[0] === url
      ? url
      : null;
  }

  protected retrievePermalink(item: StayMemory, event: MouseEvent): void {
    if (
      !this.canWrite() ||
      this.reading() ||
      item.status !== 'PUBLISHED' ||
      item.retrievingLink ||
      this.instagramLink(item)
    )
      return;

    const trigger = event.currentTarget as HTMLButtonElement;
    const action = { kind: 'permalink', id: item.id } as const;
    this.linkLookupFailed.set(null);
    this.writing.set(action);
    const unavailable = () => {
      this.linkLookupFailed.set(item.id);
      this.writing.set(null);
    };
    this.api
      .retrievePermalink(item.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.updateItem(updated);
          if (!this.instagramLink(updated) && !updated.retrievingLink) {
            unavailable();
            return;
          }
          this.writing.set(null);

          // Once this action leaves the card, keep keyboard focus with its result.
          const heading = trigger.closest('li')?.querySelector('h4');
          if (heading && this.document.activeElement === trigger) {
            this.focusAfterRender(heading);
          }
        },
        error: unavailable,
        complete: () => {
          if (this.writing() === action) unavailable();
        },
      });
  }

  protected setVisibility(item: StayMemory): void {
    if (!this.canWrite() || this.reading() || !this.instagramLink(item)) return;
    const change: VisibilityChange = {
      kind: 'visibility',
      id: item.id,
      onWebsite: !item.onWebsite,
    };
    this.visibilityUnchanged.set(false);
    this.writing.set(change);
    this.api
      .setVisibility(change.id, change.onWebsite)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.updateItem(updated);
          this.writing.set(null);
        },
        error: () => {
          this.visibilityCheck.set(change);
          this.checkUncertainWrite();
        },
        complete: () => {
          if (this.writing() !== change) return;
          this.visibilityCheck.set(change);
          this.checkUncertainWrite();
        },
      });
  }

  private updateItem(item: StayMemory): void {
    this.response.update((response) => {
      if (!response) return response;
      const items = response.items.some((entry) => entry.id === item.id)
        ? response.items.map((entry) => (entry.id === item.id ? item : entry))
        : [item, ...response.items];
      return { ...response, items };
    });
  }

  private acceptAttempt(item: StayMemory): void {
    this.rememberAttempt(null);
    this.checkedPending.set(false);
    if (item.status !== 'FAILED') {
      this.composing.set(false);
      this.clearDraft();
    }
    this.focusAfterRender('#memory-history');
  }

  private checkUncertainWrite(): void {
    this.writing.set(null);
    this.read(true);
  }

  private storedAttempt(): string | null {
    try {
      return this.document.defaultView?.sessionStorage.getItem(this.attemptKey) ?? null;
    } catch {
      return null;
    }
  }

  private rememberAttempt(id: string | null): void {
    this.pendingId.set(id);
    try {
      const storage = this.document.defaultView?.sessionStorage;
      if (id) storage?.setItem(this.attemptKey, id);
      else storage?.removeItem(this.attemptKey);
    } catch {
      // The current dialog can still verify the attempt when tab storage is unavailable.
    }
  }

  private async prepareCover(create: () => Promise<Blob | null>, error: CoverError): Promise<void> {
    const selection = this.invalidateCoverSelection();
    this.makingCover.set(true);
    let cover: Blob | null = null;
    try {
      cover = await create();
    } catch {
      // The operator can select another frame or photo when decoding fails.
    }
    if (selection !== this.coverSelection) return;
    this.makingCover.set(false);
    if (cover) this.setCover(cover);
    else this.coverError.set(error);
  }

  private invalidateCoverSelection(): number {
    this.permissionConfirmed.set(false);
    this.makingCover.set(false);
    this.setCover(null);
    this.coverError.set(null);
    return ++this.coverSelection;
  }

  private clearDraft(): void {
    this.rejectedDraft = false;
    this.invalidateCoverSelection();
    this.setVideo(null);
    this.title.set('');
    this.caption.set('');
    this.onWebsite.set(false);
    this.validationShown.set(false);
    this.videoError.set(null);
    this.frameReady.set(false);
    this.previewFailed.set(false);
  }

  private setVideo(video: File | null): void {
    const url = this.videoUrl();
    if (url) {
      this.element.querySelector('video')?.pause();
      URL.revokeObjectURL(url);
    }
    this.video.set(video);
    this.videoUrl.set(video ? URL.createObjectURL(video) : null);
  }

  private setCover(cover: Blob | null): void {
    const url = this.coverUrl();
    if (url) URL.revokeObjectURL(url);
    this.cover.set(cover);
    this.coverUrl.set(cover ? URL.createObjectURL(cover) : null);
  }

  private focusAfterRender(target: string | HTMLElement): void {
    afterNextRender(
      () =>
        (typeof target === 'string'
          ? this.element.querySelector<HTMLElement>(target)
          : target
        )?.focus(),
      { injector: this.injector },
    );
  }
}
