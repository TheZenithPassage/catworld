import {
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogTitle,
} from '@angular/material/dialog';
import { catchError, map, merge, Observable, of } from 'rxjs';
import { I18nService } from '../../core/i18n/i18n.service';
import { PUBLIC_SITE_TRANSLATIONS } from '../../core/i18n/translations/public-site.translations';
import { CatApiService } from '../cats/services/cat-api.service';
import { PublicSiteApiService, PublicSiteManifest } from './public-site-api.service';
import { GuideTab, guideImages, SiteGuide } from './public-site-guide';

export interface PublicSiteGuidePreviewData {
  content: PublicSiteManifest & { guide: SiteGuide };
  uploads: ReadonlyMap<string, File>;
  tab: GuideTab;
}

@Component({
  selector: 'app-public-site-guide-preview',
  imports: [MatButton, MatDialogTitle, MatDialogContent, MatDialogActions, MatDialogClose],
  template: `
    <h2 mat-dialog-title>{{ text().preview }}</h2>
    <mat-dialog-content>
      @if (loading()) {
        <p role="status">{{ text().previewLoading }}</p>
      }
      @if (mediaFailed()) {
        <p role="status">{{ text().previewMediaFailed }}</p>
      }
      <iframe
        #preview
        src="/guide-preview/index.html"
        [title]="text().preview"
        (load)="frameLoaded()"
      ></iframe>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>{{ text().closePreview }}</button>
    </mat-dialog-actions>
  `,
  styles: `
    mat-dialog-content.mat-mdc-dialog-content {
      display: flex;
      flex-direction: column;
      padding: 0 clamp(0.35rem, 2vw, 1.5rem);
      max-height: min(72dvh, 55rem);
    }

    p {
      margin: 0 0 0.6rem;
      color: var(--color-text-muted);
    }

    iframe {
      display: block;
      width: 100%;
      height: min(72dvh, 55rem);
      min-height: 0;
      box-sizing: border-box;
      border: 1px solid var(--color-border);
      border-radius: 0.6rem;
      background: var(--color-surface);
    }
  `,
})
export class PublicSiteGuidePreview {
  private readonly data = inject<PublicSiteGuidePreviewData>(MAT_DIALOG_DATA);
  private readonly api = inject(PublicSiteApiService);
  private readonly images = inject(CatApiService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly i18n = inject(I18nService);
  private readonly frame = viewChild.required<ElementRef<HTMLIFrameElement>>('preview');
  private readonly media: Record<string, string | null> = {};
  private readonly pendingMedia = new Set<string>();
  private frameReady = false;
  protected readonly text = computed(() => PUBLIC_SITE_TRANSLATIONS[this.i18n.language()]);
  protected readonly loading = signal(true);
  protected readonly mediaFailed = signal(false);

  constructor() {
    const { content, uploads } = this.data;
    const requests = content.guide.home.some((section) => section.kind === 'gallery')
      ? content.photos.map(({ id }) => this.loadBlob(id, this.api.getPhoto(id)))
      : [];
    for (const { id, format } of guideImages(content.guide)) {
      const file = uploads.get(id);
      if (file && format !== 'gif') {
        // The stateless preview normalizes the draft to JPEG, including HEIC/HEIF.
        // It receives only the selected file and neither reads nor saves a cat record.
        requests.push(this.loadBlob(id, this.images.previewCatPhoto(file)));
      } else if (file) {
        this.media[id] = URL.createObjectURL(file);
      } else {
        requests.push(this.loadBlob(id, this.api.getIllustration(id)));
        if (format === 'gif') {
          requests.push(this.loadBlob(`${id}-still`, this.api.getIllustration(id, true), true));
        }
      }
    }
    this.destroyRef.onDestroy(() => {
      Object.values(this.media).forEach((url) => {
        if (url) URL.revokeObjectURL(url);
      });
    });
    merge(...requests)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ id, url }) => {
          this.pendingMedia.delete(id);
          this.media[id] = url;
          this.postPreview({ type: 'catworld-preview-media', id, url });
        },
        complete: () => this.loading.set(false),
      });
  }

  protected frameLoaded(): void {
    this.frameReady = true;
    const { content, tab } = this.data;
    this.postPreview({
      type: 'catworld-preview',
      content,
      tab,
      media: this.media,
      pending: [...this.pendingMedia],
    });
  }

  private postPreview(message: object): void {
    if (!this.frameReady) return;
    this.frame().nativeElement.contentWindow?.postMessage(message, location.origin);
  }

  private loadBlob(id: string, request: Observable<Blob>, optional = false) {
    this.pendingMedia.add(id);
    return request.pipe(
      map((blob) => ({ id, url: URL.createObjectURL(blob) })),
      catchError(() => {
        if (!optional) this.mediaFailed.set(true);
        return of({ id, url: null });
      }),
    );
  }
}
