import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { PUBLIC_SITE_TRANSLATIONS } from '../../core/i18n/translations/public-site.translations';
import { PublicSiteApiService } from './public-site-api.service';

@Component({
  selector: 'app-public-site-photo-thumbnail',
  template: `
    @if (failed()) {
      <span>{{ unavailable() }}</span>
    } @else if (url(); as src) {
      <img [src]="src" [alt]="alt()" (error)="failed.set(true)" />
    }
  `,
  styles: `
    :host {
      display: grid;
      place-items: center;
      aspect-ratio: 4 / 3;
      overflow: hidden;
      border-radius: 0.5rem;
      background: var(--color-surface-blue);
      color: var(--color-text);
    }

    img {
      width: 100%;
      height: 100%;
      min-height: 0;
      object-fit: cover;
    }
  `,
})
export class PublicSitePhotoThumbnail {
  private readonly api = inject(PublicSiteApiService);
  private readonly i18n = inject(I18nService);
  readonly id = input.required<string>();
  readonly alt = input.required<string>();
  protected readonly url = signal<string | null>(null);
  protected readonly failed = signal(false);
  protected readonly unavailable = computed(
    () => PUBLIC_SITE_TRANSLATIONS[this.i18n.language()].previewUnavailable,
  );

  constructor() {
    effect((cleanup) => {
      this.failed.set(false);
      this.url.set(null);
      let url: string | undefined;
      const request = this.api.getPhoto(this.id()).subscribe({
        next: (blob) => {
          url = URL.createObjectURL(blob);
          this.url.set(url);
        },
        error: () => this.failed.set(true),
      });

      cleanup(() => {
        request.unsubscribe();
        if (url) URL.revokeObjectURL(url);
      });
    });
  }
}
