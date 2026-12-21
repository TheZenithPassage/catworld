import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { API_BASE_URL } from '../../core/config/api.config';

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
}

@Injectable({ providedIn: 'root' })
export class PublicSiteApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${API_BASE_URL}/admin/public-site`;

  getManifest() {
    return this.http.get<PublicSiteManifest>(this.baseUrl);
  }

  saveText(text: PublicSiteText) {
    return this.http.put<PublicSiteManifest>(`${this.baseUrl}/text`, text);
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
