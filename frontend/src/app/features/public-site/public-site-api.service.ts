import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { API_BASE_URL } from '../../core/config/api.config';
import { guideImages, SiteGuide } from './public-site-guide';

export interface PublicSiteText {
  descriptor: string;
  introduction: string;
  placeTitle: string;
  placeDescription: string;
}

export interface PublicSitePhoto {
  id: string;
  alt: string;
}

export interface PublicSiteManifest extends PublicSiteText {
  photos: PublicSitePhoto[];
  guide?: SiteGuide | null;
}

export interface PublicSiteGuideDraft extends PublicSiteText {
  guide: SiteGuide;
}

@Injectable({ providedIn: 'root' })
export class PublicSiteApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${API_BASE_URL}/admin/public-site`;

  getManifest() {
    return this.http.get<PublicSiteManifest>(this.baseUrl);
  }

  getDefaultGuide() {
    return this.http.get<SiteGuide>('/guide-preview/defaults.json');
  }

  saveGuide(content: PublicSiteGuideDraft, uploads: ReadonlyMap<string, File>) {
    const body = new FormData();
    body.set('content', JSON.stringify(content));
    for (const { id } of guideImages(content.guide)) {
      const file = uploads.get(id);
      if (file) body.set(id, file);
    }
    return this.http.put<PublicSiteManifest>(`${this.baseUrl}/guide`, body);
  }

  getIllustration(id: string, still = false) {
    return this.http.get(
      `${this.baseUrl}/illustrations/${encodeURIComponent(id)}${still ? '?still=true' : ''}`,
      { responseType: 'blob' },
    );
  }

  savePhoto(file: File, alt: string, id?: string) {
    const body = new FormData();
    body.set('file', file);
    if (alt.trim()) body.set('alt', alt.trim());

    return id
      ? this.http.put<PublicSiteManifest>(this.photoUrl(id), body)
      : this.http.post<PublicSiteManifest>(`${this.baseUrl}/photos`, body);
  }

  deletePhoto(id: string) {
    return this.http.delete<PublicSiteManifest>(this.photoUrl(id));
  }

  getPhoto(id: string) {
    return this.http.get(this.photoUrl(id), { responseType: 'blob' });
  }

  private photoUrl(id: string): string {
    return `${this.baseUrl}/photos/${encodeURIComponent(id)}`;
  }
}
