import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { backgroundReadContext } from '../../../core/auth/background-read';
import { API_BASE_URL } from '../../../core/config/api.config';

export type StayMemoryStatus = 'PROCESSING' | 'PUBLISHED' | 'FAILED' | 'UNCONFIRMED';

export interface StayMemory {
  id: string;
  title: string;
  status: StayMemoryStatus;
  permalink: string | null;
  onWebsite: boolean;
  retrievingLink?: boolean;
}

export interface StayMemories {
  configured: boolean;
  items: StayMemory[];
}

export interface PublishedStayMemory {
  id: string;
  title: string;
  permalink?: string | null;
  onWebsite: boolean;
}

interface StayMemoryUpload {
  id: string;
  stayId: string;
  title: string;
  caption: string;
  onWebsite: boolean;
  reviewedUnconfirmed: string;
  video: File;
  cover: Blob;
}

@Injectable({ providedIn: 'root' })
export class StayMemoryApiService {
  private readonly http = inject(HttpClient);
  private readonly url = `${API_BASE_URL}/admin/public-site/memories`;

  list(stayId: string, background = false) {
    return this.http.get<StayMemories>(this.url, {
      params: { stayId },
      context: backgroundReadContext(background),
      timeout: 15_000,
    });
  }

  listPublished(background = false) {
    return this.http.get<{ items: PublishedStayMemory[] }>(`${this.url}/published`, {
      context: backgroundReadContext(background),
      timeout: 15_000,
    });
  }

  publish(upload: StayMemoryUpload) {
    const body = new FormData();
    body.set('id', upload.id);
    body.set('stayId', upload.stayId);
    body.set('title', upload.title);
    body.set('caption', upload.caption);
    body.set('onWebsite', String(upload.onWebsite));
    body.set('permissionConfirmed', 'true');
    body.set('reviewedUnconfirmed', upload.reviewedUnconfirmed);
    body.set('video', upload.video, upload.video.name);
    body.set('cover', upload.cover, 'cover.jpg');
    return this.http.post<StayMemory>(this.url, body, { timeout: 120_000 });
  }

  setVisibility(id: string, onWebsite: boolean) {
    return this.http.put<StayMemory>(
      `${this.url}/${encodeURIComponent(id)}/visibility`,
      { onWebsite },
      { timeout: 30_000 },
    );
  }

  retrievePermalink(id: string) {
    return this.http.post<StayMemory>(`${this.url}/${encodeURIComponent(id)}/permalink`, null, {
      timeout: 30_000,
    });
  }
}
