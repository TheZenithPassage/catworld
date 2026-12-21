import { NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { finalize, map, Observable } from 'rxjs';
import { AuthSessionService } from '../../core/auth/auth-session.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { openDiscardChangesDialog } from '../../shared/discard-changes-dialog/discard-changes-dialog';
import { PermanentDeletionConfirmationDialog } from '../../shared/permanent-deletion/permanent-deletion-confirmation-dialog';
import { UiStateComponent } from '../../shared/ui-state/ui-state';
import { catPhotoErrorKey } from '../cats/utils/cat-photo-error';
import { CAT_PHOTO_ACCEPT, catPhotoFileError } from '../cats/utils/cat-photo-file';
import {
  PublicSiteApiService,
  PublicSiteManifest,
  PublicSitePhoto,
  PublicSiteText,
} from './public-site-api.service';
import { PublicSitePhotoThumbnail } from './public-site-photo-thumbnail';

const TEXT_FIELDS = [
  { key: 'descriptor', max: 120, rows: 1 },
  { key: 'introduction', max: 600, rows: 4 },
  { key: 'placeTitle', max: 120, rows: 1 },
  { key: 'placeDescription', max: 3000, rows: 4 },
] as const satisfies readonly { key: keyof PublicSiteText; max: number; rows: number }[];
const ALT_MAX_LENGTH = 240;

interface PhotoDraft {
  id?: string;
  file: File;
  alt: string;
}

type WriteAction = 'text' | 'photo' | 'remove';
type ErrorKey = keyof ReturnType<I18nService['text']>['publicSite']['errors'];

@Component({
  selector: 'app-public-site-editor',
  imports: [
    FormsModule,
    MatButton,
    MatFormField,
    MatHint,
    MatInput,
    MatLabel,
    NgTemplateOutlet,
    PublicSitePhotoThumbnail,
    UiStateComponent,
  ],
  templateUrl: './public-site-editor.html',
  styleUrl: './public-site-editor.scss',
  host: { '(window:beforeunload)': 'beforeUnload($event)' },
})
export class PublicSiteEditor {
  private readonly api = inject(PublicSiteApiService);
  private readonly auth = inject(AuthSessionService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialog = inject(MatDialog);
  private readonly i18n = inject(I18nService);
  private readonly savedText = signal<PublicSiteText | null>(null);

  protected readonly text = computed(() => this.i18n.text().publicSite);
  protected readonly title = computed(() => this.i18n.text().app.nav.publicSite);
  protected readonly fields = TEXT_FIELDS;
  protected readonly altMax = ALT_MAX_LENGTH;
  protected readonly photoAccept = CAT_PHOTO_ACCEPT;
  protected readonly draft = signal<PublicSiteText | null>(null);
  protected readonly photos = signal<PublicSitePhoto[]>([]);
  protected readonly photoDraft = signal<PhotoDraft | null>(null);
  protected readonly loadError = signal<ErrorKey | null>(null);
  protected readonly textError = signal<ErrorKey | null>(null);
  protected readonly textSaved = signal(false);
  protected readonly photoError = signal<{ key: ErrorKey; id?: string } | null>(null);
  protected readonly photoSaved = signal<'photoSaved' | 'photoRemoved' | null>(null);
  protected readonly writing = signal<WriteAction | null>(null);
  protected readonly confirmingRemoval = signal(false);
  protected readonly textChanged = computed(() => {
    const saved = this.savedText();
    const draft = this.draft();
    return !!saved && !!draft && this.fields.some(({ key }) => saved[key] !== draft[key]);
  });
  protected readonly canSaveText = computed(() => {
    const draft = this.draft();
    return (
      !this.writing() &&
      !this.confirmingRemoval() &&
      !!draft &&
      this.textChanged() &&
      this.fields.every(({ key, max }) => draft[key].trim().length > 0 && draft[key].length <= max)
    );
  });

  constructor() {
    this.load();
  }

  canLeave(): boolean | Observable<boolean> {
    if (!this.auth.hasRole('ADMIN')) return true;
    if (this.writing() || this.confirmingRemoval()) return false;
    if (!this.textChanged() && !this.photoDraft()) return true;
    return openDiscardChangesDialog(this.dialog)
      .afterClosed()
      .pipe(map((discard) => discard === true));
  }

  protected beforeUnload(event: BeforeUnloadEvent): void {
    if (this.writing() || this.textChanged() || this.photoDraft()) event.preventDefault();
  }

  protected load(): void {
    this.loadError.set(null);
    this.api
      .getManifest()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (manifest) => {
          this.setText(manifest);
          this.photos.set(manifest.photos);
        },
        error: (error: unknown) =>
          this.loadError.set(this.statusOf(error) === 403 ? 'forbidden' : 'load'),
      });
  }

  protected editText(key: keyof PublicSiteText, value: string): void {
    if (this.writing()) return;
    this.draft.update((draft) => (draft ? { ...draft, [key]: value } : draft));
    this.textSaved.set(false);
  }

  protected saveText(): void {
    const draft = this.draft();
    if (!draft || !this.canSaveText()) return;
    this.textError.set(null);
    this.runWrite('text', this.api.saveText(draft), (manifest) => {
      this.setText(manifest);
      this.textSaved.set(true);
    });
  }

  protected pickPhoto(event: Event, photo?: PublicSitePhoto): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || this.writing() || this.confirmingRemoval()) return;

    const previous = this.photoDraft();
    if (previous && previous.id !== photo?.id) return;

    this.photoSaved.set(null);
    const error = catPhotoFileError(file);
    if (error || file.size === 0) {
      const key =
        error === 'localFileTooLarge' ? 'photoSize' : error ? 'photoFormat' : 'invalidPhoto';
      this.photoError.set({ key, id: photo?.id });
      return;
    }

    this.photoError.set(null);
    this.photoDraft.set({ id: photo?.id, file, alt: previous?.alt ?? photo?.alt ?? '' });
  }

  protected editAlt(alt: string): void {
    if (this.writing()) return;
    this.photoDraft.update((draft) => (draft ? { ...draft, alt } : draft));
  }

  protected cancelPhoto(): void {
    this.photoDraft.set(null);
    this.photoError.set(null);
  }

  protected savePhoto(): void {
    const draft = this.photoDraft();
    if (!draft || draft.alt.length > this.altMax || this.writing() || this.confirmingRemoval()) {
      return;
    }
    this.photoError.set(null);
    this.runWrite(
      'photo',
      this.api.savePhoto(draft.file, draft.alt, draft.id),
      () => {
        this.photoDraft.set(null);
        this.photoSaved.set('photoSaved');
      },
      draft.id,
    );
  }

  protected confirmRemove(photo: PublicSitePhoto, position: number): void {
    if (this.writing() || this.confirmingRemoval() || this.photoDraft()) return;
    const text = this.text();
    let extraDescription = text.removeConfirmation;
    if (position === 1) {
      extraDescription =
        this.photos().length > 1 ? text.removeCoverConfirmation : text.removeOnlyPhotoConfirmation;
    }
    this.confirmingRemoval.set(true);
    this.dialog
      .open<PermanentDeletionConfirmationDialog, unknown, boolean>(
        PermanentDeletionConfirmationDialog,
        {
          width: '30rem',
          data: {
            subject: photo.alt || text.photoLabel(position),
            extraDescription,
          },
        },
      )
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((confirmed) => {
        this.confirmingRemoval.set(false);
        if (confirmed !== true) return;
        this.photoError.set(null);
        this.photoSaved.set(null);
        this.runWrite(
          'remove',
          this.api.deletePhoto(photo.id),
          () => this.photoSaved.set('photoRemoved'),
          photo.id,
        );
      });
  }

  private setText(manifest: PublicSiteManifest): void {
    const { descriptor, introduction, placeTitle, placeDescription } = manifest;
    const text = { descriptor, introduction, placeTitle, placeDescription };
    this.savedText.set(text);
    this.draft.set(text);
  }

  private runWrite(
    action: WriteAction,
    request: Observable<PublicSiteManifest>,
    apply: (manifest: PublicSiteManifest) => void,
    photoId?: string,
  ): void {
    this.writing.set(action);
    request
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.writing.set(null)),
      )
      .subscribe({
        next: (manifest) => {
          this.photos.set(manifest.photos);
          if (action !== 'text' && !this.textChanged()) this.setText(manifest);
          apply(manifest);
        },
        error: (error: unknown) => {
          const key = this.writeError(action, error);
          if (action === 'text') this.textError.set(key);
          else this.photoError.set({ key, id: photoId });
        },
      });
  }

  private statusOf(error: unknown): number {
    return error instanceof HttpErrorResponse ? error.status : 0;
  }

  private writeError(action: WriteAction, error: unknown): ErrorKey {
    const status = this.statusOf(error);
    if (status === 403) return 'forbidden';
    if (action === 'text' && status === 400) return 'invalidText';
    if (action !== 'text' && status === 404) return 'missingPhoto';
    if (action === 'photo') {
      const photoError = catPhotoErrorKey(error);
      if (photoError === 'fileTooLarge' || photoError === 'requestTooLarge') return 'photoSize';
      if (photoError === 'unsupportedFormat' || status === 415) return 'photoFormat';
      if (photoError === 'dimensionsTooLarge') return 'photoDimensions';
      if (status === 400 || status === 422) return 'invalidPhoto';
    }
    return action;
  }
}
