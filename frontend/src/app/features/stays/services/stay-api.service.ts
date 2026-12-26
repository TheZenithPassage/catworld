import { HttpClient, HttpResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

import { API_BASE_URL } from '../../../core/config/api.config';
import { backgroundReadContext } from '../../../core/auth/background-read';
import {
  CatRelationshipPage,
  StayDetailResponse,
} from '../../../shared/entity-detail/relationship.models';
import {
  CreateStayRequest,
  CreationPricingPreview,
  CreationPricingPreviewRequest,
  FirstPriceRequest,
  PaymentEditRequest,
  PaymentReasonRequest,
  PaymentRegistrationRequest,
  PendingPricePreview,
  PendingPricePreviewRequest,
  PricingDecision,
  Stay,
  StayOverviewItem,
  StayOverviewStatus,
  StayDatePricingPreview,
  StayDatePricingPreviewRequest,
  UpdateStayRequest,
} from '../models/stay.model';
import { OverviewPage } from '../../../shared/pagination/overview-page';

import type { StayQuotePreview, StayQuotePreviewRequest } from '../models/stay-quote.model';
import { StayDateFilters } from '../utils/stay-search-filter.util';
import { stayStatusRefreshDelay } from '../utils/stay-status.util';

function dateParams(filters: StayDateFilters): Record<string, string> {
  if (!filters.dateFrom && !filters.dateTo) return {};
  return {
    ...(filters.dateFrom ? { dateFrom: filters.dateFrom } : {}),
    ...(filters.dateTo ? { dateTo: filters.dateTo } : {}),
    dateMatchMode: filters.dateMatchMode ?? 'OVERLAPS',
  };
}

type ScheduledResponse<T> = T & { statusRefreshDelay?: number };
export type ScheduledStayDetail = ScheduledResponse<StayDetailResponse>;

function withStayStatusRefresh<T>({ body, headers }: HttpResponse<T>): ScheduledResponse<T> {
  if (!body) throw new Error('Stay response is empty');
  const statusRefreshDelay = stayStatusRefreshDelay(headers);
  return statusRefreshDelay === undefined ? body : { ...body, statusRefreshDelay };
}

export interface StayOverviewFilters extends StayDateFilters {
  statuses: StayOverviewStatus[];
  ownerId: string | null;
  catId: string | null;
}

@Injectable({
  providedIn: 'root',
})
export class StayApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${API_BASE_URL}/stays`;

  getStays(filters: StayDateFilters = {}, background = false): Observable<HttpResponse<Stay[]>> {
    return this.http.get<Stay[]>(this.baseUrl, {
      observe: 'response',
      params: dateParams(filters),
      context: backgroundReadContext(background),
    });
  }

  getStayOverview(
    page: number,
    filters: StayOverviewFilters,
    background = false,
  ): Observable<ScheduledResponse<OverviewPage<StayOverviewItem>>> {
    return this.http
      .get<OverviewPage<StayOverviewItem>>(`${this.baseUrl}/overview`, {
        observe: 'response',
        context: backgroundReadContext(background),
        params: {
          page,
          ...dateParams(filters),
          status: filters.statuses,
          ...(filters.ownerId ? { ownerId: filters.ownerId } : {}),
          ...(filters.catId ? { catId: filters.catId } : {}),
        },
      })
      .pipe(map(withStayStatusRefresh));
  }

  getStayById(id: string, background = false): Observable<ScheduledResponse<Stay>> {
    return this.http
      .get<Stay>(`${this.baseUrl}/${id}`, {
        observe: 'response',
        context: backgroundReadContext(background),
      })
      .pipe(map(withStayStatusRefresh));
  }

  getStayDetail(id: string, background = false): Observable<ScheduledStayDetail> {
    return this.http
      .get<StayDetailResponse>(`${this.baseUrl}/${id}/detail`, {
        observe: 'response',
        context: backgroundReadContext(background),
      })
      .pipe(map(withStayStatusRefresh));
  }

  getStayCats(id: string, page = 0): Observable<CatRelationshipPage> {
    return this.http.get<CatRelationshipPage>(`${this.baseUrl}/${id}/cats`, { params: { page } });
  }

  createStay(request: CreateStayRequest): Observable<Stay> {
    return this.http.post<Stay>(this.baseUrl, request);
  }

  previewCreationPricing(
    request: CreationPricingPreviewRequest,
  ): Observable<CreationPricingPreview> {
    return this.http.post<CreationPricingPreview>(`${this.baseUrl}/pricing-preview`, request);
  }

  previewQuote(request: StayQuotePreviewRequest): Observable<StayQuotePreview> {
    return this.http.post<StayQuotePreview>(`${this.baseUrl}/quote-preview`, request);
  }

  previewDateChangePricing(
    id: string,
    request: StayDatePricingPreviewRequest,
  ): Observable<StayDatePricingPreview> {
    return this.http.post<StayDatePricingPreview>(`${this.baseUrl}/${id}/pricing-preview`, request);
  }

  updateStay(id: string, request: UpdateStayRequest): Observable<Stay> {
    return this.http.put<Stay>(`${this.baseUrl}/${id}`, request);
  }

  previewPendingPrice(
    id: string,
    request?: PendingPricePreviewRequest,
  ): Observable<PendingPricePreview> {
    const url = `${this.baseUrl}/${id}/pending-price-preview`;
    return request
      ? this.http.post<PendingPricePreview>(url, request)
      : this.http.get<PendingPricePreview>(url);
  }

  previewFirstPrice(id: string, request: StayQuotePreviewRequest): Observable<StayQuotePreview> {
    return this.http.post<StayQuotePreview>(`${this.baseUrl}/${id}/first-price-preview`, request);
  }

  agreeFirstPrice(id: string, request: FirstPriceRequest): Observable<Stay> {
    return this.http.patch<Stay>(`${this.baseUrl}/${id}/first-price`, request);
  }

  correctAgreedAmount(id: string, request: PricingDecision): Observable<Stay> {
    return this.http.patch<Stay>(`${this.baseUrl}/${id}/agreed-amount`, request);
  }

  registerPayment(id: string, request: PaymentRegistrationRequest): Observable<Stay> {
    return this.http.post<Stay>(`${this.baseUrl}/${id}/payments`, request);
  }

  editPayment(id: string, paymentId: string, request: PaymentEditRequest): Observable<Stay> {
    return this.http.patch<Stay>(`${this.baseUrl}/${id}/payments/${paymentId}`, request);
  }

  annulPayment(id: string, paymentId: string, request: PaymentReasonRequest): Observable<Stay> {
    return this.http.patch<Stay>(`${this.baseUrl}/${id}/payments/${paymentId}/annul`, request);
  }

  removePayment(id: string, paymentId: string, request: PaymentReasonRequest): Observable<Stay> {
    return this.http.delete<Stay>(`${this.baseUrl}/${id}/payments/${paymentId}`, {
      body: request,
    });
  }

  cancelStay(id: string): Observable<void> {
    return this.http.patch<void>(`${this.baseUrl}/${id}/cancel`, null);
  }

  deleteStay(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`);
  }
}
