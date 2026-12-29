import { HttpResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { EntityDetailDialogService } from '../../../../shared/entity-detail/entity-detail-dialog.service';
import { UpcomingPreparationService } from '../../../operations/services/upcoming-preparation.service';
import { Stay } from '../../../stays/models/stay.model';
import { getCalendarDailyStays } from './calendar-daily-aggregate';
import {
  CalendarDailySummaryData,
  CalendarDailySummaryDialog,
  CalendarStaysLoadState,
} from './calendar-daily-summary-dialog';

const date = '2099-01-08';
const returnUrl = '/calendar?month=2099-01&day=2099-01-08&catId=cat-1';

function stay(stayId: string, startAt: string, endAt: string, fields: Partial<Stay> = {}): Stay {
  return {
    stayId,
    startAt,
    endAt,
    numberOfNights: 1,
    cancelledAt: null,
    createdAt: startAt,
    updatedAt: startAt,
    notes: null,
    catIds: ['cat-1'],
    ownerId: 'owner-1',
    ownerName: 'Ada',
    cats: [{ catId: 'cat-1', name: 'Milo' }],
    retainedNightlyRate: null,
    suggestedAmount: null,
    agreedAmount: null,
    totalPaid: '0',
    remainingAmount: null,
    paymentCondition: 'NO_PAYMENT',
    payments: [],
    ...fields,
  };
}

describe('CalendarDailySummaryDialog', () => {
  const openStay = vi.fn();
  const retryStays = vi.fn();
  const openCat = vi.fn(() => of({ entityType: 'cat', entityId: 'cat-2' }));
  const onPreparationUpdated = vi.fn();
  const loadDay = vi.fn(() =>
    of(
      new HttpResponse({
        body: [
          {
            id: 'departure',
            owner: { id: 'owner-1', fullName: 'Beatriz' },
            cats: [
              {
                id: 'cat-2',
                name: 'Alba',
                vaccineWarnings: [
                  { vaccineType: 'RABIES', reason: 'EXPIRES_DURING_STAY', expiresOn: date },
                ],
                pendingReviews: [{ id: 'review-1', submittedAt: '2099-01-07T08:00:00Z' }],
              },
            ],
          },
          {
            id: 'another-stay',
            owner: { id: 'owner-2', fullName: 'Grace' },
            cats: [
              {
                id: 'cat-hidden',
                name: 'Other',
                vaccineWarnings: [],
                pendingReviews: [{ id: 'hidden-review' }],
              },
            ],
          },
        ],
      }),
    ),
  );
  const data = {
    date,
    returnUrl,
    count: signal(4),
    staysHiddenByFilters: signal(false),
    stays: signal(
      getCalendarDailyStays(
        [
          stay('arrival', '2099-01-08T10:30:00', '2099-01-10T09:00:00'),
          stay('continuing', '2099-01-07T15:15:00', '2099-01-10T09:00:00', {
            cats: [{ catId: 'cat-4', name: 'Olivia' }],
          }),
          stay('departure', '2099-01-07T10:00:00', '2099-01-08T17:15:00', {
            departureTransferRequired: true,
            effectiveEndAt: '2099-01-08T14:00:00',
            ownerName: 'Beatriz',
            cats: [
              { catId: 'cat-2', name: 'Alba' },
              { catId: 'cat-3', name: 'Zoe' },
            ],
          }),
          stay('returning', '2099-01-08T18:25:00', '2099-01-10T09:00:00', {
            ownerName: 'Grace',
            cats: [{ catId: 'cat-5', name: 'Milo' }],
          }),
          stay('cancelled', '2099-01-08T11:00:00', '2099-01-09T15:00:00', { status: 'CANCELLED' }),
        ],
        date,
      ),
    ),
    staysLoadState: signal<CalendarStaysLoadState>('ready'),
    retryStays,
    openStay,
    onPreparationUpdated,
  } satisfies CalendarDailySummaryData;
  const initialStays = data.stays();
  let fixture: ComponentFixture<CalendarDailySummaryDialog>;

  beforeEach(async () => {
    vi.clearAllMocks();
    localStorage.clear();
    data.count.set(4);
    data.staysHiddenByFilters.set(false);
    data.stays.set(initialStays);
    data.staysLoadState.set('ready');
    await TestBed.configureTestingModule({
      imports: [CalendarDailySummaryDialog],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: UpcomingPreparationService, useValue: { loadDay } },
        { provide: EntityDetailDialogService, useValue: { open: openCat } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(CalendarDailySummaryDialog);
    fixture.detectChanges();
  });

  it('shows scheduled business times and keeps the cats in a stay together', () => {
    const element = fixture.nativeElement as HTMLElement;
    const arrival = element.querySelector('[data-movement="arrival"]')!;
    const departure = element.querySelector('[data-movement="departure"]')!;
    const continuing = element.querySelector('[data-movement="continuing"]')!;

    expect(element.getAttribute('data-practice-day-dialog')).toBe(date);
    expect(element.querySelector('button[data-practice-close]')).not.toBeNull();
    expect(element.querySelector('.daily-summary-date')?.textContent).toContain(
      '8 de enero de 2099',
    );
    expect(element.querySelector('.daily-summary-total')?.textContent).toContain('4');
    expect(arrival.querySelector('h3')?.textContent).toContain('Llegadas previstas');
    expect(arrival.textContent).toContain('Milo');
    expect([...arrival.querySelectorAll('time')].map((time) => time.textContent)).toEqual([
      '10:30',
      '18:25',
    ]);
    expect(arrival.textContent).not.toContain('Traslado');
    expect(departure.querySelector('h3')?.textContent).toContain('Salidas previstas');
    expect(departure.textContent).toContain('Alba, Zoe');
    expect(departure.textContent).toContain('Beatriz');
    expect(departure.querySelector('time')?.textContent).toContain('17:15');
    expect(departure.textContent).toContain('Traslado de salida');
    expect(continuing.textContent).toContain('Olivia');
    expect(continuing.querySelector('time')).toBeNull();
    expect(element.querySelectorAll('.daily-summary-participant')).toHaveLength(4);

    const arrivals = arrival.querySelectorAll<HTMLButtonElement>('button');
    expect([...arrivals].map((button) => button.getAttribute('aria-label'))).toEqual([
      'Milo · Ada',
      'Milo · Grace',
    ]);
    arrivals[0].click();
    expect(openStay).toHaveBeenLastCalledWith('arrival');
    departure.querySelector<HTMLElement>('button[data-practice-open-stay="departure"]')!.click();
    expect(openStay).toHaveBeenCalledWith('departure');
    arrival.querySelectorAll<HTMLElement>('button')[1].click();
    expect(openStay).toHaveBeenLastCalledWith('returning');
  });

  it('links visible notices to their resolution and prefills booking actions with the selected date', () => {
    const element = fixture.nativeElement as HTMLElement;
    const notices = element.querySelector('.daily-summary-notices')!;
    expect(loadDay).toHaveBeenCalledWith(date, false);
    expect(notices.textContent).toContain('08/01/2099');
    expect(notices.textContent).toContain('Beatriz');
    expect(notices.textContent).not.toContain('Other');
    expect(notices.querySelector('a')?.href).toContain('/cat-intake?reviewId=review-1&returnUrl=');
    expect(notices.querySelector('a')?.getAttribute('aria-label')).toContain('Alba · Beatriz');
    expect(element.querySelector<HTMLAnchorElement>('a[href^="/stays/quote"]')?.href).toContain(
      `/stays/quote?startAt=${date}&returnUrl=`,
    );
    expect(element.querySelector<HTMLAnchorElement>('a[href^="/stays/new"]')?.href).toContain(
      `/stays/new?startAt=${date}&returnUrl=`,
    );
    notices.querySelector<HTMLElement>('button')?.click();
    expect(openCat).toHaveBeenCalledWith({ entityType: 'cat', entityId: 'cat-2', returnUrl });
    expect(loadDay).toHaveBeenCalledTimes(2);
    expect(onPreparationUpdated).toHaveBeenCalledOnce();
  });

  it('labels retained stays after a failed refresh and only confirms an empty day after a successful read', () => {
    const element = fixture.nativeElement as HTMLElement;
    const calendar = fixture.componentInstance.text().calendar;
    const status = element.querySelector<HTMLElement>('.daily-summary-header [role="status"]')!;

    data.staysLoadState.set('loading');
    fixture.detectChanges();
    expect(status.textContent).toContain(calendar.loading);

    data.staysLoadState.set('error');
    fixture.detectChanges();
    expect(status.textContent).toContain(calendar.dailySummary.stale);
    expect(element.querySelectorAll('.daily-summary-participant')).toHaveLength(4);
    expect(element.textContent).not.toContain(calendar.dailySummary.empty);

    element.querySelector<HTMLButtonElement>('.daily-summary-retry')!.click();
    expect(retryStays).toHaveBeenCalledOnce();
    expect(loadDay).toHaveBeenCalledOnce();

    data.stays.set(getCalendarDailyStays([], date));
    data.count.set(0);
    data.staysLoadState.set('ready');
    fixture.detectChanges();
    expect(status.textContent).not.toContain(calendar.dailySummary.stale);
    expect(element.querySelector('.daily-summary-retry')).toBeNull();
    expect(element.textContent).toContain(calendar.dailySummary.empty);

    data.staysLoadState.set('error');
    fixture.detectChanges();
    const alert = element.querySelector<HTMLElement>('.daily-summary-body [role="alert"]')!;
    expect(alert.textContent).toContain(calendar.dailySummary.unverified);
    alert.querySelector('button')!.click();
    expect(retryStays).toHaveBeenCalledTimes(2);
    expect(element.querySelector('.daily-summary-total')).toBeNull();
    expect(element.textContent).not.toContain(calendar.dailySummary.empty);
  });

  it('labels retained filtered results and confirms hidden stays only after a successful read', () => {
    const element = fixture.nativeElement as HTMLElement;
    const calendar = fixture.componentInstance.text().calendar;
    const partial = calendar.dailySummary.partiallyFiltered;
    const all = calendar.dailySummary.emptyFiltered;

    data.staysHiddenByFilters.set(true);
    fixture.detectChanges();
    expect(element.querySelector('[role="status"]')?.textContent).toContain(partial);
    const total = element.querySelector('.daily-summary-total');
    expect(total?.textContent?.trim()).toBe(
      calendar.dailySummary.visiblePlural.replace('{{count}}', '4'),
    );
    expect(element.querySelectorAll('.daily-summary-participant')).toHaveLength(4);
    expect(element.textContent).not.toContain('Other');

    data.count.set(1);
    fixture.detectChanges();
    const visibleSingular = calendar.dailySummary.visibleSingular.replace('{{count}}', '1');
    expect(total?.textContent?.trim()).toBe(visibleSingular);

    data.staysLoadState.set('loading');
    fixture.detectChanges();
    expect(total?.textContent?.trim()).toBe(visibleSingular);
    expect(element.textContent).toContain(calendar.loading);
    expect(element.textContent).not.toContain(partial);

    data.staysLoadState.set('error');
    fixture.detectChanges();
    expect(total?.textContent?.trim()).toBe(visibleSingular);
    expect(element.textContent).toContain(calendar.dailySummary.stale);
    expect(element.textContent).not.toContain(partial);

    data.stays.set(getCalendarDailyStays([], date));
    data.count.set(0);
    data.staysLoadState.set('loading');
    fixture.detectChanges();
    expect(element.textContent).toContain(calendar.loading);
    expect(element.textContent).not.toContain(all);

    data.staysLoadState.set('error');
    fixture.detectChanges();
    expect(element.textContent).toContain(calendar.dailySummary.unverified);
    expect(element.textContent).not.toContain(all);
    expect(element.querySelector('.daily-summary-total')).toBeNull();

    data.staysLoadState.set('ready');
    fixture.detectChanges();
    expect(element.querySelector('.daily-summary-body [role="status"]')?.textContent).toContain(
      all,
    );
    expect(element.textContent).not.toContain(calendar.dailySummary.empty);
    expect(element.querySelector('.daily-summary-total')).toBeNull();
  });
});
