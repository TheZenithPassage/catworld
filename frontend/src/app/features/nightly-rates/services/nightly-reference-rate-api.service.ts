import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { API_BASE_URL } from '../../../core/config/api.config';
import {
  NightlyReferenceRate,
  NightlyReferenceRateKey,
  NightlyReferenceRatePeriod,
} from '../models/nightly-reference-rate.model';

@Injectable({ providedIn: 'root' })
export class NightlyReferenceRateApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${API_BASE_URL}/nightly-reference-rates`;
  getPeriods(): Observable<NightlyReferenceRatePeriod[]> {
    return this.http.get<NightlyReferenceRatePeriod[]>(`${this.baseUrl}/periods`);
  }

  createPeriod(
    effectiveFrom: string,
    rates: Record<NightlyReferenceRateKey, string | null>,
  ): Observable<NightlyReferenceRatePeriod> {
    return this.http.post<NightlyReferenceRatePeriod>(`${this.baseUrl}/periods`, {
      effectiveFrom,
      rates,
    });
  }

  configureRate(
    effectiveFrom: string,
    key: NightlyReferenceRateKey,
    nightlyRate: string,
  ): Observable<NightlyReferenceRate> {
    return this.http.put<NightlyReferenceRate>(`${this.baseUrl}/periods/${effectiveFrom}/${key}`, {
      nightlyRate,
    });
  }

  clearRate(effectiveFrom: string, key: NightlyReferenceRateKey): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/periods/${effectiveFrom}/${key}`);
  }
}
