import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { MatDialog } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import {
  ActivatedRoute,
  ActivatedRouteSnapshot,
  convertToParamMap,
  DefaultUrlSerializer,
  NavigationStart,
  Router,
} from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { vi } from 'vitest';

import { AuthSessionService } from '../../../../core/auth/auth-session.service';
import { RuntimeConfigService } from '../../../../core/config/runtime-config.service';
import {
  CREATION_FLOW_QUERY_PARAM,
  type CreationFlowId,
} from '../../../../core/creation-flow/creation-flow.models';
import { CreationFlowService } from '../../../../core/creation-flow/creation-flow.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { PracticeReturn } from '../../../../core/practice/practice-return';
import { BusinessTimeService } from '../../../../core/time/business-time.service';
import { RemoteEntitySelector } from '../../../../shared/entity-lookup/remote-entity-selector';
import { calendarPracticeScenario } from '../../../calendar/practice/calendar-practice-scenario';
import { OwnerLookup } from '../../../owners/models/owner.model';
import { OwnerApiService } from '../../../owners/services/owner-api.service';
import { StayQuotePricing } from '../../components/stay-quote-pricing/stay-quote-pricing';
import type { StayQuoteDraft, StayQuotePreview } from '../../models/stay-quote.model';
import { Stay } from '../../models/stay.model';
import { StayApiService } from '../../services/stay-api.service';
import { StayCreatePage } from './stay-create-page';
import type { StayReturnPractice } from './stay-return-practice';

