import { DOCUMENT } from '@angular/common';
import { HttpClient, HttpResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { API_BASE_URL } from '../../../core/config/api.config';
import { backgroundReadContext } from '../../../core/auth/background-read';
import { PracticeAccess } from '../../../core/practice/practice-access';
import type { VaccineConflictViolation } from '../../stays/models/stay.model';

export type PreparationVaccineWarning = Pick<
  VaccineConflictViolation,
  'vaccineType' | 'reason' | 'expiresOn'
>;

interface UpcomingCat {
  id: string;
  name: string;
  vaccineWarnings: PreparationVaccineWarning[];
  pendingReviews?: { id: string; submittedAt: string }[] | null;
}

export interface UpcomingStay {
  id: string;
  startAt: string;
  endAt: string;
  owner: { id: string; fullName: string };
  cats: UpcomingCat[];
  canInvite: boolean;
}

const FILTERS_STORAGE_KEY = 'catworld.arrivals.filters';
const DEFAULT_DAYS_AHEAD = '7';
const REFRESH_HEADER = 'X-Arrivals-Refresh-After-Ms';

export function isPreparationHorizon(value: string): boolean {
  return /^[0-9]+$/.test(value);
}

export function preparationRefreshDelay(
  response: HttpResponse<UpcomingStay[]>,
): number | undefined {
  const delay = Number(response.headers.get(REFRESH_HEADER));
  return Number.isFinite(delay) && delay > 0 ? delay : undefined;
}

@Injectable({ providedIn: 'root' })
export class UpcomingPreparationService {
  private readonly http = inject(HttpClient);
  private readonly document = inject(DOCUMENT);
  private readonly practice = inject(PracticeAccess, { optional: true });
  private readonly url = `${API_BASE_URL}/operations/preparation`;
  private daysAhead = this.readStoredDaysAhead();
  private practiceDaysAhead = DEFAULT_DAYS_AHEAD;

  constructor() {
    this.practice?.locationChanged.pipe(takeUntilDestroyed()).subscribe(() => {
      this.practiceDaysAhead = DEFAULT_DAYS_AHEAD;
    });
  }

  load(daysAhead = this.readDaysAhead(), background = false) {
    return this.http.get<UpcomingStay[]>(this.url, {
      observe: 'response',
      params: { daysAhead },
      context: backgroundReadContext(background),
    });
  }

  loadDay(date: string, background = false) {
    return this.http.get<UpcomingStay[]>(this.url, {
      observe: 'response',
      params: { date },
      context: backgroundReadContext(background),
    });
  }

  readDaysAhead(): string {
    return this.practice?.active() ? this.practiceDaysAhead : this.daysAhead;
  }

  saveDaysAhead(daysAhead: string): void {
    if (this.practice?.active()) {
      this.practiceDaysAhead = daysAhead;
      return;
    }
    this.daysAhead = daysAhead;
    try {
      this.document.defaultView?.localStorage.setItem(
        FILTERS_STORAGE_KEY,
        JSON.stringify({ daysAhead }),
      );
    } catch {
      // The preference still applies in this session when browser storage is unavailable.
    }
  }

  private readStoredDaysAhead(): string {
    try {
      const stored: { daysAhead?: string } | null = JSON.parse(
        this.document.defaultView?.localStorage.getItem(FILTERS_STORAGE_KEY) ?? 'null',
      );
      if (typeof stored?.daysAhead === 'string' && isPreparationHorizon(stored.daysAhead)) {
        return stored.daysAhead;
      }
    } catch {
      // Use the default when browser storage is unavailable or invalid.
    }
    return DEFAULT_DAYS_AHEAD;
  }
}
