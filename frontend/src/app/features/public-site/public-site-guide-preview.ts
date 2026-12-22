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
import { catchError, forkJoin, map, of } from 'rxjs';
import { I18nService } from '../../core/i18n/i18n.service';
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
      } @else if (mediaFailed()) {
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
  private readonly media: Record<string, string> = {};
  private frameReady = false;
  protected readonly text = computed(() => this.i18n.text().publicSite);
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
      Object.values(this.media).forEach((url) => URL.revokeObjectURL(url));
    });
    (requests.length ? forkJoin(requests) : of([]))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.loading.set(false);
        this.sendPreview();
      });
  }

  protected frameLoaded(): void {
    this.frameReady = true;
    this.sendPreview();
  }

  private sendPreview(): void {
    if (!this.frameReady || this.loading()) return;
    const { content, tab } = this.data;
    this.frame().nativeElement.contentWindow?.postMessage(
      { type: 'catworld-preview', content, tab, media: this.media },
      location.origin,
    );
  }

  private loadBlob(
    id: string,
    request: ReturnType<PublicSiteApiService['getPhoto']>,
    optional = false,
  ) {
    return request.pipe(
      map((blob) => (this.media[id] = URL.createObjectURL(blob))),
      catchError(() => {
        if (!optional) this.mediaFailed.set(true);
        return of(null);
      }),
    );
  }
}