describe('StayCreatePage', () => {
  let component: StayCreatePage;
  let fixture: ComponentFixture<StayCreatePage>;
  let queryParams: Record<string, string>;
  let route: { snapshot: ActivatedRouteSnapshot };
  let dialogClosed: Subject<boolean | undefined>;

  const owners: OwnerLookup[] = [
    {
      id: 'owner-1',
      fullName: 'Ada Lovelace',
      currentCats: [
        { id: 'cat-1', name: 'Milo' },
        { id: 'cat-2', name: 'Luna' },
      ],
    },
    {
      id: 'owner-2',
      fullName: 'Grace Hopper',
      currentCats: [{ id: 'cat-3', name: 'Pixel' }],
    },
  ];

  const createdStay: Stay = {
    stayId: 'stay-1',
    startAt: '2099-01-02T10:00',
    endAt: '2099-01-09T10:00',
    numberOfNights: 7,
    cancelledAt: null,
    createdAt: '2026-07-02T10:00:00',
    updatedAt: '2026-07-02T10:00:00',
    notes: null,
    catIds: ['cat-1', 'cat-2'],
    ownerId: 'owner-1',
    ownerName: 'Ada Lovelace',
    cats: [
      { catId: 'cat-1', name: 'Milo' },
      { catId: 'cat-2', name: 'Luna' },
    ],
    retainedNightlyRate: '50',
    suggestedAmount: '100',
    agreedAmount: '100',
    totalPaid: '0',
    remainingAmount: '100',
    paymentCondition: 'NO_PAYMENT',
    payments: [],
  };

  const ownerApiService = {
    searchOwners: vi.fn(),
    getOwnerLookup: vi.fn(),
  };

  const stayApiService = {
    createStay: vi.fn(),
    previewQuote: vi.fn(),
  };

  const routerEvents = new Subject<NavigationStart>();
  const router = {
    navigate: vi.fn(),
    navigateByUrl: vi.fn(),
    events: routerEvents,
    parseUrl: (url: string) => new DefaultUrlSerializer().parse(url),
    serializeUrl: (url: ReturnType<DefaultUrlSerializer['parse']>) =>
      new DefaultUrlSerializer().serialize(url),
    createUrlTree: (
      [path]: string[],
      { queryParams, fragment }: { queryParams: Record<string, string>; fragment?: string },
    ) =>
      new DefaultUrlSerializer().parse(
        path + '?' + new URLSearchParams(queryParams) + (fragment ? '#' + fragment : ''),
      ),
  };

  const authSessionService = {
    hasRole: vi.fn(),
    authenticated: vi.fn(),
    idle: { locked: () => false },
  };

  const matDialog = {
    open: vi.fn(),
  };

  const vaccineConflict = {
    code: 'VACCINE_VALIDITY_CONFLICT',
    violations: [
      {
        catId: 'cat-1',
        catName: 'Milo',
        vaccineType: 'RABIES',
        reason: 'EXPIRED_BY_ARRIVAL',
        vaccinatedOn: '2025-07-01',
        expiresOn: '2026-07-01',
      },
    ],
  };

  const origin = '/calendar?month=2099-01&day=2099-01-02&ownerId=owner-1';
  const originalQuote: StayQuoteDraft = {
    request: {
      startAt: '2099-01-02T10:00',
      endAt: '2099-01-09T10:00',
      catCount: 2,
      arrivalTransferRequired: true,
      litterMode: 'AMOUNT',
      litterAmount: '10500',
      adjustmentAmount: '500',
      adjustmentReason: 'Redondeo',
    },
    preview: {
      version: 'old-version',
      numberOfNights: 7,
      rateOptions: [],
      rateTie: false,
      selectedRateEffectiveFrom: null,
      nightlyAmount: null,
      accommodationAmount: '149000',
      transferRate: '10000',
      transferAmount: '10000',
      transferRateUnavailable: false,
      litterMode: 'AMOUNT',
      litterAmount: '10500',
      litterEstimate: null,
      adjustmentAmount: '500',
      adjustmentReason: 'Redondeo',
      subtotal: '169500',
      rounding: null,
      total: '170000',
    },
  };
  const refreshedQuote: StayQuotePreview = {
    ...originalQuote.preview,
    version: 'new-version',
    accommodationAmount: '159500',
    subtotal: '180000',
    adjustmentAmount: '0',
    adjustmentReason: null,
    total: '180000',
  };

  beforeEach(async () => {
    vi.resetAllMocks();
    router.navigate.mockResolvedValue(true);
    router.navigateByUrl.mockResolvedValue(true);
    authSessionService.hasRole.mockReturnValue(true);
    authSessionService.authenticated.mockReturnValue({
      accountId: 'admin',
      username: 'admin',
      role: 'ADMIN',
    });
    dialogClosed = new Subject<boolean | undefined>();
    matDialog.open.mockReturnValue({
      afterClosed: () => dialogClosed.asObservable(),
    });
    queryParams = {};
    route = {
      snapshot: {
        component: StayCreatePage,
        url: new DefaultUrlSerializer().parse('/stays/new').root.children['primary'].segments,
        get queryParamMap() {
          return convertToParamMap(queryParams);
        },
      } as ActivatedRouteSnapshot,
    };
    ownerApiService.searchOwners.mockReturnValue(
      of({ items: owners, page: 0, pageSize: 5, totalElements: owners.length }),
    );
    ownerApiService.getOwnerLookup.mockImplementation((id: string) =>
      of(owners.find((owner) => owner.id === id) ?? owners[0]),
    );
    stayApiService.previewQuote.mockReturnValue(of(refreshedQuote));

    await TestBed.configureTestingModule({
      imports: [StayCreatePage],
      providers: [
        provideNoopAnimations(),
        {
          provide: OwnerApiService,
          useValue: ownerApiService,
        },
        {
          provide: StayApiService,
          useValue: stayApiService,
        },
        {
          provide: ActivatedRoute,
          useValue: route,
        },
        {
          provide: Router,
          useValue: router,
        },
        {
          provide: AuthSessionService,
          useValue: authSessionService,
        },
        {
          provide: MatDialog,
          useValue: matDialog,
        },
      ],
    }).compileComponents();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  function createComponent(practice?: StayReturnPractice): void {
    fixture = TestBed.createComponent(StayCreatePage);
    component = fixture.componentInstance;
    if (practice) fixture.componentRef.setInput('practice', practice);
    fixture.detectChanges();
  }

  function selectOwner(owner = owners[0]): void {
    fixture.debugElement.query(By.directive(RemoteEntitySelector)).componentInstance.select(owner);
  }

  function parkBooking(): () => void {
    const practiceReturn = TestBed.inject(PracticeReturn);
    practiceReturn.park();
    expect(practiceReturn.shouldDetach(route.snapshot)).toBe(true);
    practiceReturn.store(route.snapshot, {});
    return () => {
      practiceReturn.restore();
      const returningSnapshot = { ...route.snapshot } as ActivatedRouteSnapshot;
      expect(practiceReturn.shouldAttach(returningSnapshot)).toBe(true);
      // Reattaching replaces the retained route's snapshot before releasing its handle.
      route.snapshot = returningSnapshot;
      practiceReturn.store(returningSnapshot, null);
      fixture.detectChanges();
    };
  }

  function visitOwnerCreationAndReturn(): void {
    component.createRelated('owner', new Event('click', { cancelable: true }));
    const flowId = router.navigate.mock.lastCall?.[1]?.queryParams?.[CREATION_FLOW_QUERY_PARAM];
    expect(flowId).toBeTruthy();
    const flow = TestBed.inject(CreationFlowService);
    routerEvents.next(new NavigationStart(1, '/owners/new?creationFlowId=' + flowId, 'imperative'));
    flow.expectHop(flowId, '/owners/new', '/stays/new');
    queryParams = { [CREATION_FLOW_QUERY_PARAM]: flowId };
    routerEvents.next(new NavigationStart(2, '/stays/new?creationFlowId=' + flowId, 'imperative'));
    fixture.destroy();
    createComponent();
  }

  function arriveFromQuote(draft: StayQuoteDraft): CreationFlowId {
    const flow = TestBed.inject(CreationFlowService);
    const id = flow.start('stay');
    flow.captureStay(id, {
      ownerId: '',
      catIds: [],
      startAt: draft.request.startAt,
      endAt: draft.request.endAt,
      notes: '',
      agreedAmount: draft.preview.total ?? '',
      pricingReason: draft.preview.adjustmentReason ?? '',
      pricingReasonCode: draft.preview.adjustmentAmount.startsWith('-') ? 'DISCOUNT' : 'ROUNDING',
      quote: draft,
      arrivalTransferRequired: true,
      returnUrl: origin,
    });
    flow.expectHop(id, '/stays/quote', '/stays/new');
    queryParams = { [CREATION_FLOW_QUERY_PARAM]: id };
    routerEvents.next(new NavigationStart(1, `/stays/new?creationFlowId=${id}`, 'imperative'));
    createComponent();
    return id;
  }

  const stayDraft = {
    ownerId: 'owner-1',
    catIds: ['cat-1', 'cat-2'],
    startAt: '2099-03-01T09:30',
    endAt: '2099-03-08T11:45',
    notes: '  raw stay notes\nsecond line  ',
    agreedAmount: '1234567890123456789',
    pricingReason: 'Keep the exact agreement',
  };

  function arriveWithStayDraft(
    via: '/owners/new' | '/cats/new',
    returned: Record<string, string>,
    nested = false,
  ): string {
    const creationFlow = TestBed.inject(CreationFlowService);
    const flowId = creationFlow.start('stay');
    creationFlow.captureStay(flowId, stayDraft);
    creationFlow.expectHop(flowId, '/stays/new', via);
    routerEvents.next(new NavigationStart(1, `${via}?creationFlowId=${flowId}`, 'imperative'));
    if (nested) {
      creationFlow.expectHop(flowId, '/cats/new', '/owners/new');
      routerEvents.next(
        new NavigationStart(2, `/owners/new?creationFlowId=${flowId}`, 'imperative'),
      );
      creationFlow.expectHop(flowId, '/owners/new', '/cats/new');
      routerEvents.next(
        new NavigationStart(3, `/cats/new?creationFlowId=${flowId}&ownerId=owner-2`, 'imperative'),
      );
    }
    creationFlow.expectHop(flowId, via, '/stays/new');
    queryParams = { [CREATION_FLOW_QUERY_PARAM]: flowId, ...returned };
    routerEvents.next(
      new NavigationStart(
        4,
        `/stays/new?${new URLSearchParams(queryParams).toString()}`,
        'imperative',
      ),
    );
    createComponent();
    return flowId;
  }

  it('renders Material stay create fields, owner select, link and submit action', () => {
    createComponent();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelectorAll('app-remote-entity-selector')).toHaveLength(1);
    expect(compiled.querySelector('input[name="depositAmount"]')).not.toBeNull();
    expect(compiled.querySelector('input[name="startAt"]')).not.toBeNull();
    expect(compiled.querySelector('input[name="endAt"]')).not.toBeNull();
    expect(compiled.querySelector('textarea[name="notes"]')).not.toBeNull();
    expect(compiled.querySelector('button[mat-flat-button]')).not.toBeNull();
    const ownerLink = compiled.querySelector('.related-action') as HTMLAnchorElement;
    expect(ownerLink.getAttribute('href')).toBe('/owners/new');

    selectOwner();
    fixture.detectChanges();
    const catLink = compiled.querySelector('.create-cat-option') as HTMLAnchorElement;
    expect(catLink.getAttribute('href')).toBe('/cats/new');
  });

  it('lets the operator choose each transfer and clears the waiver when the last leg is removed', () => {
    createComponent();
    const compiled = fixture.nativeElement as HTMLElement;
    const dateTransferRow = compiled.querySelector('.date-transfer-row')!;

    expect(component.transferAssistanceActive()).toBe(false);
    expect(dateTransferRow.querySelectorAll('mat-form-field')).toHaveLength(2);
    const assistanceOption = dateTransferRow.querySelector(
      '.transfer-assistance-control mat-checkbox',
    ) as HTMLElement;
    expect(assistanceOption).not.toBeNull();
    expect(assistanceOption.classList).toContain('transfer-option');
    expect(compiled.querySelector('.transfer-options')).toBeNull();

    assistanceOption.querySelector('label')!.click();
    fixture.detectChanges();

    expect(component.transferAssistanceActive()).toBe(true);

    const container = compiled.querySelector('.transfer-options-container')!;
    const options = container.querySelector('.transfer-options')!;
    expect(compiled.querySelector('.night-count')).toBeNull();
    expect(options.querySelectorAll(':scope > mat-checkbox')).toHaveLength(3);
    expect(options.querySelectorAll(':scope > .transfer-option')).toHaveLength(3);
    expect(options.querySelector('h3')).toBeNull();
    expect(container.querySelector('legend')?.textContent?.trim()).toBe(
      component.text().stays.pricing.transferLegs,
    );

    const [arrival, departure, waived] =
      options.querySelectorAll<HTMLInputElement>('mat-checkbox input');
    expect([arrival.checked, departure.checked, waived.checked]).toEqual([false, false, false]);
    expect(waived.disabled).toBe(true);

    arrival.click();
    departure.click();
    fixture.detectChanges();
    expect(waived.disabled).toBe(false);
    waived.click();
    arrival.click();
    fixture.detectChanges();
    expect(waived.checked).toBe(true);

    departure.focus();
    departure.click();
    fixture.detectChanges();
    expect(component.transferAssistanceActive()).toBe(true);
    expect(waived.checked).toBe(false);
    expect(waived.disabled).toBe(true);
    expect(document.activeElement).toBe(departure);

    arrival.click();
    fixture.detectChanges();
    expect(waived.checked).toBe(false);
    expect(waived.disabled).toBe(false);
    waived.click();
    assistanceOption.querySelector('label')!.click();
    fixture.detectChanges();

    expect(component.arrivalTransferRequired()).toBe(false);
    expect(component.departureTransferRequired()).toBe(false);
    expect(component.transferWaived()).toBe(false);
    expect(compiled.querySelector('.transfer-options')).toBeNull();
    assistanceOption.querySelector('label')!.click();
    fixture.detectChanges();
    const restored = Array.from(
      compiled.querySelectorAll<HTMLInputElement>('.transfer-options input'),
    );
    expect(restored.map((option) => option.checked)).toEqual([false, false, false]);
    expect(restored[2].disabled).toBe(true);
  });

  it('blocks saving enabled transfers until a leg is chosen and only quotes the chosen leg', () => {
    stayApiService.previewQuote.mockReturnValueOnce(
      of({ ...refreshedQuote, transferAmount: '0', subtotal: '170000', total: '170000' }),
    );
    createComponent();
    selectOwner();
    component.onCatToggle('cat-1', true);
    const page = fixture.nativeElement as HTMLElement;
    const assistance = page.querySelector<HTMLInputElement>('.transfer-assistance-control input')!;
    assistance.click();
    fixture.detectChanges();

    component.submit();
    fixture.detectChanges();

    const [arrival, departure] = page.querySelectorAll<HTMLInputElement>('.transfer-options input');
    expect(stayApiService.createStay).not.toHaveBeenCalled();
    expect(page.querySelector('#stay-create-transfer-error')?.textContent).toContain(
      component.text().stays.pricing.selectTransferLeg,
    );
    expect(document.activeElement).toBe(arrival);

    component.setPricingRequested(true);
    fixture.detectChanges();
    expect(stayApiService.previewQuote).toHaveBeenCalledOnce();
    expect(component.price.suggestion()).toBe('170000');
    expect(stayApiService.previewQuote.mock.lastCall?.[0]).not.toHaveProperty(
      'arrivalTransferRequired',
    );
    expect(stayApiService.previewQuote.mock.lastCall?.[0]).not.toHaveProperty(
      'departureTransferRequired',
    );

    departure.click();
    fixture.detectChanges();
    expect(page.querySelector('#stay-create-transfer-error')).toBeNull();
    expect(component.price.suggestion()).toBe('180000');
    expect(stayApiService.previewQuote).toHaveBeenLastCalledWith(
      expect.objectContaining({ departureTransferRequired: true }),
    );
    expect(stayApiService.previewQuote.mock.lastCall?.[0]).not.toHaveProperty(
      'arrivalTransferRequired',
    );

    component.setPricingRequested(false);
    stayApiService.createStay.mockReturnValue(of(createdStay));
    component.submit();
    expect(stayApiService.createStay).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ departureTransferRequired: true }),
    );
    expect(stayApiService.createStay.mock.lastCall?.[0]).not.toHaveProperty(
      'transferAssistanceActive',
    );
  });

  it.each([false, true])(
    'restores enabled transfer assistance after owner creation with a leg selected: %s',
    (hasLeg) => {
      createComponent();
      component.onTransferAssistanceChange(true);
      if (hasLeg) {
        component.onTransferChange('arrival', true);
        component.onTransferChange('waived', true);
      }

      visitOwnerCreationAndReturn();

      expect(component.transferAssistanceActive()).toBe(true);
      expect(component.arrivalTransferRequired()).toBe(hasLeg);
      expect(component.departureTransferRequired()).toBe(false);
      expect(component.transferWaived()).toBe(hasLeg);
    },
  );

  it('shows a localized Material error and does not create for overlong notes', async () => {
    createComponent();
    fixture.detectChanges();
    component.notes.set('x'.repeat(10001));
    component.submit();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(stayApiService.createStay).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain(
      component.text().stays.create.errors.notesTooLong,
    );
  });

  it('preserves owner and cat query-param preselection', () => {
    queryParams = {
      ownerId: 'owner-1',
      catId: 'cat-1',
    };

    createComponent();
    fixture.detectChanges();

    expect(component.selectedOwnerId()).toBe('owner-1');
    expect(component.selectedCatIds()).toEqual(['cat-1']);
    expect(component.availableCats().map((cat) => cat.id)).toEqual(['cat-1', 'cat-2']);
    expect(fixture.nativeElement.querySelectorAll('.cat-option')).toHaveLength(2);
    expect(
      fixture.nativeElement.querySelector('.transfer-assistance-control mat-checkbox'),
    ).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.transfer-options')).toBeNull();
  });

  it('restores Owner success and cancel with fresh relationship authority and scalar state', () => {
    const replacementOwner: OwnerLookup = {
      id: 'owner-new',
      fullName: 'New Owner',
      currentCats: [{ id: 'cat-new', name: 'New Cat' }],
    };
    ownerApiService.getOwnerLookup.mockImplementation((id: string) =>
      of(id === replacementOwner.id ? replacementOwner : owners[0]),
    );

    arriveWithStayDraft('/owners/new', { ownerId: replacementOwner.id });

    expect(component.selectedOwner()).toEqual(replacementOwner);
    expect(component.selectedCatIds()).toEqual([]);

    expect(component.startAt()).toBe(stayDraft.startAt);
    expect(component.endAt()).toBe(stayDraft.endAt);
    expect(component.notes()).toBe(stayDraft.notes);
    expect(component.price.decision().agreedAmount).toBe(stayDraft.agreedAmount);
    expect(component.price.decision().reason).toBe(stayDraft.pricingReason);

    fixture.destroy();

    ownerApiService.getOwnerLookup.mockReturnValue(
      of({ ...owners[0], currentCats: [{ id: 'cat-2', name: 'Luna current' }] }),
    );
    arriveWithStayDraft('/owners/new', {});

    expect(component.selectedOwnerId()).toBe('owner-1');
    expect(component.selectedCatIds()).toEqual(['cat-2']);
  });

  it('unions same-Owner Cat success and replaces Cats for a different returned Owner', () => {
    arriveWithStayDraft('/cats/new', { ownerId: 'owner-1', catId: 'cat-2' }, true);

    expect(component.selectedCatIds()).toEqual(['cat-1', 'cat-2']);

    fixture.destroy();

    ownerApiService.getOwnerLookup.mockReturnValue(of(owners[1]));
    arriveWithStayDraft('/cats/new', { ownerId: 'owner-2', catId: 'cat-3' });

    expect(component.selectedOwnerId()).toBe('owner-2');
    expect(component.selectedCatIds()).toEqual(['cat-3']);
  });

  it('ignores empty and stale flow overlays and clears the root flow on cancel', () => {
    queryParams = {
      [CREATION_FLOW_QUERY_PARAM]: '',
      ownerId: 'owner-1',
      catId: 'cat-1',
    };
    createComponent();

    expect(ownerApiService.getOwnerLookup).not.toHaveBeenCalled();
    expect(component.selectedOwner()).toBeNull();

    fixture.destroy();
    queryParams = {
      [CREATION_FLOW_QUERY_PARAM]: 'stale-flow',
      ownerId: 'owner-1',
      catId: 'cat-1',
    };
    createComponent();

    expect(ownerApiService.getOwnerLookup).not.toHaveBeenCalled();
    expect(component.selectedOwner()).toBeNull();

    fixture.destroy();
    const flowId = arriveWithStayDraft('/owners/new', {});
    component.cancel();
    expect(TestBed.inject(CreationFlowService).has(flowId)).toBe(false);
    expect(router.navigate).toHaveBeenLastCalledWith(['/stays']);
  });

  it('renders immediately without loading Owner or Cat catalogs', () => {
    createComponent();

    expect(fixture.nativeElement.querySelector('form')).not.toBeNull();
    expect(ownerApiService.searchOwners).not.toHaveBeenCalled();
    expect(ownerApiService.getOwnerLookup).not.toHaveBeenCalled();
  });

  it('ignores an incompatible returned cat and keeps Owner resolution field-local', () => {
    queryParams = { ownerId: 'owner-1', catId: 'cat-3' };

    createComponent();

    expect(ownerApiService.getOwnerLookup).toHaveBeenCalledWith('owner-1');
    expect(component.selectedOwner()).toEqual(owners[0]);
    expect(component.selectedCatIds()).toEqual([]);
  });

  it('guards return-query Owner resolution against later lookup interaction', () => {
    const resolution = new Subject<OwnerLookup>();
    ownerApiService.getOwnerLookup.mockReturnValue(resolution);
    queryParams = { ownerId: 'owner-1', catId: 'cat-1' };
    createComponent();
    const selector = fixture.debugElement.query(By.directive(RemoteEntitySelector))
      .componentInstance as RemoteEntitySelector<OwnerLookup>;

    component.onOwnerLookupInput();
    selector.inputChanged({ target: { value: 'Grace' } } as unknown as Event);
    selector.select(owners[1]);
    resolution.next(owners[0]);

    expect(component.selectedOwner()).toEqual(owners[1]);
    expect(component.selectedCatIds()).toEqual([]);
    expect(component.availableCats()).toEqual(owners[1].currentCats);
  });

  it('keeps a failed returned Owner lookup field-local and the form usable', () => {
    ownerApiService.getOwnerLookup.mockReturnValue(throwError(() => new Error('missing')));
    queryParams = { ownerId: 'missing-owner', catId: 'cat-1' };

    createComponent();

    expect(component.selectedOwner()).toBeNull();
    expect(component.error()).toBeNull();
    expect(fixture.nativeElement.querySelector('form')).not.toBeNull();
    expect(
      fixture.debugElement.query(By.directive(RemoteEntitySelector)).componentInstance.error(),
    ).toBe(component.text().entityLookup.loadFailed);
  });

  it('does not open a vaccine dialog for a late conflict after Owner invalidation', () => {
    const createResponse = new Subject<Stay>();
    stayApiService.createStay.mockReturnValue(createResponse);
    createComponent();
    selectOwner();
    component.selectedCatIds.set(['cat-1']);
    component.startAt.set('2099-01-02T10:00');
    component.endAt.set('2099-01-09T10:00');

    component.submit();

    fixture.debugElement.query(By.directive(RemoteEntitySelector)).componentInstance.clear();
    createResponse.error(new HttpErrorResponse({ status: 409, error: vaccineConflict }));

    expect(component.submitting()).toBe(false);
    expect(matDialog.open).not.toHaveBeenCalled();
    expect(component.error()).toBeNull();
  });

  it('does not continue an old vaccine dialog after clearing and recreating the same basis', () => {
    stayApiService.createStay
      .mockReturnValueOnce(
        throwError(() => new HttpErrorResponse({ status: 409, error: vaccineConflict })),
      )
      .mockReturnValueOnce(of(createdStay));
    createComponent();
    selectOwner();
    component.selectedCatIds.set(['cat-1']);
    component.startAt.set('2099-01-02T10:00');
    component.endAt.set('2099-01-09T10:00');

    component.submit();

    const selector = fixture.debugElement.query(By.directive(RemoteEntitySelector))
      .componentInstance as RemoteEntitySelector<OwnerLookup>;
    selector.clear();
    selector.select(owners[0]);
    component.selectedCatIds.set(['cat-1']);

    dialogClosed.next(true);

    expect(stayApiService.createStay).toHaveBeenCalledTimes(1);
  });

  it('does not create a stay when no cat is selected', () => {
    createComponent();
    selectOwner();
    fixture.detectChanges();

    component.submit();
    fixture.detectChanges();

    expect(stayApiService.createStay).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(fixture.nativeElement.querySelector('.cat-group'));
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain(
      component.text().stays.create.errors.selectAtLeastOneCat,
    );
  });

  it('lets both create actions identify the missing owner with and without a price', async () => {
    createComponent();
    const page = fixture.nativeElement as HTMLElement;
    for (const withPrice of [false, true]) {
      component.setPricingRequested(withPrice);
      fixture.detectChanges();
      await fixture.whenStable();
      const actions = page.querySelectorAll<HTMLButtonElement>('button[type=submit]');
      expect(actions).toHaveLength(2);
      for (const action of actions) {
        expect(action.disabled).toBe(false);
        action.focus();
        action.click();
        fixture.detectChanges();
        expect(document.activeElement).toBe(page.querySelector('app-remote-entity-selector input'));
        expect(page.querySelector('mat-error')?.textContent).toContain(
          component.text().entityLookup.required,
        );
      }
    }
    expect(stayApiService.createStay).not.toHaveBeenCalled();
  });

  it('follows explicit steps, keeps the transfer control in place and returns to a missing field on submit', () => {
    createComponent();
    const page = fixture.nativeElement as HTMLElement;
    const transfer = page.querySelector('.transfer-assistance-control');
    const next = () => {
      page.querySelector<HTMLButtonElement>('app-task-guide footer button:last-child')!.click();
      fixture.detectChanges();
    };
    component.guide.start();
    fixture.detectChanges();
    selectOwner();
    fixture.detectChanges();
    expect(component.guide.step()).toBe('owner');
    next();
    next();
    expect(component.guide.step()).toBe('cats');
    expect(page.querySelector('#cats-error')).not.toBeNull();
    component.onCatToggle('cat-1', true);
    next();
    expect(component.guide.step()).toBe('dates');
    next();
    expect(component.guide.step()).toBe('transfer');
    expect(page.querySelector('.date-transfer-row .cw-task-target')).toBe(transfer);
    expect(page.querySelector('.date-transfer-row app-stay-tip')).toBeNull();
    const assistance = transfer!.querySelector<HTMLInputElement>('input')!;
    assistance.click();
    fixture.detectChanges();
    next();
    expect(component.guide.step()).toBe('transfer');
    expect(page.querySelector('#stay-create-transfer-error')).not.toBeNull();
    assistance.click();
    fixture.detectChanges();
    next();
    next();
    expect(component.guide.step()).toBe('deposit');
    component.depositAmount.set('-1');
    next();
    expect(page.querySelector('#deposit-error')).not.toBeNull();
    component.depositAmount.set('');
    next();
    expect(component.guide.step()).toBe('save');
    component.onEndAtChange('');
    component.submit();
    fixture.detectChanges();
    expect(component.guide.step()).toBe('dates');
    expect(document.activeElement).toBe(
      page.querySelector('app-temporal-picker:has([name=endAt]) [data-part=day]'),
    );
    expect(stayApiService.createStay).not.toHaveBeenCalled();
  });

  it('allows leaving guidance without changing the booking or creating records', () => {
    createComponent();
    component.guide.start();
    selectOwner();
    component.onCatToggle('cat-2', true);
    component.notes.set('Keep the draft');
    fixture.detectChanges();
    expect(component.guide.step()).toBe('owner');
    (fixture.nativeElement.querySelector('.exit-guide') as HTMLButtonElement).click();
    expect(component.guide.step()).toBeNull();
    expect(component.selectedCatIds()).toEqual(['cat-2']);
    expect(component.notes()).toBe('Keep the draft');
    expect(stayApiService.createStay).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('offers the saved stay on its actual arrival day only after confirmation', () => {
    queryParams = { returnUrl: '/calendar?month=2099-07&statuses=0000' };
    createComponent();
    stayApiService.createStay.mockReturnValue(of(createdStay));
    component.guide.start();
    selectOwner();
    component.onCatToggle('cat-1', true);
    component.startAt.set(createdStay.startAt);
    component.endAt.set(createdStay.endAt);
    component.submit();
    expect(stayApiService.createStay).toHaveBeenCalledOnce();
    expect(router.navigate).not.toHaveBeenCalled();
    expect(router.navigateByUrl).not.toHaveBeenCalled();
    dialogClosed.next(true);
    expect(component.guide.saved()).toBe(createdStay.stayId);
    expect(router.navigate).toHaveBeenCalledWith(
      ['/calendar'],
      expect.objectContaining({
        queryParams: expect.objectContaining({
          day: '2099-01-02',
          month: '2099-01',
          statuses: '1111',
        }),
      }),
    );
  });

  it('protects the submitted deposit and lets the operator correct it after a failed save', async () => {
    const pending = new Subject<Stay>();
    stayApiService.createStay.mockReturnValueOnce(pending).mockReturnValueOnce(of(createdStay));
    createComponent();
    selectOwner();
    component.onCatToggle('cat-1', true);
    component.startAt.set('2099-01-02T10:00');
    component.endAt.set('2099-01-09T10:00');
    component.depositAmount.set('15000');
    component.depositDate.set('2099-01-01');
    fixture.detectChanges();
    await fixture.whenStable();

    component.submit();
    fixture.detectChanges();

    const amount = fixture.nativeElement.querySelector(
      '[name="depositAmount"]',
    ) as HTMLInputElement;
    expect(amount.readOnly).toBe(true);
    expect(amount.value).toBe('15000');
    const date = fixture.nativeElement.querySelector('[name="depositDate"]').parentElement;
    expect(date.querySelector('[data-part="day"]').readOnly).toBe(true);
    expect(stayApiService.createStay).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        deposit: { amount: '15000', paymentDate: '2099-01-01', note: null },
      }),
    );

    pending.error(new HttpErrorResponse({ status: 400 }));
    fixture.detectChanges();
    expect(amount.readOnly).toBe(false);
    expect(date.querySelector('[data-part="day"]').readOnly).toBe(false);
    expect(amount.value).toBe('15000');
    amount.value = '18000';
    amount.dispatchEvent(new Event('input'));
    component.submit();
    expect(stayApiService.createStay).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        deposit: { amount: '18000', paymentDate: '2099-01-01', note: null },
      }),
    );
  });

  it.each([
    { demo: false, hasDeposit: false },
    { demo: false, hasDeposit: true },
    { demo: true, hasDeposit: false },
    { demo: true, hasDeposit: true },
  ])(
    'preserves an unconfirmed stay draft for verification (demo: $demo, deposit: $hasDeposit)',
    ({ demo, hasDeposit }) => {
      TestBed.inject(RuntimeConfigService).demoMode.set(demo);
      const pending = new Subject<Stay>();
      stayApiService.createStay.mockReturnValue(pending);
      createComponent();
      selectOwner();
      component.onCatToggle('cat-1', true);
      component.startAt.set('2099-01-02T10:00');
      component.endAt.set('2099-01-09T10:00');
      if (hasDeposit) {
        component.depositAmount.set('15000');
        component.depositDate.set('2099-01-01');
      }
      component.notes.set('Keep this draft');
      component.submit();
      component.endAt.set('2099-01-10T10:00');
      pending.error(new HttpErrorResponse({ status: 502 }));
      fixture.detectChanges();

      expect(component.depositAmount()).toBe(hasDeposit ? '15000' : '');
      if (hasDeposit) expect(component.depositDate()).toBe('2099-01-01');
      expect(component.notes()).toBe('Keep this draft');
      expect(component.unconfirmedStay()).toMatchObject({
        catId: 'cat-1',
        dateFrom: '2099-01-02',
        dateTo: '2099-01-09',
        hasDeposit,
      });
      const link = fixture.nativeElement.querySelector(
        'a[target="_blank"]',
      ) as HTMLAnchorElement | null;
      if (demo) {
        expect(link).toBeNull();
      } else {
        const target = new URL(link!.href);
        expect(target.pathname).toBe('/stays');
        expect(target.hash).toBe('#verify-stay');
        expect(Object.fromEntries(target.searchParams)).toEqual({
          catId: 'cat-1',
          dateFrom: '2099-01-02',
          dateTo: '2099-01-09',
          dateMatchMode: 'RANGE_WITHIN_STAY',
          statusFilter: 'RESERVED,CHECKED_IN,CHECKED_OUT,CANCELLED',
        });
      }
      expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain(
        hasDeposit
          ? component.text().stays.create.errors.depositOutcomeUnknown
          : component.text().stays.create.errors.stayOutcomeUnknown,
      );
      expect(stayApiService.createStay).toHaveBeenCalledOnce();
      expect(router.navigateByUrl).not.toHaveBeenCalled();
    },
  );

  it('shows a definite booking conflict instead of an unconfirmed outcome', () => {
    stayApiService.createStay.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: { code: 'STAY_DATES_OVERLAP', catName: 'Mora' },
          }),
      ),
    );
    createComponent();
    selectOwner();
    component.onCatToggle('cat-1', true);
    component.startAt.set('2099-01-02T10:00');
    component.endAt.set('2099-01-09T10:00');
    component.submit();
    fixture.detectChanges();

    expect(component.unconfirmedStay()).toBeNull();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain(
      component.text().stays.create.errors.bookingConflict('Mora'),
    );
    expect(fixture.nativeElement.querySelector('a[target="_blank"]')).toBeNull();
  });

  it('keeps a direct stay pending across focus and practice return and saves its deposit', () => {
    createComponent();
    stayApiService.createStay.mockReturnValue(of(createdStay));
    selectOwner();
    component.onCatToggle('cat-1', true);
    component.startAt.set('2099-01-02T10:00');
    component.endAt.set('2099-01-09T10:00');
    component.depositAmount.set('50000');
    component.depositDate.set('2099-01-01');
    window.dispatchEvent(new Event('focus'));
    parkBooking()();
    component.submit();

    expect(stayApiService.previewQuote).not.toHaveBeenCalled();

    expect(stayApiService.createStay).toHaveBeenCalledOnce();
    const request = stayApiService.createStay.mock.calls[0][0];
    expect(request).not.toHaveProperty('pricingDecision');
    expect(request).not.toHaveProperty('confirmation');
    expect(request).not.toHaveProperty('quote');
    expect(request.deposit).toEqual({ amount: '50000', paymentDate: '2099-01-01', note: null });
  });

  it.each([false, true])(
    'starts a fresh price after choosing to leave it pending (owner creation detour: %s)',
    (detour) => {
      createComponent();
      selectOwner();
      component.onCatToggle('cat-1', true);
      component.onTransferAssistanceChange(true);
      component.onTransferChange('arrival', true);
      component.onTransferChange('waived', true);
      component.depositAmount.set('15000');
      component.depositDate.set('2099-01-01');

      function togglePrice(): void {
        fixture.nativeElement.querySelector('.pricing-panel > button').click();
        fixture.detectChanges();
      }

      function quotePricing(): StayQuotePricing {
        return fixture.debugElement.query(By.directive(StayQuotePricing)).componentInstance;
      }

      togglePrice();
      quotePricing().useSpecialRate.set(true);
      quotePricing().specialNightlyAmount.set('20000');
      quotePricing().selectLitter('AMOUNT');
      quotePricing().litterAmount.set('10500');
      fixture.detectChanges();
      const decision = {
        agreedAmount: '150000',
        reasonCode: 'OTHER',
        reason: 'One-time price',
      } as const;
      component.price.choose(decision);
      fixture.detectChanges();

      if (detour) {
        visitOwnerCreationAndReturn();
        expect(component.price.decision()).toEqual(decision);
        expect(quotePricing().captureInputs()).toMatchObject({
          useSpecialRate: true,
          specialNightlyAmount: '20000',
          litterMode: 'AMOUNT',
          litterAmount: '10500',
        });
      }

      togglePrice();
      expect(component.price.decision()).toEqual({ agreedAmount: '' });
      expect(component.price.quote()).toBeNull();
      if (detour) visitOwnerCreationAndReturn();

      stayApiService.previewQuote.mockReturnValue(
        of({
          ...refreshedQuote,
          accommodationAmount: '195000',
          transferAmount: '0',
          litterMode: 'OMITTED',
          litterAmount: '0',
          subtotal: '195000',
          total: '195000',
        }),
      );
      togglePrice();
      expect(component.price.decision()).toEqual({ agreedAmount: '195000' });
      expect(quotePricing().captureInputs()).toMatchObject({
        useSpecialRate: false,
        specialNightlyAmount: '',
        litterMode: 'OMITTED',
        litterAmount: '',
      });
      expect(stayApiService.previewQuote).toHaveBeenLastCalledWith({
        startAt: component.startAt(),
        endAt: component.endAt(),
        catCount: 1,
        arrivalTransferRequired: true,
        transferWaived: true,
        litterMode: 'OMITTED',
      });

      stayApiService.createStay.mockReturnValue(of(createdStay));
      component.submit();
      expect(stayApiService.createStay).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          arrivalTransferRequired: true,
          transferWaived: true,
          pricingDecision: { agreedAmount: '195000' },
          deposit: { amount: '15000', paymentDate: '2099-01-01', note: null },
        }),
      );
    },
  );

  it('uses the business day when the first deposit is entered after midnight', async () => {
    const clock = vi.spyOn(TestBed.inject(BusinessTimeService), 'currentLocalDateTime');
    clock.mockReturnValue('2026-12-31T23:59:30');
    createComponent();
    selectOwner();
    component.onCatToggle('cat-1', true);
    fixture.detectChanges();
    await fixture.whenStable();

    clock.mockReturnValue('2027-01-01T00:00:30');
    const amount = fixture.nativeElement.querySelector(
      'input[name="depositAmount"]',
    ) as HTMLInputElement;
    amount.value = '15000';
    amount.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(component.depositDate()).toBe('2027-01-01');

    stayApiService.createStay.mockReturnValue(of(createdStay));
    component.submit();
    expect(stayApiService.createStay).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        deposit: { amount: '15000', paymentDate: '2027-01-01', note: null },
      }),
    );
  });

  it.each(['', '   '])(
    'resets the deposit date on blur with a blank amount %j while preserving it during editing',
    async (blank) => {
      const clock = vi.spyOn(TestBed.inject(BusinessTimeService), 'currentLocalDateTime');
      clock.mockReturnValue('2026-12-24T11:00:00');
      createComponent();
      selectOwner();
      component.onCatToggle('cat-1', true);
      fixture.detectChanges();
      await fixture.whenStable();
      const page = fixture.nativeElement as HTMLElement;
      const amount = page.querySelector<HTMLInputElement>('[name="depositAmount"]')!;
      function enterAmount(value: string): void {
        amount.value = value;
        amount.dispatchEvent(new Event('input'));
        fixture.detectChanges();
        expect(component.depositAmount()).toBe(value);
      }

      enterAmount('15000');
      await fixture.whenStable();
      fixture.detectChanges();
      const depositDate = () => page.querySelector('input[name="depositDate"]')?.parentElement;
      for (const [part, value] of Object.entries({ day: '23', month: '', year: '' })) {
        const segment = depositDate()!.querySelector<HTMLInputElement>(`[data-part="${part}"]`)!;
        segment.value = value;
        segment.dispatchEvent(new Event('input'));
      }
      expect(component.depositDate()).toBe('');

      amount.focus();
      enterAmount(blank);
      expect(depositDate()).toBeUndefined();
      enterAmount('16000');
      await fixture.whenStable();
      fixture.detectChanges();
      expect(component.depositDate()).toBe('');
      expect(depositDate()!.querySelector<HTMLInputElement>('[data-part="day"]')!.value).toBe('23');

      clock.mockReturnValue('2026-12-25T09:00:00');
      enterAmount(blank);
      amount.blur();
      fixture.detectChanges();
      clock.mockReturnValue('2026-12-26T09:00:00');
      enterAmount('17000');
      expect(component.depositDate()).toBe('2026-12-26');

      stayApiService.createStay.mockReturnValue(of(createdStay));
      component.submit();
      expect(stayApiService.createStay).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          deposit: { amount: '17000', paymentDate: '2026-12-26', note: null },
        }),
      );
    },
  );

  it('discards the date when saving an owner detour draft without a deposit', () => {
    const clock = vi.spyOn(TestBed.inject(BusinessTimeService), 'currentLocalDateTime');
    clock.mockReturnValue('2026-12-24T11:00:00');
    createComponent();
    component.depositAmount.set('15000');
    component.depositDate.set('2026-12-22');
    component.depositAmount.set('   ');
    clock.mockReturnValue('2026-12-25T09:00:00');
    visitOwnerCreationAndReturn();

    expect(component.depositAmount()).toBe('');
    component.depositAmount.set('19000');
    expect(component.depositDate()).toBe('2026-12-25');
  });

  it.each([
    { entry: 'cleared', day: '', month: '', year: '', date: '' },
    { entry: 'unfinished', day: '23', month: '', year: '', date: '' },
    { entry: 'complete', day: '23', month: '12', year: '2026', date: '2026-12-23' },
  ])('restores a $entry deposit date after canceling owner creation', async (entry) => {
    createComponent();
    stayApiService.createStay.mockReturnValue(of(createdStay));
    selectOwner();
    component.onCatToggle('cat-1', true);
    component.startAt.set('2099-01-02T10:00');
    component.endAt.set('2099-01-09T10:00');
    component.depositAmount.set('15000');
    fixture.detectChanges();
    await fixture.whenStable();

    function segment(part: string): HTMLInputElement {
      const root = fixture.nativeElement.querySelector('[name="depositDate"]').parentElement;
      return root.querySelector('[data-part="' + part + '"]');
    }

    function enterDate(date: { day: string; month: string; year: string }): void {
      for (const part of ['day', 'month', 'year'] as const) {
        const input = segment(part);
        input.value = date[part];
        input.dispatchEvent(new Event('input'));
      }
    }
    enterDate(entry);
    expect(component.depositDate()).toBe(entry.date);

    visitOwnerCreationAndReturn();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.depositAmount()).toBe('15000');
    const amount = fixture.nativeElement.querySelector(
      'input[name="depositAmount"]',
    ) as HTMLInputElement;
    amount.value = '16000';
    amount.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(component.depositDate()).toBe(entry.date);
    expect(segment('day').value).toBe(entry.day);
    expect(segment('month').value).toBe(entry.month);
    expect(segment('year').value).toBe(entry.year);
    component.submit();

    if (!entry.date) {
      expect(stayApiService.createStay).not.toHaveBeenCalled();
      expect(component.attempted()).toBe('deposit');
      enterDate({ day: '23', month: '12', year: '2026' });
      component.submit();
    }
    expect(stayApiService.createStay).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        deposit: { amount: '16000', paymentDate: '2026-12-23', note: null },
      }),
    );
  });

  it('shows backend validation errors through shared Material error state', () => {
    createComponent();
    stayApiService.createStay.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            error: { endAt: 'must be after startAt' },
            status: 400,
          }),
      ),
    );

    selectOwner();
    component.selectedCatIds.set(['cat-1']);
    component.startAt.set('2099-01-02T10:00');
    component.endAt.set('2099-01-09T10:00');

    component.submit();
    fixture.detectChanges();

    const message = component
      .text()
      .validation.checkField(component.text().stays.create.endDateTime);
    expect(component.error()).toBe(message);
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain(message);
  });

  it('preserves values when an administrator cancels and keeps a later submit normal', () => {
    createComponent();
    stayApiService.createStay
      .mockReturnValueOnce(
        throwError(
          () =>
            new HttpErrorResponse({
              error: vaccineConflict,
              status: 409,
            }),
        ),
      )
      .mockReturnValueOnce(of(createdStay));

    selectOwner();
    component.selectedCatIds.set(['cat-1']);
    component.startAt.set('2099-01-02T10:00');
    component.endAt.set('2099-01-09T10:00');
    component.notes.set('  quiet room  ');

    component.submit();

    expect(matDialog.open).toHaveBeenCalledWith(
      expect.any(Function),
      expect.objectContaining({
        data: {
          violations: vaccineConflict.violations,
          canOverride: true,
        },
      }),
    );

    dialogClosed.next(false);

    expect(stayApiService.createStay).toHaveBeenCalledTimes(1);
    expect(component.selectedCatIds()).toEqual(['cat-1']);
    expect(component.startAt()).toBe('2099-01-02T10:00');
    expect(component.endAt()).toBe('2099-01-09T10:00');
    expect(component.notes()).toBe('  quiet room  ');

    component.submit();

    expect(stayApiService.createStay).toHaveBeenNthCalledWith(2, {
      ownerId: 'owner-1',
      catIds: ['cat-1'],
      startAt: '2099-01-02T10:00',
      endAt: '2099-01-09T10:00',
      notes: 'quiet room',
      overrideVaccineConflicts: false,
    });
  });

  it('retries once with the captured payload when an administrator continues', () => {
    createComponent();
    stayApiService.createStay
      .mockReturnValueOnce(
        throwError(
          () =>
            new HttpErrorResponse({
              error: vaccineConflict,
              status: 409,
            }),
        ),
      )
      .mockReturnValueOnce(of(createdStay));

    selectOwner();
    component.selectedCatIds.set(['cat-1', 'cat-2']);
    component.startAt.set('2099-01-02T10:00');
    component.endAt.set('2099-01-09T10:00');
    component.notes.set('needs quiet room');

    component.submit();
    dialogClosed.next(true);

    expect(stayApiService.createStay).toHaveBeenNthCalledWith(2, {
      ownerId: 'owner-1',
      catIds: ['cat-1', 'cat-2'],
      startAt: '2099-01-02T10:00',
      endAt: '2099-01-09T10:00',
      notes: 'needs quiet room',
      overrideVaccineConflicts: true,
    });
    expect(stayApiService.createStay).toHaveBeenCalledTimes(2);
    expect(router.navigate).toHaveBeenCalledWith(['/stays']);
  });

  it('does not retry for staff even if the dialog produces a continue result', () => {
    authSessionService.hasRole.mockReturnValue(false);
    createComponent();
    stayApiService.createStay.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            error: vaccineConflict,
            status: 409,
          }),
      ),
    );

    selectOwner();
    component.selectedCatIds.set(['cat-1']);
    component.startAt.set('2099-01-02T10:00');
    component.endAt.set('2099-01-09T10:00');

    component.submit();

    expect(matDialog.open).toHaveBeenCalledWith(
      expect.any(Function),
      expect.objectContaining({
        data: {
          violations: vaccineConflict.violations,
          canOverride: false,
        },
      }),
    );

    dialogClosed.next(true);

    expect(stayApiService.createStay).toHaveBeenCalledTimes(1);
  });

  it('uses the generic error path when the administrator override retry fails', () => {
    createComponent();
    stayApiService.createStay
      .mockReturnValueOnce(
        throwError(
          () =>
            new HttpErrorResponse({
              error: vaccineConflict,
              status: 409,
            }),
        ),
      )
      .mockReturnValueOnce(
        throwError(
          () =>
            new HttpErrorResponse({
              error: 'Stay still conflicts',
              status: 409,
            }),
        ),
      )
      .mockReturnValueOnce(of(createdStay));

    selectOwner();
    component.selectedCatIds.set(['cat-1']);
    component.startAt.set('2099-01-02T10:00');
    component.endAt.set('2099-01-09T10:00');

    component.submit();
    dialogClosed.next(true);

    expect(matDialog.open).toHaveBeenCalledTimes(1);
    expect(component.error()).toBe(component.text().stays.create.errors.createFailed);
    expect(component.submitting()).toBe(false);

    component.submit();

    expect(stayApiService.createStay).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({ overrideVaccineConflicts: false }),
    );
  });

  it('uses one guarded cancellation path for both rendered buttons', () => {
    createComponent();
    fixture.detectChanges();
    const cancelButtons = fixture.nativeElement.querySelectorAll(
      '.create-page-actions--header button[type="button"], .create-page-actions--bottom button[type="button"]',
    );
    expect(cancelButtons).toHaveLength(2);
    cancelButtons[0].click();
    expect(router.navigate).toHaveBeenCalledWith(['/stays']);

    router.navigate.mockClear();
    component.submitting.set(true);
    component.cancel();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it.each([false, true])(
    'converts an updated quote after owner and cat registration (adopt suggestion: %s)',
    async (adoptSuggestion) => {
      TestBed.inject(I18nService).language.set('es');
      const flow = TestBed.inject(CreationFlowService);
      const id = arriveFromQuote(originalQuote);
      function arrive(path: string, params: Record<string, string> = {}): void {
        queryParams = { [CREATION_FLOW_QUERY_PARAM]: id, ...params };
        routerEvents.next(
          new NavigationStart(1, path + '?' + new URLSearchParams(queryParams), 'imperative'),
        );
      }
      function returnFrom(path: string, params: Record<string, string>): void {
        arrive(path);
        flow.expectHop(id, path, '/stays/new');
        arrive('/stays/new', params);
        fixture.destroy();
        createComponent();
      }

      expect(component.expectedCatCount()).toBe(2);
      expect(component.price.decision().agreedAmount).toBe('170000');
      component.createRelated('owner', new Event('click', { cancelable: true }));
      returnFrom('/owners/new', { ownerId: 'owner-1' });

      component.onCatToggle('cat-1', true);
      component.createRelated('cat', new Event('click', { cancelable: true }));
      returnFrom('/cats/new', { ownerId: 'owner-1', catId: 'cat-2' });
      fixture.detectChanges();

      expect(component.selectedCatIds()).toEqual(['cat-1', 'cat-2']);
      expect(component.price.decision().agreedAmount).toBe('170000');
      expect(component.price.suggestion()).toBe('180000');
      await fixture.whenStable();
      const useReference = fixture.nativeElement.querySelector(
        'app-first-price-fields button',
      ) as HTMLButtonElement;
      expect(useReference.textContent?.trim()).toBe('Usar $\u00a0180.000');
      if (adoptSuggestion) useReference.click();
      stayApiService.createStay.mockReturnValue(of(createdStay));
      component.submit();

      expect(stayApiService.createStay).toHaveBeenCalledWith(
        expect.objectContaining({
          startAt: originalQuote.request.startAt,
          endAt: originalQuote.request.endAt,
          catIds: ['cat-1', 'cat-2'],
          arrivalTransferRequired: true,
          quote: {
            ...originalQuote.request,
            adjustmentAmount: undefined,
            adjustmentReason: undefined,
          },
          quoteVersion: 'new-version',
          pricingDecision: adoptSuggestion
            ? { agreedAmount: '180000' }
            : { agreedAmount: '170000', reasonCode: 'QUOTE_CARRIED' },
        }),
      );
      expect(router.navigateByUrl).toHaveBeenCalledWith(origin);
    },
  );

  it('rechecks a parked quote, retries a failed return in place and saves the carried amount', async () => {
    TestBed.inject(I18nService).language.set('es');
    const initialPreview = {
      ...originalQuote.preview,
      adjustmentAmount: '0',
      adjustmentReason: null,
      total: '169500',
    };
    stayApiService.previewQuote.mockReturnValue(of(initialPreview));
    arriveFromQuote(originalQuote);
    selectOwner();
    component.onCatToggle('cat-1', true);
    component.onCatToggle('cat-2', true);
    component.notes.set('Call before arriving');
    component.depositAmount.set('31000');
    component.depositDate.set('2099-01-01');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(component.price.request()).toEqual({ agreedAmount: '170000', reasonCode: 'ROUNDING' });

    const inFlight = new Subject<StayQuotePreview>();
    stayApiService.previewQuote.mockReturnValueOnce(inFlight);
    window.dispatchEvent(new Event('focus'));
    fixture.detectChanges();
    expect(inFlight.observed).toBe(true);
    const restore = parkBooking();
    expect(inFlight.observed).toBe(false);
    const readsBeforePractice = stayApiService.previewQuote.mock.calls.length;
    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(new Event('focus'));
    fixture.detectChanges();
    expect(stayApiService.previewQuote).toHaveBeenCalledTimes(readsBeforePractice);

    stayApiService.previewQuote.mockReturnValueOnce(
      throwError(() => new HttpErrorResponse({ status: 503 })),
    );
    restore();
    expect(stayApiService.previewQuote).toHaveBeenCalledTimes(readsBeforePractice + 1);
    component.submit();
    expect(stayApiService.createStay).not.toHaveBeenCalled();
    const retry = fixture.nativeElement.querySelector('[data-quote-field="preview"] button');
    expect(retry).toBeTruthy();
    stayApiService.previewQuote.mockReturnValue(of(refreshedQuote));
    retry.click();
    fixture.detectChanges();
    await fixture.whenStable();
    const useSuggestion = fixture.nativeElement.querySelector('app-first-price-fields button');
    expect(useSuggestion.textContent.trim()).toBe('Usar $\u00a0180.000');
    expect(useSuggestion.disabled).toBe(false);
    stayApiService.createStay.mockReturnValue(of(createdStay));
    component.submit();
    expect(stayApiService.createStay).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        ownerId: 'owner-1',
        catIds: ['cat-1', 'cat-2'],
        notes: 'Call before arriving',
        deposit: { amount: '31000', paymentDate: '2099-01-01', note: null },
        quote: expect.objectContaining({ litterAmount: '10500' }),
        quoteVersion: 'new-version',
        pricingDecision: { agreedAmount: '170000', reasonCode: 'QUOTE_CARRIED' },
      }),
    );
  });

  it('recalculates a carried rounding adjustment after a rate refresh and count change', async () => {
    arriveFromQuote(originalQuote);
    selectOwner();
    component.onCatToggle('cat-1', true);
    component.depositAmount.set('31000');
    component.depositDate.set('2099-01-01');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(component.price.suggestion()).toBe('180000');
    expect(component.price.decision().agreedAmount).toBe('170000');

    const pending = new Subject<StayQuotePreview>();
    stayApiService.previewQuote.mockReturnValueOnce(pending);
    component.updateQuoteCatCount();
    fixture.detectChanges();
    component.submit();
    expect(stayApiService.createStay).not.toHaveBeenCalled();
    pending.next({
      ...refreshedQuote,
      version: 'one-cat',
      accommodationAmount: '90000',
      subtotal: '110500',
      total: '110500',
    });
    pending.complete();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(component.price.suggestion()).toBe('110500');
    expect(component.price.request()).toEqual({ agreedAmount: '111000', reasonCode: 'ROUNDING' });
    expect(component.depositAmount()).toBe('31000');
    stayApiService.createStay.mockReturnValue(of(createdStay));
    component.submit();
    expect(stayApiService.createStay).toHaveBeenCalledWith(
      expect.objectContaining({
        ownerId: 'owner-1',
        catIds: ['cat-1'],
        deposit: { amount: '31000', paymentDate: '2099-01-01', note: null },
        pricingDecision: { agreedAmount: '111000', reasonCode: 'ROUNDING' },
      }),
    );
  });

  it('updates the quoted count explicitly, preserves the draft and submits only the new reference', async () => {
    TestBed.inject(I18nService).language.set('es');
    arriveFromQuote(originalQuote);
    selectOwner();
    component.onCatToggle('cat-1', true);
    component.depositAmount.set('31000');
    component.depositDate.set('2099-01-01');
    component.notes.set('Call before arriving');
    component.price.choose({ agreedAmount: '165000', reasonCode: 'SPECIAL_PRICE' });
    fixture.detectChanges();
    await fixture.whenStable();
    expect(component.price.suggestion()).toBe('180000');
    stayApiService.previewQuote.mockReturnValueOnce(
      of({ ...refreshedQuote, accommodationAmount: '164500', subtotal: '185000', total: '185000' }),
    );
    window.dispatchEvent(new Event('focus'));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(component.price.suggestion()).toBe('185000');
    expect(component.price.decision().agreedAmount).toBe('165000');
    stayApiService.previewQuote.mockReturnValue(
      of({ ...refreshedQuote, accommodationAmount: '164500', subtotal: '185000', total: '185000' }),
    );
    visitOwnerCreationAndReturn();
    await fixture.whenStable();
    expect(component.price.suggestion()).toBe('185000');
    expect(component.price.decision().agreedAmount).toBe('165000');
    stayApiService.previewQuote.mockReturnValue(of(refreshedQuote));

    expect(component.expectedCatCount()).toBe(2);
    component.submit();
    expect(stayApiService.createStay).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('seleccionaste 1');
    const pending = new Subject<StayQuotePreview>();
    stayApiService.previewQuote.mockReturnValueOnce(pending);
    const action = fixture.nativeElement.querySelector(
      '.quote-cat-mismatch button',
    ) as HTMLButtonElement;
    action.click();
    fixture.detectChanges();
    expect(component.expectedCatCount()).toBe(1);
    expect(fixture.nativeElement.textContent).toContain(
      'Revisá en Precio la cotización para 1 gato',
    );
    expect(stayApiService.previewQuote).toHaveBeenLastCalledWith(
      expect.objectContaining({ catCount: 1, litterMode: 'AMOUNT', litterAmount: '10500' }),
    );
    component.submit();
    expect(stayApiService.createStay).not.toHaveBeenCalled();
    pending.next({
      ...refreshedQuote,
      version: 'one-cat',
      accommodationAmount: '90000',
      subtotal: '110500',
      total: '110500',
    });
    pending.complete();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('La cotización es para 1 gato.');
    expect(component.price.decision()).toEqual(
      expect.objectContaining({ agreedAmount: '95500', reasonCode: 'SPECIAL_PRICE' }),
    );

    visitOwnerCreationAndReturn();
    await fixture.whenStable();
    expect(component.expectedCatCount()).toBe(1);
    expect(component.selectedCatIds()).toEqual(['cat-1']);
    expect(component.depositAmount()).toBe('31000');
    expect(component.notes()).toBe('Call before arriving');
    expect(component.price.decision()).toEqual(
      expect.objectContaining({ agreedAmount: '95500', reasonCode: 'SPECIAL_PRICE' }),
    );
    stayApiService.createStay.mockReturnValue(of(createdStay));
    component.submit();
    expect(stayApiService.createStay).toHaveBeenCalledWith(
      expect.objectContaining({
        ownerId: 'owner-1',
        catIds: ['cat-1'],
        deposit: { amount: '31000', paymentDate: '2099-01-01', note: null },
        quote: expect.objectContaining({ catCount: 1, litterAmount: '10500' }),
        pricingDecision: expect.objectContaining({ agreedAmount: '95500' }),
      }),
    );
  });

  it('asks again if another cat is added after accepting a different count', async () => {
    const id = arriveFromQuote(originalQuote);
    selectOwner();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.quote-cat-mismatch button')).toBeNull();
    component.onCatToggle('cat-1', true);
    fixture.detectChanges();
    TestBed.inject(I18nService).language.set('en');
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('.quote-cat-mismatch button')?.textContent,
    ).toContain('Update quote for 1 cat');
    expect(
      fixture.nativeElement.querySelector('[data-practice="quote-carried-cat-count"]'),
    ).toBeTruthy();
    TestBed.inject(I18nService).language.set('es');
    component.updateQuoteCatCount();
    fixture.detectChanges();
    await fixture.whenStable();

    component.createRelated('cat', new Event('click', { cancelable: true }));
    const flow = TestBed.inject(CreationFlowService);
    routerEvents.next(new NavigationStart(2, `/cats/new?creationFlowId=${id}`, 'imperative'));
    flow.expectHop(id, '/cats/new', '/stays/new');
    queryParams = { [CREATION_FLOW_QUERY_PARAM]: id, ownerId: 'owner-1', catId: 'cat-2' };
    routerEvents.next(new NavigationStart(3, `/stays/new?creationFlowId=${id}`, 'imperative'));
    fixture.destroy();
    createComponent();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(component.selectedCatIds()).toEqual(['cat-1', 'cat-2']);
    expect(component.expectedCatCount()).toBe(1);
    expect(
      fixture.nativeElement.querySelector('.quote-cat-mismatch button')?.textContent,
    ).toContain('2 gatos');
    component.submit();
    expect(stayApiService.createStay).not.toHaveBeenCalled();
  });

  it('recalculates after returning from a related record while the new count is calculating', async () => {
    arriveFromQuote(originalQuote);
    selectOwner();
    component.onCatToggle('cat-1', true);
    fixture.detectChanges();
    await fixture.whenStable();
    component.price.choose({ agreedAmount: '165000', reasonCode: 'SPECIAL_PRICE' });
    const pending = new Subject<StayQuotePreview>();
    stayApiService.previewQuote.mockReturnValueOnce(pending);
    component.updateQuoteCatCount();
    fixture.detectChanges();
    expect(pending.observed).toBe(true);
    stayApiService.previewQuote.mockReturnValue(
      of({
        ...refreshedQuote,
        accommodationAmount: '90000',
        subtotal: '110500',
        total: '110500',
      }),
    );
    visitOwnerCreationAndReturn();
    await fixture.whenStable();
    expect(component.expectedCatCount()).toBe(1);
    expect(component.price.decision()).toEqual(
      expect.objectContaining({ agreedAmount: '95500', reasonCode: 'SPECIAL_PRICE' }),
    );
    expect(component.price.quote()?.request.catCount).toBe(1);
  });

  it('preserves the open breakdown and focus during a delayed reference refresh', async () => {
    arriveFromQuote(originalQuote);
    await fixture.whenStable();
    const breakdown = fixture.nativeElement.querySelector('[data-practice="quote-show-breakdown"]');
    breakdown.click();
    fixture.detectChanges();
    breakdown.focus();
    const open = fixture.nativeElement.querySelector('#quote-breakdown');
    const check = new Subject<StayQuotePreview>();
    stayApiService.previewQuote.mockReturnValueOnce(check);

    window.dispatchEvent(new Event('focus'));
    fixture.detectChanges();
    expect(document.activeElement === breakdown).toBe(true);
    expect(fixture.nativeElement.querySelector('#quote-breakdown') === open).toBe(true);
    expect(breakdown.getAttribute('aria-expanded')).toBe('true');
    expect(fixture.nativeElement.querySelector('.quote-summary [role="status"]')).toBeTruthy();
    expect(component.price.request()).toBeNull();

    const notes = fixture.nativeElement.querySelector('textarea[name="notes"]');
    notes.focus();
    check.next(refreshedQuote);
    check.complete();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#quote-breakdown') === open).toBe(true);
    expect(document.activeElement === notes).toBe(true);
    expect(fixture.nativeElement.querySelector('.quote-summary [role="status"]')).toBeNull();
  });

  it('keeps the active price reason editable while replacing an expired period on focus', async () => {
    const period = '2098-12-01';
    const selected = {
      ...refreshedQuote,
      selectedRateEffectiveFrom: period,
      rateOptions: [{ effectiveFrom: period, nightlyRate: '21286', nights: 7 }],
    };
    stayApiService.previewQuote.mockReturnValueOnce(of(selected));
    arriveFromQuote({
      request: { ...originalQuote.request, selectedRateEffectiveFrom: period },
      preview: originalQuote.preview,
    });
    selectOwner();
    component.onCatToggle('cat-1', true);
    component.onCatToggle('cat-2', true);
    component.price.choose({ agreedAmount: '150000', reasonCode: 'OTHER', reason: 'Regular' });
    fixture.detectChanges();
    await fixture.whenStable();
    const reason = fixture.nativeElement.querySelector('[data-price-field="otherReason"]');
    reason.focus();

    const check = new Subject<StayQuotePreview>();
    const replacement = new Subject<StayQuotePreview>();
    stayApiService.previewQuote.mockReturnValueOnce(check).mockReturnValueOnce(replacement);
    window.dispatchEvent(new Event('focus'));
    window.dispatchEvent(new Event('focus'));
    fixture.detectChanges();
    expect(check.observed).toBe(true);
    expect(stayApiService.previewQuote).toHaveBeenCalledTimes(2);
    const rate = fixture.nativeElement.querySelector('[data-quote-field="rate"]');
    expect(rate.value).toBe(period);
    expect(document.activeElement === reason).toBe(true);
    expect(reason.disabled).toBe(false);
    const useSuggestion = fixture.nativeElement.querySelector('app-first-price-fields button');
    expect(useSuggestion.getAttribute('aria-disabled')).toBe('true');
    useSuggestion.click();
    expect(component.price.decision().agreedAmount).toBe('150000');

    check.error(
      new HttpErrorResponse({ status: 409, error: { code: 'STALE_PRICING_CONFIRMATION' } }),
    );
    fixture.detectChanges();
    expect(replacement.observed).toBe(true);
    expect(
      stayApiService.previewQuote.mock.lastCall?.[0].selectedRateEffectiveFrom,
    ).toBeUndefined();
    expect(rate.value).toBe('');
    expect(document.activeElement === reason).toBe(true);
    expect(reason.disabled).toBe(false);
    expect(fixture.nativeElement.querySelector('.quote-summary [role="status"]')).toBeTruthy();
    expect(useSuggestion.getAttribute('aria-disabled')).toBe('true');
    reason.value = 'Regular family price';
    reason.dispatchEvent(new Event('input'));

    replacement.next({ ...refreshedQuote, subtotal: '181500', total: '181500', version: 'latest' });
    replacement.complete();
    fixture.detectChanges();
    expect(document.activeElement === reason).toBe(true);
    expect(component.price.suggestion()).toBe('181500');
    expect(component.price.request()).toEqual({
      agreedAmount: '150000',
      reasonCode: 'OTHER',
      reason: 'Regular family price',
    });
  });

  it('keeps the signed adjustment when adding litter to a converted quote', async () => {
    const request = {
      ...originalQuote.request,
      litterMode: 'OMITTED' as const,
      litterAmount: undefined,
      adjustmentAmount: '-1000',
      adjustmentReason: 'Descuento',
    };
    const preview: StayQuotePreview = {
      ...originalQuote.preview,
      litterMode: 'OMITTED',
      litterAmount: '0',
      adjustmentAmount: '-1000',
      adjustmentReason: 'Descuento',
      subtotal: '159000',
      total: '158000',
    };
    stayApiService.previewQuote.mockImplementation((next: StayQuoteDraft['request']) => {
      const subtotal = 159000n + BigInt(next.litterAmount ?? '0');
      return of({
        ...preview,
        litterMode: next.litterMode,
        litterAmount: next.litterAmount ?? '0',
        adjustmentAmount: next.adjustmentAmount ?? '0',
        adjustmentReason: next.adjustmentReason ?? null,
        subtotal: subtotal.toString(),
        total: (subtotal + BigInt(next.adjustmentAmount ?? '0')).toString(),
      });
    });
    const flowId = arriveFromQuote({ request, preview });
    const priceFields = fixture.debugElement.query(By.directive(StayQuotePricing))
      .componentInstance as StayQuotePricing;
    priceFields.selectLitter('AMOUNT');
    priceFields.litterAmount.set('10500');
    fixture.detectChanges();

    expect(component.price.suggestion()).toBe('169500');
    expect(component.price.request()).toEqual({
      agreedAmount: '168500',
      reasonCode: 'DISCOUNT',
    });
    expect(component.price.quote()?.request.adjustmentAmount).toBeUndefined();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('#quote-custom-total')).toBeNull();
    expect(fixture.nativeElement.querySelector('app-first-price-fields input').value).toBe(
      '168500',
    );

    const departure = component.endAt();
    component.endAt.set('');
    fixture.detectChanges();
    expect(component.price.request()).toBeNull();
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('app-first-price-fields input').disabled).toBe(true);

    component.createRelated('owner', new Event('click', { cancelable: true }));
    const params = new URLSearchParams(queryParams);
    routerEvents.next(new NavigationStart(1, '/owners/new?' + params, 'imperative'));
    TestBed.inject(CreationFlowService).expectHop(flowId, '/owners/new', '/stays/new');
    routerEvents.next(new NavigationStart(2, '/stays/new?' + params, 'imperative'));
    fixture.destroy();
    createComponent();
    component.endAt.set(departure);
    fixture.detectChanges();
    expect(component.price.request()?.agreedAmount).toBe('168500');

    const restored = fixture.debugElement.query(By.directive(StayQuotePricing))
      .componentInstance as StayQuotePricing;
    expect(restored.litterAmount()).toBe('10500');
    restored.selectLitter('OMITTED');
    fixture.detectChanges();
    expect(component.price.request()).toEqual({ agreedAmount: '158000', reasonCode: 'DISCOUNT' });
    stayApiService.previewQuote.mockReturnValue(
      of({
        ...preview,
        accommodationAmount: '159000',
        subtotal: '169000',
        total: '169000',
        adjustmentAmount: '0',
        adjustmentReason: null,
      }),
    );
    restored.refresh();
    fixture.detectChanges();
    expect(component.price.request()).toEqual({
      agreedAmount: '158000',
      reasonCode: 'QUOTE_CARRIED',
    });

    stayApiService.previewQuote.mockReturnValue(
      of({ ...preview, adjustmentAmount: '0', adjustmentReason: null, total: '159000' }),
    );
    restored.refresh();
    fixture.detectChanges();
    expect(component.price.request()).toEqual({ agreedAmount: '158000', reasonCode: 'DISCOUNT' });
  });

  it.each([
    ['header', 'immediate', null],
    ['footer', 'moved on', null],
    ['header', 'waiting', 503],
    ['header', 'before render', 503],
    ['footer', 'waiting', 400],
    ['footer', 'moved on', 503],
  ] as const)('handles %s price feedback (%s, HTTP %s)', (action, outcome, errorStatus) => {
    const delayed = outcome !== 'immediate';
    const movedOn = outcome === 'moved on';
    const failedBeforeRender = outcome === 'before render';
    const priceError = errorStatus === null ? null : new HttpErrorResponse({ status: errorStatus });
    TestBed.inject(I18nService).language.set('es');
    const pending = new Subject<StayQuotePreview>();
    let delayNextEdit = delayed;
    const updated = {
      ...refreshedQuote,
      litterAmount: '20000',
      subtotal: '370000',
      total: '370000',
    };
    stayApiService.previewQuote.mockImplementation((request: StayQuoteDraft['request']) => {
      const litterAmount = request.litterAmount ?? '0';
      if (delayNextEdit && litterAmount === updated.litterAmount) {
        delayNextEdit = false;
        return pending;
      }
      const total = (350000n + BigInt(litterAmount)).toString();
      return of({ ...refreshedQuote, litterAmount, subtotal: total, total });
    });
    stayApiService.createStay.mockReturnValue(of(createdStay));
    createComponent();
    selectOwner();
    component.onCatToggle('cat-1', true);
    component.depositAmount.set('50000');
    component.setPricingRequested(true);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const mode = host.querySelector<HTMLSelectElement>('#quote-litter-mode')!;
    mode.value = 'AMOUNT';
    mode.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    const amount = host.querySelector<HTMLInputElement>('#quote-litter-amount')!;
    amount.value = '10000';
    amount.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    const top = host.querySelector<HTMLButtonElement>('[data-practice="stay-create-save-header"]')!;
    const bottom = host.querySelector<HTMLButtonElement>('#create-stay-submit')!;
    expect(top.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', cancelable: true }))).toBe(
      true,
    );
    amount.value = '20000';
    amount.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    const status = host.querySelector<HTMLElement>(`#${action}-price-submit-status`)!;
    expect(status.textContent).toContain('Primero se actualiza el precio');
    const reveal = vi.fn();
    status.scrollIntoView = reveal;
    const button = action === 'header' ? top : bottom;
    button.dispatchEvent(new Event('pointerdown'));
    amount.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    if (!delayed) expect(component.price.decision().agreedAmount).toBe('370000');
    expect(reveal).not.toHaveBeenCalled();
    button.dispatchEvent(new MouseEvent('click', { detail: 1, cancelable: true }));
    if (failedBeforeRender) pending.error(priceError);
    fixture.detectChanges();
    if (failedBeforeRender) expect(reveal).not.toHaveBeenCalled();
    else {
      expect(reveal).toHaveBeenCalledExactlyOnceWith({
        block: 'nearest',
        inline: 'nearest',
        behavior: 'instant',
      });
    }
    expect(stayApiService.createStay).not.toHaveBeenCalled();

    if (delayed) {
      const notes = host.querySelector<HTMLTextAreaElement>('[name="notes"]')!;
      if (movedOn) {
        notes.focus();
        notes.value = 'Confirmar horario de llegada';
        notes.dispatchEvent(new Event('input', { bubbles: true }));
      }
      if (!failedBeforeRender) {
        if (priceError) pending.error(priceError);
        else pending.next(updated);
        fixture.detectChanges();
      }
      if (movedOn) expect(document.activeElement).toBe(notes);
      expect(reveal).toHaveBeenCalledTimes(failedBeforeRender ? 0 : 1);

      if (errorStatus !== null) {
        const recovery = host.querySelector<HTMLElement>('[data-quote-field="preview"]')!;
        if (!movedOn) expect(document.activeElement).toBe(recovery);
        expect(recovery.textContent).toContain(
          errorStatus === 400 ? 'Revisá los importes' : 'No pudimos calcular la cotización',
        );
        expect(stayApiService.createStay).not.toHaveBeenCalled();
        const retry = recovery.querySelector('button')!;
        expect(retry.textContent).toContain('Volver a calcular');
        retry.click();
        fixture.detectChanges();
        expect(stayApiService.createStay).not.toHaveBeenCalled();
      }
    }

    for (const id of ['header-price-submit-status', 'footer-price-submit-status']) {
      expect(host.querySelector(`#${id}`)?.textContent).toContain('Precio final actualizado');
      expect(host.querySelector(`#${id}`)?.textContent).toContain('370.000');
    }

    bottom.click();
    expect(stayApiService.createStay).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        deposit: expect.objectContaining({ amount: '50000' }),
        quote: expect.objectContaining({ litterAmount: '20000' }),
        pricingDecision: { agreedAmount: '370000' },
      }),
    );
  });

  it('keeps the quoted total and waits for acceptance of a changed litter estimate', () => {
    const request = {
      ...originalQuote.request,
      litterMode: 'ESTIMATE_ACCEPTED' as const,
      litterAmount: undefined,
      litterQuantityKg: '3.5',
    };
    const preview: StayQuotePreview = {
      ...originalQuote.preview,
      litterMode: 'ESTIMATE_ACCEPTED',
      litterEstimate: { quantityKg: '3.5', ratePerKg: '3000', amount: '10500' },
    };
    stayApiService.previewQuote.mockImplementation((next: StayQuoteDraft['request']) => {
      const litterAmount = next.litterMode === 'ESTIMATE_ACCEPTED' ? 21000n : 0n;
      const subtotal = 159000n + litterAmount;
      return of({
        ...preview,
        litterMode: next.litterMode,
        litterAmount: litterAmount.toString(),
        litterEstimate: { quantityKg: '3.5', ratePerKg: '6000', amount: '21000' },
        adjustmentAmount: next.adjustmentAmount ?? '0',
        adjustmentReason: next.adjustmentReason ?? null,
        subtotal: subtotal.toString(),
        total: (subtotal + BigInt(next.adjustmentAmount ?? '0')).toString(),
      });
    });
    arriveFromQuote({ request, preview });
    selectOwner();
    component.onCatToggle('cat-1', true);
    component.onCatToggle('cat-2', true);
    fixture.detectChanges();
    const priceFields = fixture.debugElement.query(By.directive(StayQuotePricing))
      .componentInstance as StayQuotePricing;

    expect(priceFields.litterMode()).toBe('ESTIMATE_PENDING');
    expect(component.price.decision().agreedAmount).toBe('170000');
    component.guide.step.set('price');
    fixture.detectChanges();
    component.moveGuide(1);
    fixture.detectChanges();
    const accept = fixture.nativeElement.querySelector('[data-quote-field="estimate"]');
    expect(component.guide.step()).toBe('price');
    expect(document.activeElement).toBe(accept);
    component.submit();
    fixture.detectChanges();
    expect(document.activeElement).toBe(accept);
    expect(stayApiService.createStay).not.toHaveBeenCalled();

    priceFields.acceptEstimate();
    fixture.detectChanges();
    expect(component.price.quote()?.preview.litterAmount).toBe('21000');
    expect(component.price.decision().agreedAmount).toBe('180500');
    expect(component.price.request()).not.toBeNull();
    component.moveGuide(1);
    expect(component.guide.step()).toBe('deposit');
  });

  it.each([false, true])(
    'keeps the quoted amount when the selected rate expires before saving (new tie: %s)',
    (tie) => {
      const period = '2098-12-01';
      const expired = new HttpErrorResponse({
        status: 409,
        error: { code: 'STALE_PRICING_CONFIRMATION' },
      });
      const selected = {
        ...originalQuote.preview,
        selectedRateEffectiveFrom: period,
        rateOptions: [{ effectiveFrom: period, nightlyRate: '21286', nights: 7 }],
      };
      stayApiService.previewQuote.mockReturnValue(of(selected));
      arriveFromQuote({
        request: { ...originalQuote.request, selectedRateEffectiveFrom: period },
        preview: selected,
      });
      selectOwner();
      component.onCatToggle('cat-1', true);
      component.onCatToggle('cat-2', true);
      fixture.detectChanges();

      stayApiService.createStay
        .mockReturnValueOnce(throwError(() => expired))
        .mockReturnValue(of(createdStay));
      const options = [
        { effectiveFrom: '2099-01-03', nightlyRate: '21000', nights: 3 },
        { effectiveFrom: '2099-01-06', nightlyRate: '24000', nights: 3 },
      ];
      stayApiService.previewQuote.mockReturnValueOnce(throwError(() => expired));
      if (tie) {
        stayApiService.previewQuote.mockReturnValueOnce(
          of({
            ...refreshedQuote,
            rateTie: true,
            rateOptions: options,
            accommodationAmount: null,
            subtotal: null,
            total: null,
          }),
        );
      }
      stayApiService.previewQuote.mockReturnValue(
        of(
          tie
            ? {
                ...refreshedQuote,
                rateTie: true,
                rateOptions: options,
                selectedRateEffectiveFrom: options[0].effectiveFrom,
              }
            : refreshedQuote,
        ),
      );
      component.submit();
      fixture.detectChanges();
      expect(stayApiService.createStay).toHaveBeenCalledTimes(1);
      if (tie) {
        const pricing = fixture.debugElement.query(By.directive(StayQuotePricing))
          .componentInstance as StayQuotePricing;
        expect(pricing.rateChoiceRequired()).toBe(true);
        expect(component.price.request()).toBeNull();
        pricing.selectRate(options[0].effectiveFrom);
        fixture.detectChanges();
      }
      expect(component.price.suggestion()).toBe('180000');
      expect(component.price.quote()?.request.selectedRateEffectiveFrom).toBe(
        tie ? options[0].effectiveFrom : undefined,
      );
      expect(component.price.request()).toEqual({
        agreedAmount: '170000',
        reasonCode: 'QUOTE_CARRIED',
      });
      component.submit();
      expect(stayApiService.createStay).toHaveBeenLastCalledWith(
        expect.objectContaining({
          quoteVersion: 'new-version',
          pricingDecision: component.price.request(),
        }),
      );
    },
  );

  it('restores a special price when an extra is re-added after a temporary negative total', () => {
    arriveFromQuote(originalQuote);
    const price = component.price;
    const withLitter = price.quote()!;
    const withoutLitter: StayQuoteDraft = {
      request: { ...withLitter.request, litterMode: 'OMITTED', litterAmount: undefined },
      preview: {
        ...withLitter.preview,
        litterMode: 'OMITTED',
        litterAmount: '0',
        subtotal: '169500',
        total: '169500',
      },
    };
    const special = { agreedAmount: '10000', reasonCode: 'SPECIAL_PRICE' } as const;
    price.choose(special);
    price.update(withoutLitter);
    expect(price.request()).toBeNull();
    price.update(withLitter);
    expect(price.request()).toEqual(special);
    price.choose({ agreedAmount: '-500' });
    price.update(withoutLitter);
    price.update(withLitter);
    expect(price.request()).toBeNull();
    expect(price.decision().agreedAmount).toBe('-500');
  });

  it('can keep a quoted amount when no current tariff is configured', () => {
    stayApiService.previewQuote.mockReturnValue(
      of({
        ...refreshedQuote,
        nightlyAmount: null,
        accommodationAmount: null,
        subtotal: null,
        total: null,
      }),
    );
    stayApiService.createStay.mockReturnValue(of(createdStay));
    arriveFromQuote(originalQuote);
    selectOwner();
    component.onCatToggle('cat-1', true);
    component.onCatToggle('cat-2', true);
    fixture.detectChanges();

    expect(component.price.suggestion()).toBeNull();
    expect(component.price.request()).not.toBeNull();
    component.submit();
    expect(stayApiService.createStay).toHaveBeenCalledWith(
      expect.objectContaining({
        quoteVersion: 'new-version',
        pricingDecision: { agreedAmount: '170000' },
      }),
    );
  });

  it.each([
    { subtotal: '180000', accommodation: '159500', reasonCode: 'QUOTE_CARRIED' },
    { subtotal: '169500', accommodation: '149000', reasonCode: 'ROUNDING' },
  ])(
    'keeps the quoted amount when a suggestion of $subtotal reappears',
    ({ subtotal, accommodation, reasonCode }) => {
      stayApiService.previewQuote.mockReturnValue(
        of({
          ...refreshedQuote,
          nightlyAmount: null,
          accommodationAmount: null,
          subtotal: null,
          total: null,
        }),
      );
      arriveFromQuote(originalQuote);
      selectOwner();
      component.onCatToggle('cat-1', true);
      component.onCatToggle('cat-2', true);
      fixture.detectChanges();
      expect(component.price.suggestion()).toBeNull();

      stayApiService.previewQuote.mockReturnValue(
        of({
          ...refreshedQuote,
          accommodationAmount: accommodation,
          subtotal,
          total: subtotal,
        }),
      );
      const quotePricing = fixture.debugElement.query(By.directive(StayQuotePricing))
        .componentInstance as StayQuotePricing;
      quotePricing.refresh();
      fixture.detectChanges();

      expect(component.price.suggestion()).toBe(subtotal);
      expect(component.price.request()).toEqual({ agreedAmount: '170000', reasonCode });
      stayApiService.createStay.mockReturnValue(of(createdStay));
      component.submit();
      expect(stayApiService.createStay).toHaveBeenCalledWith(
        expect.objectContaining({ pricingDecision: { agreedAmount: '170000', reasonCode } }),
      );
    },
  );

  it.each([false, true])('returns to the same Stays search and page (save: %s)', (save) => {
    const returnUrl = '/stays?catId=other&page=2&statusFilter=CHECKED_OUT';
    queryParams = { returnUrl };
    createComponent();
    if (save) {
      selectOwner();
      component.onCatToggle('cat-1', true);
      component.startAt.set('2099-01-02T10:00');
      component.endAt.set('2099-01-09T10:00');
      stayApiService.createStay.mockReturnValue(of(createdStay));
      component.submit();
    } else {
      component.cancel();
    }
    expect(router.navigateByUrl).toHaveBeenCalledWith(returnUrl, {
      info: { fromStayCreation: true, createdStayId: save ? createdStay.stayId : undefined },
    });
  });

  it('prefills a direct reservation and cancels back to the calendar with its filters', () => {
    queryParams = { returnUrl: origin, startAt: '2099-01-02', endAt: '2099-01-09T15:30' };
    createComponent();

    expect(component.startAt()).toBe('2099-01-02T10:00');
    expect(component.endAt()).toBe('2099-01-09T15:30');
    expect(component.pricingRequested()).toBe(false);
    component.cancel();
    expect(router.navigateByUrl).toHaveBeenCalledWith(origin);
  });

  describe('return booking practice', () => {
    const scenario = calendarPracticeScenario('2026-12-18');
    const rejected = scenario.conflictingAttempt.booking;
    const corrected = scenario.returnVisit.booking;
    const ana: OwnerLookup = {
      id: 'practice-ana',
      fullName: 'Ana Ruiz',
      currentCats: [{ id: 'ana-luna', name: 'Luna' }],
    };
    const laura: OwnerLookup = {
      id: 'practice-laura',
      fullName: 'Laura Vega',
      currentCats: [{ id: 'laura-luna', name: 'Luna' }],
    };

    function openPractice(pending: StayReturnPractice['run']['pending']): void {
      ownerApiService.getOwnerLookup.mockReturnValue(of(ana));
      ownerApiService.searchOwners.mockReturnValue(
        of({ items: [ana, laura], page: 0, pageSize: 5, totalElements: 2 }),
      );
      createComponent({
        ownerId: ana.id,
        catId: 'ana-luna',
        run: { accountId: 'admin', scope: 'calendar', pending, scenario },
      });
    }

    function typeOwnerSearch(value: string): void {
      const input = (fixture.nativeElement as HTMLElement).querySelector(
        'app-remote-entity-selector input',
      ) as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }

    it.each(['Luna', 'lun', 'Ana Ruiz', 'ruiz'])(
      'accepts the same returning family after searching for %s',
      (query) => {
        openPractice('find-returning-family');
        typeOwnerSearch(query);
        selectOwner(ana);
        fixture.detectChanges();
        expect(component.selectedOwnerId()).toBe(ana.id);
        expect(component.practiceCatsLocked()).toBe(false);
        expect(component.selectedCatIds()).toEqual([]);
        expect(component.practiceDatesLocked()).toBe(true);
      },
    );

    it('keeps an incorrect choice visible and requires the intended family and cat before booking', async () => {
      queryParams = {
        ownerId: 'owner-1',
        catId: 'cat-1',
        startAt: rejected.startAt,
        endAt: rejected.endAt,
      };
      openPractice('find-returning-family');
      const pending = vi.fn();
      const saved = vi.fn();
      component.pending.subscribe(pending);
      component.practiceSaved.subscribe(saved);
      expect(ownerApiService.getOwnerLookup).not.toHaveBeenCalled();
      expect(component.startAt()).toBe('');

      typeOwnerSearch('  lu Na ');
      await vi.waitFor(() => expect(ownerApiService.searchOwners).toHaveBeenCalledWith('Luna', 0));
      selectOwner(laura);
      fixture.detectChanges();
      const lookup = (fixture.nativeElement as HTMLElement).querySelector(
        'app-remote-entity-selector',
      )!;
      expect(lookup.querySelector('input')!.value).toContain(laura.fullName);
      expect(component.selectedOwner()).toEqual(laura);
      expect(component.practiceOwnerLocked()).toBe(false);
      expect(component.practiceCatsLocked()).toBe(true);
      component.onCatToggle('laura-luna', true);
      expect(component.selectedCatIds()).toEqual([]);
      expect(pending).not.toHaveBeenCalled();
      lookup.querySelector('button')!.click();
      expect(component.selectedOwner()).toBeNull();
      typeOwnerSearch('Ana Ruiz');
      selectOwner(ana);
      expect(component.selectedOwner()).toEqual(ana);
      expect(component.selectedCatIds()).toEqual([]);
      expect(pending).not.toHaveBeenCalled();
      fixture.detectChanges();
      (fixture.nativeElement as HTMLElement)
        .querySelector<HTMLInputElement>('.cat-group input')!
        .click();
      expect(pending).toHaveBeenCalledWith('try-overlapping-dates');

      component.onStartAtChange(rejected.startAt);
      component.onEndAtChange(corrected.endAt);
      component.submit();
      expect(stayApiService.createStay).not.toHaveBeenCalled();
      component.onEndAtChange(rejected.endAt);
      const response = new Subject<Stay>();
      stayApiService.createStay.mockReturnValueOnce(response);
      component.submit();
      expect(pending).toHaveBeenCalledTimes(1);
      expect(stayApiService.createStay).toHaveBeenCalledWith({
        ownerId: ana.id,
        catIds: ['ana-luna'],
        startAt: rejected.startAt,
        endAt: rejected.endAt,
        notes: null,
        overrideVaccineConflicts: false,
        pricingDecision: { pricePending: true },
      });
      response.error(
        new HttpErrorResponse({
          status: 409,
          error: { code: 'STAY_DATES_OVERLAP', catName: 'Luna' },
        }),
      );
      expect(pending).toHaveBeenLastCalledWith('correct-dates');
      expect(component.error()).toBe(
        TestBed.inject(I18nService).text().stays.create.errors.bookingConflict('Luna'),
      );
      expect(component.selectedCatIds()).toEqual(['ana-luna']);
      expect(component.startAt()).toBe(rejected.startAt);
      expect(component.endAt()).toBe(rejected.endAt);
      component.onStartAtChange(`${corrected.startAt}:00`);
      component.submit();
      expect(stayApiService.createStay).toHaveBeenCalledTimes(1);
      component.onEndAtChange(corrected.endAt);

      const booked = {
        ...createdStay,
        ownerId: ana.id,
        catIds: ['ana-luna'],
        startAt: `${corrected.startAt}:00`,
        endAt: corrected.endAt,
        pricePending: true,
      };
      stayApiService.createStay.mockReturnValueOnce(of(booked));
      component.submit();
      expect(saved).toHaveBeenCalledWith(booked);
      expect(stayApiService.createStay).toHaveBeenLastCalledWith(
        expect.objectContaining({
          startAt: corrected.startAt,
          endAt: corrected.endAt,
          pricingDecision: { pricePending: true },
        }),
      );
      expect(router.navigate).not.toHaveBeenCalled();
      expect(router.navigateByUrl).not.toHaveBeenCalled();
      expect(matDialog.open).not.toHaveBeenCalled();
    });

    it.each(['try-overlapping-dates', 'correct-dates'] as const)(
      'recovers %s by resolving the practice family while requiring both dates',
      (task) => {
        openPractice(task);
        expect(ownerApiService.getOwnerLookup).toHaveBeenCalledExactlyOnceWith(ana.id);
        expect(component.selectedOwner()).toBe(ana);
        expect(component.selectedCatIds()).toEqual(['ana-luna']);
        const dates = task === 'correct-dates' ? corrected : rejected;
        component.onStartAtChange(dates.startAt);
        component.submit();
        expect(stayApiService.createStay).not.toHaveBeenCalled();

        const pending = vi.fn();
        component.pending.subscribe(pending);
        component.onEndAtChange(dates.endAt);
        stayApiService.createStay.mockReturnValueOnce(
          throwError(
            () => new HttpErrorResponse({ status: 409, error: { code: 'OTHER_CONFLICT' } }),
          ),
        );
        component.submit();
        expect(stayApiService.createStay).toHaveBeenCalledTimes(1);
        expect(pending).not.toHaveBeenCalled();
        expect(component.error()).toBeTruthy();
      },
    );
  });
});
