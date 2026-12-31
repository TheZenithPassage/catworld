import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { MatAutocompleteHarness } from '@angular/material/autocomplete/testing';
import { MatButtonHarness } from '@angular/material/button/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { EMPTY, of, Subject, Subscription, throwError } from 'rxjs';
import { vi } from 'vitest';

import { AuthSessionService } from '../../core/auth/auth-session.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { PracticeAccess } from '../../core/practice/practice-access';
import {
  CatProfileOptions,
  CatProfileOptionsService,
} from '../../shared/cat-profile-options/cat-profile-options.service';
import { EntityDetailDialogService } from '../../shared/entity-detail/entity-detail-dialog.service';
import { CatIntakeApi } from './cat-intake-api';
import { CatIntakeReviewDetail } from './cat-intake-models';
import { CatIntakeReview } from './cat-intake-review';

@Component({ template: '' })
class PreparationPage {}

describe('CatIntakeReview', () => {
  const item = {
    id: 'proposal-1',
    ownerId: 'owner-1',
    ownerName: 'Ana Example',
    catId: 'cat-1',
    catName: 'Milo',
    submittedAt: '2026-11-12T10:00:00Z',
  };
  const conflicting: CatIntakeReviewDetail = {
    ...item,
    current: { name: 'Milo', color: 'Black', foodBrand: 'Current Food' },
    proposed: { color: 'Gray', foodBrand: 'Proposed Food' },
    conflictFields: ['color'],
    unansweredRequestedFields: [],
    photos: [{ id: 'photo-1' }],
    catUpdatedAt: '2026-11-12T10:15:00Z',
    revision: 3,
  };
  let fixture: ComponentFixture<CatIntakeReview>;
  const api = {
    listReview: vi.fn(),
    getReview: vi.fn(),
    getReviewPhoto: vi.fn(),
    approve: vi.fn(),
    dismiss: vi.fn(),
  };
  const initialCatalog: CatProfileOptions = {
    breed: [],
    coat: [],
    color: [],
    foodBrand: [
      { id: 'brand-1', name: 'Proposed Food' },
      { id: 'brand-2', name: 'Current Food' },
    ],
    litterDetail: [{ id: 'pine', name: 'Pine pellets' }],
    lastInternalDewormerName: [],
    lastExternalDewormerName: [],
  };
  const initialVarieties = [
    { id: 'variety-1', brandId: 'brand-1', name: 'Chicken' },
    { id: 'variety-2', brandId: 'brand-2', name: 'Turkey' },
  ];
  const catalog = signal(initialCatalog);
  const varieties = signal(initialVarieties);
  const details = { open: vi.fn(() => EMPTY) };
  const publish = vi.fn();
  const sessionLocked = signal(false);
  const sessionResumed = new Subject<void>();
  const practice = {
    current: 'ordinary' as PracticeAccess['current'],
    active: () => practice.current !== 'ordinary',
    enabled: () => false,
  };
  const refreshOptions = vi.fn<CatProfileOptionsService['refreshOptions']>();
  const refreshVarieties = vi.fn<CatProfileOptionsService['refreshVarieties']>();

  beforeEach(async () => {
    vi.resetAllMocks();
    sessionLocked.set(false);
    practice.current = 'ordinary';
    catalog.set(initialCatalog);
    varieties.set(initialVarieties);
    const refresh: CatProfileOptionsService['refreshOptions'] = (onResult) => {
      onResult?.(true);
      return Subscription.EMPTY;
    };
    refreshOptions.mockImplementation(refresh);
    refreshVarieties.mockImplementation(refresh);
    api.listReview.mockReturnValue(of([item]));
    api.getReview.mockReturnValue(of(conflicting));
    api.getReviewPhoto.mockReturnValue(of(new Blob()));
    vi.stubGlobal(
      'URL',
      class extends URL {
        static override createObjectURL = vi.fn(() => 'blob:http://localhost/photo');
        static override revokeObjectURL = vi.fn();
      },
    );
    await TestBed.configureTestingModule({
      imports: [CatIntakeReview],
      providers: [
        provideNoopAnimations(),
        provideRouter([
          { path: 'cat-intake', component: CatIntakeReview },
          { path: 'calendar', component: CatIntakeReview },
          { path: 'operations/arrivals', component: PreparationPage },
        ]),
        { provide: CatIntakeApi, useValue: api },
        {
          provide: CatProfileOptionsService,
          useValue: {
            load: vi.fn(),
            loadVarieties: vi.fn(),
            refreshOptions,
            refreshVarieties,
            catalog,
            varieties,
            publish,
          },
        },
        {
          provide: AuthSessionService,
          useValue: { hasRole: () => true, idle: { locked: sessionLocked }, sessionResumed },
        },
        { provide: PracticeAccess, useValue: practice },
        { provide: EntityDetailDialogService, useValue: details },
      ],
    }).compileComponents();
    TestBed.inject(I18nService).language.set('es');
    fixture = TestBed.createComponent(CatIntakeReview);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    vi.unstubAllGlobals();
  });

  function returnToTab(): void {
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    window.dispatchEvent(new Event('blur'));
    document.dispatchEvent(new Event('visibilitychange'));
    visibility.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('focus'));
    visibility.mockRestore();
  }

  it.each([false, true])(
    'checks an empty queue on return without extending the session (locked: %s)',
    (locked) => {
      const page = fixture.componentInstance;
      const root = fixture.nativeElement as HTMLElement;
      api.listReview.mockReturnValue(of([]));
      page.loadPending();
      fixture.detectChanges();
      expect(root.textContent).toContain(page.copy().empty);
      const heading = root.querySelector('h3')!;
      heading.focus();

      api.listReview.mockClear();
      api.listReview.mockReturnValue(of([item]));
      sessionLocked.set(locked);
      returnToTab();
      if (locked) {
        expect(api.listReview).not.toHaveBeenCalled();
        sessionLocked.set(false);
        const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
        sessionResumed.next();
        visibility.mockRestore();
      }
      fixture.detectChanges();

      expect(api.listReview).toHaveBeenCalledExactlyOnceWith(true);
      expect(root.querySelector('[data-review-item]')?.textContent).toContain(item.catName);
      expect(document.activeElement).toBe(heading);
    },
  );

  it.each(['initial', 'passive'])(
    'replaces a slow %s list read when a new form arrives between visits',
    (kind) => {
      const page = fixture.componentInstance;
      const earlier = new Subject<(typeof item)[]>();
      api.listReview.mockClear();
      api.listReview.mockReturnValueOnce(earlier).mockReturnValueOnce(of([item]));
      if (kind === 'initial') page.loadPending();
      else returnToTab();
      expect(earlier.observed).toBe(true);

      returnToTab();
      expect(earlier.observed).toBe(false);
      earlier.next([]);
      fixture.detectChanges();

      expect(api.listReview).toHaveBeenCalledTimes(2);
      expect(api.listReview).toHaveBeenLastCalledWith(true);
      expect(page.loading()).toBe(false);
      expect(page.pending()).toEqual([item]);
    },
  );

  it('keeps previous results during a failed refresh and recovers focus when a proposal disappears', async () => {
    const root = fixture.nativeElement as HTMLElement;
    const proposal = (id: string) =>
      root.querySelector<HTMLButtonElement>(`[data-review-item="${id}"]`)!;
    const first = proposal(item.id);
    const response = new Subject<(typeof item)[]>();
    api.listReview.mockReturnValue(response);
    first.focus();
    returnToTab();
    fixture.detectChanges();
    expect(document.activeElement).toBe(first);
    expect(proposal(item.id)).toBe(first);

    response.error(new HttpErrorResponse({ status: 503 }));
    fixture.detectChanges();
    expect(root.querySelector('[role="alert"]')?.textContent).toContain(
      fixture.componentInstance.copy().refreshFailed,
    );
    expect(document.activeElement).toBe(first);
    expect(proposal(item.id)).toBe(first);

    const next = { ...item, id: 'proposal-2', catName: 'Nube' };
    api.listReview.mockReturnValue(of([next]));
    returnToTab();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(root.querySelector('[role="alert"]')).toBeNull();
    expect(document.activeElement).toBe(proposal(next.id));
  });

  it('does not refresh the practice queue on a foreground return', () => {
    practice.current = { handle: 'practice', accountId: 'operator' };
    api.listReview.mockClear();

    returnToTab();

    expect(api.listReview).not.toHaveBeenCalled();
    expect(fixture.componentInstance.pending()).toEqual([item]);
  });

  it('opens a linked proposal directly and clears the link when returning to the queue', async () => {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/cat-intake?reviewId=proposal-1', CatIntakeReview);

    expect(page.detail()?.id).toBe('proposal-1');
    expect(harness.routeNativeElement?.textContent).toContain('Proposed Food');
    expect(harness.routeNativeElement?.querySelector('[name="foodBrand"]')).toBeNull();
    const back = await TestbedHarnessEnvironment.loader(harness.fixture).getHarness(
      MatButtonHarness.with({ text: 'Volver a pendientes' }),
    );
    await back.click();
    await harness.fixture.whenStable();

    expect(TestBed.inject(Router).url).toBe('/cat-intake');
    expect(page.selectedId()).toBeNull();
  });

  it('returns keyboard focus to the same cat or the next proposal for its family', async () => {
    const root = fixture.nativeElement as HTMLElement;
    const sibling = { ...item, id: 'proposal-2', catId: 'cat-2', catName: 'Nube' };
    const otherFamily = { ...item, id: 'proposal-3', ownerId: 'owner-2', catId: 'cat-3' };
    const list = [otherFamily, item, sibling];
    api.listReview.mockReturnValue(of(list));
    api.getReview.mockReturnValue(
      of({ ...conflicting, proposed: { color: 'Gray' }, conflictFields: [], photos: [] }),
    );
    fixture.componentInstance.loadPending();
    fixture.detectChanges();

    const proposal = (id: string) =>
      root.querySelector<HTMLButtonElement>(`[data-review-item="${id}"]`)!;
    const open = async () => {
      proposal(item.id).focus();
      proposal(item.id).click();
      fixture.detectChanges();
      await fixture.whenStable();
    };

    await open();
    expect(document.activeElement?.textContent?.trim()).toBe(item.catName);
    root.querySelector<HTMLButtonElement>('.review-page > button')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(document.activeElement).toBe(proposal(item.id));

    await open();
    const remaining = new Subject<typeof list>();
    api.listReview.mockReturnValue(remaining);
    api.approve.mockReturnValue(of(undefined));
    root.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    fixture.detectChanges();
    remaining.next([otherFamily, sibling]);
    remaining.complete();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(document.activeElement).toBe(proposal(sibling.id));
  });

  it('returns to the same calendar selection after approving the linked cat', async () => {
    api.getReview.mockReturnValue(of({ ...conflicting, conflictFields: [] }));
    api.approve.mockReturnValue(of(undefined));
    const calendarUrl = '/calendar?month=2026-12&day=2026-12-10&status=CONFIRMED';
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(
      `/cat-intake?reviewId=${item.id}&returnUrl=${encodeURIComponent(calendarUrl)}`,
      CatIntakeReview,
    );

    harness.routeNativeElement?.querySelector<HTMLButtonElement>('button[type=submit]')?.click();
    await harness.fixture.whenStable();

    expect(api.approve).toHaveBeenCalledWith(item.id, expect.any(Object));
    expect(TestBed.inject(Router).url).toBe(calendarUrl);
  });

  it.each([false, true])(
    'returns a review from preparation to its calendar origin (lost response: %s)',
    async (lost) => {
      api.getReview.mockReturnValue(of({ ...conflicting, conflictFields: [] }));
      api.approve.mockReturnValue(
        lost ? throwError(() => new HttpErrorResponse({ status: 0 })) : of(undefined),
      );
      const calendarUrl = '/calendar?month=2026-12&day=2026-12-10&status=CONFIRMED';
      const params = new URLSearchParams({
        reviewId: item.id,
        preparationStayId: 'stay-1',
        returnUrl: calendarUrl,
      });
      const router = TestBed.inject(Router);
      const navigate = vi.spyOn(router, 'navigate');
      const harness = await RouterTestingHarness.create();
      const review = await harness.navigateByUrl('/cat-intake?' + params, CatIntakeReview);

      expect(review.backLabel()).toBe(review.copy().backPreparation);
      harness.routeNativeElement
        ?.querySelector<HTMLButtonElement>('button[type="submit"]')
        ?.click();
      await harness.fixture.whenStable();
      if (lost) {
        api.getReview.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
        harness.routeNativeElement
          ?.querySelector<HTMLButtonElement>('[data-check-decision]')
          ?.click();
        await harness.fixture.whenStable();
      }

      expect(navigate).toHaveBeenCalledWith(['/operations/arrivals'], {
        queryParams: { returnUrl: calendarUrl },
        info: {
          preparationReview: {
            stayId: 'stay-1',
            reviewId: item.id,
            catName: item.catName,
            notice: lost ? 'unavailable' : 'approved',
          },
        },
        replaceUrl: true,
      });
      const destination = new URL(router.url, location.origin);
      expect(destination.pathname).toBe('/operations/arrivals');
      expect(destination.searchParams.get('returnUrl')).toBe(calendarUrl);
      expect(api.approve).toHaveBeenCalledOnce();
    },
  );

  it('approves a plain comparison without opening the adjustment controls', () => {
    api.getReview.mockReturnValue(
      of({
        ...conflicting,
        proposed: { ...conflicting.proposed, lastRabiesDate: '2026-10-01' },
        conflictFields: [],
      }),
    );
    api.approve.mockReturnValue(of(undefined));
    fixture.nativeElement.querySelector('[data-review-item]').click();
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.proof-thumbnail img')).not.toBeNull();
    expect(root.querySelector('.proofs dl')).toBeNull();
    expect(root.querySelector('.field-grid')?.textContent?.match(/2026/g)).toHaveLength(1);
    expect(root.querySelector('fieldset input, fieldset select, fieldset textarea')).toBeNull();
    const approve = root.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(approve.textContent).toContain('Aprobar cambios');
    approve.click();

    expect(api.approve).toHaveBeenCalledWith(item.id, {
      fields: { color: 'Gray', foodBrand: 'Proposed Food', lastRabiesDate: '2026-10-01' },
      photoIds: ['photo-1'],
      expectedCatUpdatedAt: conflicting.catUpdatedAt,
      expectedReviewRevision: 3,
    });
  });

  it('opens adjustments from the direct approval warning without losing the draft', async () => {
    api.getReview.mockReturnValue(
      of({ ...conflicting, proposed: { breed: 'Unlisted breed' }, conflictFields: [] }),
    );
    api.approve.mockReturnValueOnce(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: {
              code: 'CAT_CATALOG_TEXT_CONFIRMATION_REQUIRED',
              fields: { breed: 'Unlisted breed' },
            },
          }),
      ),
    );
    const root = fixture.nativeElement as HTMLElement;
    root.querySelector<HTMLButtonElement>('[data-review-item]')!.click();
    fixture.detectChanges();

    root.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    await fixture.whenStable();
    const dialog = document.querySelector('mat-dialog-container')!;
    expect(dialog.textContent).toContain('Unlisted breed');
    expect(api.approve).toHaveBeenCalledTimes(1);
    dialog.querySelector<HTMLButtonElement>('mat-dialog-actions button:first-child')!.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(root.querySelector<HTMLInputElement>('[name="breed"]')?.value).toBe('Unlisted breed');
    expect(root.querySelector<HTMLInputElement>('[name="photo-photo-1"]')?.checked).toBe(true);
    expect(api.getReview).toHaveBeenCalledTimes(1);
    expect(api.approve).toHaveBeenCalledTimes(1);
  });

  it('shows unanswered requests outside the editable fields and simplifies a single change', () => {
    api.getReview.mockReturnValue(
      of({
        ...conflicting,
        current: { name: 'Milo' },
        proposed: { foodBrand: 'Proposed Food' },
        unansweredRequestedFields: [
          'litterBrand',
          'lastRabiesDate',
          'lastTripleFelineDate',
          'vaccineEvidence',
        ],
        conflictFields: [],
        photos: [],
      }),
    );
    api.approve.mockReturnValue(of(undefined));
    fixture.nativeElement.querySelector('[data-review-item]').click();
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const pending = root.querySelector('.unanswered-requests')!;
    expect(pending.textContent).toMatch(/Piedritas.*Antirrábica.*Triple felina.*Comprobante/i);
    expect(pending.closest('form')).toBeNull();
    adjust();
    expect(root.querySelector('[name="decision-foodBrand"]')).toBeNull();
    const brand = root.querySelector<HTMLInputElement>('[name="foodBrand"]')!;
    brand.value = 'Corrected Food';
    brand.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    expect(api.approve).toHaveBeenCalledWith(
      item.id,
      expect.objectContaining({ fields: { foodBrand: 'Corrected Food' } }),
    );
  });

  it('can omit a missing value in a partial approval and requires the variety brand when linked', () => {
    api.getReview.mockReturnValue(
      of({
        ...conflicting,
        current: { foodBrand: 'Current Food' },
        proposed: { foodBrand: 'Proposed Food', foodDetail: 'Chicken', color: 'Gray' },
        proposedFoodDetailBrand: 'Proposed Food',
        conflictFields: [],
        photos: [],
      }),
    );
    api.approve.mockReturnValue(of(undefined));
    fixture.nativeElement.querySelector('[data-review-item]').click();
    fixture.detectChanges();
    adjust();
    const root = fixture.nativeElement as HTMLElement;
    const decide = (key: string) => {
      const select = root.querySelector<HTMLSelectElement>('[name="decision-' + key + '"]')!;
      select.value = 'keep';
      select.dispatchEvent(new Event('change'));
      fixture.detectChanges();
    };
    expect(
      root.querySelector('[name="decision-color"] option[value="keep"]')?.textContent,
    ).toContain('Omitir este dato');
    decide('foodBrand');
    const approve = root.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(root.querySelector<HTMLSelectElement>('[name="decision-foodDetail"]')?.value).toBe(
      'keep',
    );
    expect(approve.disabled).toBe(false);
    changeControl('decision-foodDetail', 'apply');
    expect(approve.disabled).toBe(true);
    expect(root.textContent).toContain('Para aplicar la variedad del alimento');
    decide('foodDetail');
    expect(approve.disabled).toBe(false);
    const variety = root.querySelector('[aria-label="Variedad del alimento"]')!;
    expect(variety.querySelector('.field-decision')?.textContent).toContain('Sin dato registrado');
    const varietyChoice = root.querySelector<HTMLSelectElement>('[name="decision-foodDetail"]')!;
    varietyChoice.value = 'apply';
    varietyChoice.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(approve.disabled).toBe(true);
    decide('foodDetail');
    approve.click();
    expect(api.approve).toHaveBeenCalledWith(
      item.id,
      expect.objectContaining({ fields: { color: 'Gray' } }),
    );
  });

  it('leaves a proposal pending on back and requires confirmation to dismiss', async () => {
    api.dismiss.mockReturnValue(of(undefined));
    fixture.nativeElement.querySelector('[data-review-item]').click();
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const actions = root.querySelector('.review-actions')!;
    const back = [...actions.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Volver a pendientes',
    );
    expect(back).toBeDefined();
    back!.click();
    fixture.detectChanges();
    expect(api.dismiss).not.toHaveBeenCalled();

    root.querySelector<HTMLButtonElement>('[data-review-item]')!.click();
    fixture.detectChanges();
    const dismissTrigger = () => root.querySelector<HTMLButtonElement>('[data-dismiss-review]')!;
    dismissTrigger().focus();
    dismissTrigger().click();
    fixture.detectChanges();
    await fixture.whenStable();
    const confirmation = root.querySelector('.dismiss-confirmation')!;
    const continueReview = [...confirmation.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Seguir revisando',
    )!;
    expect(document.activeElement).toBe(continueReview);
    continueReview.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(document.activeElement).toBe(dismissTrigger());
    expect(api.dismiss).not.toHaveBeenCalled();

    dismissTrigger().click();
    fixture.detectChanges();
    expect(api.dismiss).not.toHaveBeenCalled();
    root.querySelector<HTMLButtonElement>('[data-confirm-dismiss]')!.click();

    expect(api.approve).not.toHaveBeenCalled();
    expect(api.dismiss).toHaveBeenCalledWith(item.id, {
      expectedCatUpdatedAt: conflicting.catUpdatedAt,
      expectedReviewRevision: 3,
    });
    expect(fixture.componentInstance.notice()).toBe('dismissed');
  });

  it('can replace a linked variety with a catalog choice for the retained brand', async () => {
    api.getReview.mockReturnValue(
      of({
        ...conflicting,
        current: { foodBrand: 'Current Food' },
        currentFoodBrandId: 'brand-2',
        proposed: { foodBrand: 'Proposed Food', foodDetail: 'Chicken' },
        proposedFoodDetailBrand: 'Proposed Food',
        conflictFields: [],
        photos: [],
      }),
    );
    api.approve.mockReturnValue(of(undefined));
    const root = fixture.nativeElement as HTMLElement;
    root.querySelector<HTMLButtonElement>('[data-review-item]')!.click();
    fixture.detectChanges();
    adjust();

    const brand = root.querySelector<HTMLSelectElement>('[name="decision-foodBrand"]')!;
    brand.value = 'keep';
    brand.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    const approve = root.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(approve.disabled).toBe(true);
    const chooseTurkey = async () => {
      changeControl('decision-foodDetail', 'apply');
      await chooseCatalog('foodDetail', 'Turkey');
    };
    await chooseTurkey();
    fixture.detectChanges();
    expect(fixture.componentInstance.catalogSelection().foodDetail).toBe('variety-2');
    brand.value = 'apply';
    brand.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    await fixture.whenStable();
    expect(root.querySelector('[name="foodDetail"]')).toBeNull();
    expect(fixture.componentInstance.selectedFields().foodDetail).toBeUndefined();
    expect(root.querySelector('[aria-label="Variedad del alimento"]')?.textContent).toContain(
      'Chicken',
    );
    brand.value = 'keep';
    brand.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(approve.disabled).toBe(true);
    await chooseTurkey();
    fixture.detectChanges();

    expect(root.querySelector<HTMLInputElement>('[name="foodDetail"]')?.value).toBe('Turkey');
    expect(approve.disabled).toBe(false);
    approve.click();
    expect(api.approve).toHaveBeenCalledWith(
      item.id,
      expect.objectContaining({ fields: { foodDetail: 'Turkey' }, foodVarietyId: 'variety-2' }),
    );
  });

  it('confirms different variety text when approving it for another brand', async () => {
    api.getReview.mockReturnValue(
      of({
        ...conflicting,
        current: { foodBrand: 'Current Food', foodDetail: 'Turkey' },
        currentFoodBrandId: 'brand-2',
        proposed: { foodBrand: 'Proposed Food', foodDetail: 'Chicken Adult', breed: 'Mixed breed' },
        proposedFoodDetailBrand: 'Proposed Food',
        conflictFields: [],
      }),
    );
    varieties.set([
      ...initialVarieties,
      { id: 'variety-3', brandId: 'brand-1', name: 'Chicken Adult' },
    ]);
    const confirmedCatalogText = { breed: 'Mixed breed', foodDetail: 'Duck and rice' };
    api.approve
      .mockReturnValueOnce(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 409,
              error: {
                code: 'CAT_CATALOG_TEXT_CONFIRMATION_REQUIRED',
                fields: confirmedCatalogText,
              },
            }),
        ),
      )
      .mockReturnValueOnce(of(undefined));

    const root = openReview();
    adjust();
    changeControl('decision-foodBrand', 'keep');
    expect(root.querySelector<HTMLInputElement>('[name="foodDetail"]')).toBeNull();
    changeControl('decision-foodDetail', 'apply');
    changeControl('foodDetail', '  CHICKEN   adult  ', 'input');
    const approve = root.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(approve.disabled).toBe(true);
    expect(root.textContent).toContain('Para aplicar la variedad del alimento');

    changeControl('foodDetail', 'Duck and rice', 'input');
    expect(approve.disabled).toBe(false);
    expect(root.textContent).not.toContain('Para aplicar la variedad del alimento');
    approve.click();
    await fixture.whenStable();
    const request = {
      fields: { breed: 'Mixed breed', foodDetail: 'Duck and rice' },
      photoIds: ['photo-1'],
      expectedCatUpdatedAt: conflicting.catUpdatedAt,
      expectedReviewRevision: 3,
    };
    expect(api.approve).toHaveBeenNthCalledWith(1, item.id, request);
    const warning = document.querySelector('mat-dialog-content')?.textContent;
    expect(warning).toContain('Mixed breed');
    expect(warning).toContain('Duck and rice');
    await chooseDiscardAction('Guardar como texto');
    expect(api.approve).toHaveBeenNthCalledWith(2, item.id, { ...request, confirmedCatalogText });
  });

  it('publishes a variety only after explicitly publishing its new brand', async () => {
    const brand = { id: 'new-brand', name: 'New brand' };
    const variety = { id: 'new-variety', name: 'New variety' };
    let receiveBrands: (() => void) | undefined;
    api.getReview.mockReturnValue(
      of({
        ...conflicting,
        proposed: { foodBrand: 'New brand', foodDetail: 'New variety' },
        proposedFoodDetailBrand: 'New brand',
        conflictFields: [],
        photos: [],
      }),
    );
    publish.mockReturnValueOnce(of(brand)).mockReturnValueOnce(of(variety));
    refreshOptions.mockImplementationOnce((onResult) => {
      receiveBrands = () => {
        catalog.set({ ...initialCatalog, foodBrand: [...initialCatalog.foodBrand, brand] });
        onResult?.(true);
      };
      return Subscription.EMPTY;
    });
    refreshVarieties.mockImplementationOnce((onResult) => {
      varieties.set([...initialVarieties, { ...variety, brandId: brand.id }]);
      onResult?.(true);
      return Subscription.EMPTY;
    });
    api.approve.mockReturnValue(of(undefined));
    const root = fixture.nativeElement as HTMLElement;
    root.querySelector<HTMLButtonElement>('[data-review-item]')!.click();
    fixture.detectChanges();
    adjust();

    const publicationField = (name: string) =>
      root.querySelector('[name="' + name + '"]')?.closest('app-cat-profile-option-field');
    const publishButton = (name: string) =>
      publicationField(name)?.querySelector<HTMLButtonElement>('.publish-option') ?? null;
    const confirm = async () => {
      await fixture.whenStable();
      const dialog = document.querySelector('mat-dialog-container')!;
      const description = dialog.querySelector('mat-dialog-content')?.textContent;
      dialog.querySelector<HTMLButtonElement>('mat-dialog-actions button:last-child')!.click();
      await fixture.whenStable();
      fixture.detectChanges();
      return description;
    };
    expect(publishButton('foodDetail')).toBeNull();
    publishButton('foodBrand')!.click();
    expect(publish).not.toHaveBeenCalled();
    await confirm();
    expect(publish).toHaveBeenNthCalledWith(1, 'foodBrand', 'New brand', undefined);
    expect(refreshOptions).toHaveBeenCalledWith();
    expect(fixture.componentInstance.catalogSelection().foodBrand).toBe(brand.id);
    expect(root.querySelector<HTMLInputElement>('[name="foodDetail"]')?.value).toBe(variety.name);
    expect(fixture.componentInstance.catalogSelection().foodDetail).toBeUndefined();
    receiveBrands!();
    fixture.detectChanges();
    publishButton('foodDetail')!.click();
    expect(await confirm()).toContain('New brand');
    expect(publish).toHaveBeenNthCalledWith(2, 'foodDetail', 'New variety', 'new-brand');
    expect(refreshVarieties).toHaveBeenCalledWith();
    expect(publicationField('foodDetail')?.querySelector('.success-check')).not.toBeNull();
    expect(fixture.componentInstance.catalogSelection().foodDetail).toBe(variety.id);
    const varietyField = await TestbedHarnessEnvironment.loader(fixture).getHarness(
      MatAutocompleteHarness.with({ selector: '[name="foodDetail"]' }),
    );
    await varietyField.focus();
    const suggestions = await varietyField.getOptions();
    expect(await Promise.all(suggestions.map((suggestion) => suggestion.getText()))).toEqual([
      variety.name,
    ]);
    await varietyField.blur();
    expect(api.approve).not.toHaveBeenCalled();
    root.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    expect(api.approve).toHaveBeenCalledWith(
      item.id,
      expect.objectContaining({
        catalogOptionIds: { foodBrand: 'new-brand' },
        foodVarietyId: 'new-variety',
        foodVarietyBrandId: 'new-brand',
      }),
    );
  });

  it.each([
    { currentLitter: 'Recorded litter', keepLabel: 'Conservar el actual' },
    { currentLitter: null, keepLabel: 'Omitir este dato' },
  ])(
    'restores the proposed litter without reviving an adjusted choice after $keepLabel',
    async ({ currentLitter, keepLabel }) => {
      api.getReview.mockReturnValue(
        of({
          ...conflicting,
          current: { litterBrand: currentLitter, litterDetail: currentLitter },
          proposed: {
            litterBrand: 'Family litter',
            litterDetail: 'Family litter',
            careInstructions: 'Separate meals',
          },
          conflictFields: [],
        }),
      );
      api.approve.mockReturnValue(of(undefined));
      const root = openReview();
      const page = fixture.componentInstance;
      adjust();
      changeControl('litter-source', 'own');
      await chooseCatalog('litterBrand', 'Pine pellets');
      expect(page.catalogSelection().litterDetail).toBe('pine');

      changeControl('decision-litterBrand', 'keep');
      expect(root.querySelector('[name="litterBrand"]')).toBeNull();
      expect(page.selectedFields()).toEqual({ careInstructions: 'Separate meals' });
      expect(page.catalogSelection().litterDetail).toBeUndefined();
      const group = root.querySelector('[name="decision-litterBrand"]')?.closest('.review-field');
      expect(group?.querySelector('option[value="keep"]')?.textContent).toBe(keepLabel);
      expect(group?.querySelector('.comparison')?.textContent).toContain('Family litter');
      expect(group?.querySelector('dl.field-decision')?.textContent).toContain(
        currentLitter ?? 'Sin dato registrado',
      );

      changeControl('decision-litterBrand', 'apply');
      expect(page.selectedFields()).toMatchObject({
        litterBrand: 'Family litter',
        litterDetail: 'Family litter',
      });
      const litter = await TestbedHarnessEnvironment.loader(fixture).getHarness(
        MatAutocompleteHarness.with({ selector: '[name="litterBrand"]' }),
      );
      expect(await litter.getValue()).toBe('Family litter');
      expect(page.catalogSelection().litterDetail).toBeUndefined();
      await chooseCatalog('litterBrand', 'Pine pellets');
      root.querySelector<HTMLButtonElement>('[data-cancel-adjustments]')!.click();
      await chooseDiscardAction('Descartar cambios');
      expect(page.selectedFields()).toMatchObject({
        litterBrand: 'Family litter',
        litterDetail: 'Family litter',
      });
      expect(page.catalogSelection().litterDetail).toBeUndefined();

      adjust();
      changeControl('decision-litterBrand', 'keep');
      root.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
      expect(api.approve).toHaveBeenCalledWith(item.id, {
        fields: { careInstructions: 'Separate meals' },
        photoIds: ['photo-1'],
        expectedCatUpdatedAt: conflicting.catUpdatedAt,
        expectedReviewRevision: 3,
      });
    },
  );

  it.each([
    { currentFoodBrandId: null, expectedDecision: 'keep', expectedVariety: undefined },
    { currentFoodBrandId: 'brand-1', expectedDecision: 'apply', expectedVariety: 'variety-1' },
  ])(
    'compares the brand scope when keeping the same name (stored ID: $currentFoodBrandId)',
    async ({ currentFoodBrandId, expectedDecision, expectedVariety }) => {
      api.getReview.mockReturnValue(
        of({
          ...conflicting,
          current: { foodBrand: 'Proposed Food', foodDetail: 'Recorded variety' },
          currentFoodBrandId,
          proposed: { foodBrand: 'Proposed Food', foodDetail: 'Family recipe' },
          proposedFoodDetailBrand: 'Proposed Food',
          conflictFields: [],
        }),
      );
      const root = openReview();
      const page = fixture.componentInstance;
      adjust();
      await chooseCatalog('foodBrand', 'Proposed Food');
      await chooseCatalog('foodDetail', 'Chicken');
      expect(page.catalogSelection().foodDetail).toBe('variety-1');

      const varietyDecision = root.querySelector<HTMLSelectElement>(
        '[name="decision-foodDetail"]',
      )!;
      changeControl('decision-foodBrand', 'keep');
      expect(page.foodBrandIdForApproval()).toBe(currentFoodBrandId ?? undefined);
      expect(varietyDecision.value).toBe(expectedDecision);
      expect(page.catalogSelection().foodDetail).toBe(expectedVariety);
      expect(page.selectedFields().foodDetail).toBe(expectedVariety ? 'Chicken' : undefined);

      changeControl('decision-foodBrand', 'apply');
      expect(varietyDecision.value).toBe(expectedDecision);
      expect(page.catalogSelection().foodDetail).toBe(expectedVariety);
      changeControl('decision-foodDetail', 'apply');
      const variety = await TestbedHarnessEnvironment.loader(fixture).getHarness(
        MatAutocompleteHarness.with({ selector: '[name="foodDetail"]' }),
      );
      expect(await variety.getValue()).toBe(expectedVariety ? 'Chicken' : 'Family recipe');
      if (!expectedVariety) await chooseCatalog('foodDetail', 'Chicken');
      expect(page.catalogSelection().foodDetail).toBe('variety-1');
      root.querySelector<HTMLButtonElement>('[data-cancel-adjustments]')!.click();
      await chooseDiscardAction('Descartar cambios');
      expect(page.selectedFields().foodDetail).toBe('Family recipe');
      expect(page.catalogSelection().foodDetail).toBeUndefined();
      expect(api.approve).not.toHaveBeenCalled();
    },
  );

  it.each([false, true])(
    'restores the proposed variety after a different brand is kept (omitted first: %s)',
    async (omitVarietyFirst) => {
      api.getReview.mockReturnValue(
        of({
          ...conflicting,
          current: { foodBrand: 'Current Food', foodDetail: 'Recorded variety' },
          currentFoodBrandId: 'brand-2',
          proposed: { foodBrand: 'Proposed Food', foodDetail: 'Family recipe' },
          proposedFoodDetailBrand: 'Proposed Food',
          conflictFields: [],
        }),
      );
      api.approve.mockReturnValue(of(undefined));
      const root = openReview();
      const page = fixture.componentInstance;
      adjust();
      changeControl('foodDetail', 'Typed recipe', 'input');
      expect(page.selectedFields().foodDetail).toBe('Typed recipe');
      if (omitVarietyFirst) changeControl('decision-foodDetail', 'keep');

      changeControl('decision-foodBrand', 'keep');
      expect(page.selectedFields().foodDetail).toBeUndefined();
      changeControl('decision-foodDetail', 'apply');
      expect(page.selectedFields().foodDetail).toBe('Family recipe');
      expect(page.foodDetailBrandMismatch()).toBe(true);
      const approve = root.querySelector<HTMLButtonElement>('button[type="submit"]')!;
      expect(approve.disabled).toBe(true);
      approve.click();
      expect(api.approve).not.toHaveBeenCalled();

      await chooseCatalog('foodDetail', 'Turkey');
      expect(approve.disabled).toBe(false);
      approve.click();
      expect(api.approve).toHaveBeenCalledWith(
        item.id,
        expect.objectContaining({
          fields: { foodDetail: 'Turkey' },
          foodVarietyId: 'variety-2',
          foodVarietyBrandId: 'brand-2',
        }),
      );
    },
  );

  it('discards the accepted text of a rejected variety when its brand is left', async () => {
    api.getReview.mockReturnValue(
      of({
        ...conflicting,
        current: { foodBrand: 'Current Food' },
        currentFoodBrandId: 'brand-2',
        proposed: { foodBrand: 'Proposed Food', foodDetail: 'Family recipe' },
        proposedFoodDetailBrand: 'Proposed Food',
        conflictFields: [],
      }),
    );
    api.approve.mockReturnValueOnce(rejectCatalog('foodDetail')).mockReturnValueOnce(of(undefined));
    refreshVarieties.mockImplementationOnce((onResult) => {
      varieties.set(initialVarieties.filter(({ id }) => id !== 'variety-1'));
      onResult?.(true);
      return Subscription.EMPTY;
    });
    const root = openReview();
    const page = fixture.componentInstance;
    adjust();
    await chooseCatalog('foodDetail', 'Chicken');
    root.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    const loader = TestbedHarnessEnvironment.loader(fixture);
    await (
      await loader.getHarness(MatButtonHarness.with({ text: 'Conservar el texto original' }))
    ).click();
    expect(page.keepsCatalogText('foodDetail')).toBe(true);

    changeControl('decision-foodBrand', 'keep');
    changeControl('decision-foodBrand', 'apply');
    expect(page.selectedFields().foodDetail).toBeUndefined();
    changeControl('decision-foodDetail', 'apply');
    expect(page.selectedFields().foodDetail).toBe('Family recipe');
    expect(page.keepsCatalogText('foodDetail')).toBe(false);
    expect(page.catalogSelection().foodDetail).toBeUndefined();
    expect(api.approve).toHaveBeenCalledTimes(1);
    root.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    expect(api.approve).toHaveBeenLastCalledWith(item.id, {
      fields: { foodBrand: 'Proposed Food', foodDetail: 'Family recipe' },
      photoIds: ['photo-1'],
      expectedCatUpdatedAt: conflicting.catUpdatedAt,
      expectedReviewRevision: 3,
    });
  });

  it('can keep deleted litter text or explicitly link a replacement in review', async () => {
    api.getReview.mockReturnValue(
      of({
        ...conflicting,
        current: {},
        proposed: { litterBrand: 'Old wood', litterDetail: 'Old wood' },
        retiredCatalogFields: ['litterDetail'],
        conflictFields: [],
        photos: [],
      }),
    );
    api.approve.mockReturnValue(of(undefined));
    const root = fixture.nativeElement as HTMLElement;
    const open = () => {
      root.querySelector<HTMLButtonElement>('[data-review-item]')!.click();
      fixture.detectChanges();
    };
    const approve = () => {
      root.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
      fixture.detectChanges();
    };
    open();
    expect(root.querySelector('[aria-label="Piedritas"]')?.textContent).toContain('como texto');
    approve();
    expect(api.approve.mock.lastCall?.[1]).toMatchObject({
      fields: { litterBrand: 'Old wood', litterDetail: 'Old wood' },
    });
    expect(api.approve.mock.lastCall?.[1]).not.toHaveProperty('catalogOptionIds');

    open();
    adjust();
    const loader = TestbedHarnessEnvironment.loader(fixture);
    const litter = await loader.getHarness(
      MatAutocompleteHarness.with({ selector: '[name=litterBrand]' }),
    );
    await litter.focus();
    await litter.clear();
    await litter.enterText('pine');
    await litter.selectOption({ text: 'Pine pellets' });
    approve();
    expect(api.approve.mock.lastCall?.[1]).toMatchObject({
      fields: { litterBrand: 'Pine pellets', litterDetail: 'Pine pellets' },
      catalogOptionIds: { litterDetail: 'pine' },
    });
  });

  it('shows the recorded values for retained fields in the summary and adjustments', () => {
    api.getReview.mockReturnValue(
      of({
        ...conflicting,
        current: { foodBrand: 'Purina Pro Plan', birthDate: '2022-10-13' },
        proposed: { foodBrand: 'Hola', birthYear: '2023', color: 'Gray' },
        conflictFields: ['foodBrand', 'birthYear', 'color'],
      }),
    );
    const root = fixture.nativeElement as HTMLElement;
    root.querySelector<HTMLButtonElement>('[data-review-item]')!.click();
    fixture.detectChanges();
    for (const key of ['foodBrand', 'birthDate', 'color']) changeControl('decision-' + key, 'keep');
    const checkRetainedValues = () => {
      const result = (key: string) =>
        root
          .querySelector('[name="decision-' + key + '"]')!
          .closest('.review-field')
          ?.querySelector('.field-decision');
      const { reviewed, actual } = fixture.componentInstance.copy();
      expect(result('foodBrand')?.querySelector('dt')?.textContent?.trim()).toBe(
        `${reviewed} · ${actual}`,
      );
      expect(result('foodBrand')?.querySelector('dd')?.textContent).toBe('Purina Pro Plan');
      expect(result('birthDate')?.querySelector('dd')?.textContent).toMatch(/13.*10.*2022/);
      expect(result('color')?.querySelector('dd')?.textContent).toBe('Sin dato registrado');
    };
    checkRetainedValues();
    adjust();
    checkRetainedValues();
  });

  it('explains how to fix a whitespace-only change beside the field that blocks approval', () => {
    api.getReview.mockReturnValue(of({ ...conflicting, conflictFields: [] }));
    const root = fixture.nativeElement as HTMLElement;
    root.querySelector<HTMLButtonElement>('[data-review-item]')!.click();
    fixture.detectChanges();
    adjust();
    changeControl('color', '   ', 'input');
    const color = root.querySelector('[name="color"]')!.closest('.review-field')!;
    const approve = root.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(approve.disabled).toBe(true);
    expect(color.querySelector('[role="status"]')?.textContent).toContain('Color y marcas');
    expect(color.querySelector('[role="status"]')?.textContent).toContain('Conservar el actual');
    changeControl('decision-color', 'keep');
    expect(color.querySelector('[role="status"]')).toBeNull();
    expect(approve.disabled).toBe(false);
  });

  it('requires correcting an overlong year before approving a year-only birth', () => {
    api.getReview.mockReturnValue(
      of({
        ...conflicting,
        proposed: { birthYear: '2021' },
        conflictFields: [],
        photos: [],
      }),
    );
    api.approve.mockReturnValue(of(undefined));
    const root = fixture.nativeElement as HTMLElement;
    root.querySelector<HTMLButtonElement>('[data-review-item]')!.click();
    fixture.detectChanges();
    adjust();

    changeControl('birth-precision', 'birthDate');
    changeControl('birth-precision', 'birthYear');
    expect(root.querySelector<HTMLInputElement>('[name="birthYear"]')?.value).toBe('');
    changeControl('birth-precision', 'birthDate');
    changeControl('birthDate', '2019-03-16', 'input');
    changeControl('birth-precision', 'birthYear');

    const year = root.querySelector<HTMLInputElement>('[name="birthYear"]')!;
    const approve = root.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(year.value).toBe('2019');
    expect(year.hasAttribute('maxlength')).toBe(false);
    changeControl('birthYear', '20205', 'input');
    expect(year.value).toBe('20205');
    expect(year.closest('mat-form-field')?.textContent).toContain(
      fixture.componentInstance.catCopy().form.birthYearInvalid,
    );
    expect(approve.disabled).toBe(true);
    root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(api.approve).not.toHaveBeenCalled();

    changeControl('birthYear', '2020', 'input');
    expect(approve.disabled).toBe(false);
    approve.click();
    expect(api.approve.mock.lastCall?.[1].fields).toEqual({ birthYear: '2020' });
  });

  it('validates full text adjustments and keeps the recorded value when it is retained', async () => {
    const recordedColor = 'c'.repeat(101);
    api.getReview.mockReturnValue(
      of({
        ...conflicting,
        current: { name: 'Milo', color: recordedColor },
        proposed: {
          name: 'Milo',
          color: 'Gray',
          personality: 'Friendly',
          careInstructions: 'Separate meals',
          breed: 'Ragdoll',
          foodDetail: 'Chicken',
          litterBrand: 'Pellets',
        },
        conflictFields: [],
        photos: [],
      }),
    );
    api.approve.mockReturnValue(of(undefined));
    const root = fixture.nativeElement as HTMLElement;
    root.querySelector<HTMLButtonElement>('[data-review-item]')!.click();
    fixture.detectChanges();
    adjust();

    await fixture.whenStable();
    fixture.detectChanges();
    const limits = {
      name: 100,
      color: 100,
      personality: 255,
      careInstructions: 2000,
      breed: 100,
      foodDetail: 255,
      litterBrand: 100,
    };
    const control = (key: string) =>
      root.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[name="${key}"]`)!;
    const loader = TestbedHarnessEnvironment.loader(fixture);
    const changeText = async (key: string, value: string) => {
      if (['breed', 'foodDetail', 'litterBrand'].includes(key)) {
        const catalog = await loader.getHarness(
          MatAutocompleteHarness.with({ selector: `[name="${key}"]` }),
        );
        await catalog.focus();
        await catalog.clear();
        await catalog.enterText(value);
        return;
      }
      changeControl(key, value, 'input');
    };
    const feedback = (key: string) =>
      control(key)
        .getAttribute('aria-describedby')
        ?.split(' ')
        .map((id) => document.getElementById(id)?.textContent)
        .join(' ') ?? '';
    for (const [key, limit] of Object.entries(limits)) {
      await changeText(key, 'a'.repeat(limit) + 'zz');
    }
    await fixture.whenStable();
    fixture.detectChanges();
    const approve = root.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(approve.disabled).toBe(true);
    for (const [key, limit] of Object.entries(limits)) {
      expect(control(key).hasAttribute('maxlength'), key).toBe(false);
      expect(control(key).value, key).toBe('a'.repeat(limit) + 'zz');
      expect(feedback(key), key).toContain(`hasta ${limit} caracteres`);
    }
    root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(api.approve).not.toHaveBeenCalled();

    changeControl('name', 'a'.repeat(101), 'input');
    expect(feedback('name')).toContain('hasta 100 caracteres');
    changeControl('name', 'a'.repeat(100), 'input');
    expect(feedback('name')).not.toContain('hasta 100 caracteres');
    expect(feedback('color')).toContain('hasta 100 caracteres');
    expect(feedback('breed')).toContain('hasta 100 caracteres');
    expect(approve.disabled).toBe(true);

    changeControl('decision-color', 'keep');
    expect(control('color')).toBeNull();
    expect(
      root.querySelector('[aria-label="Color y marcas"] .field-decision')?.textContent,
    ).toContain(recordedColor);
    const corrected: Record<string, string> = { litterDetail: 'a'.repeat(99) + 'z' };
    for (const [key, limit] of Object.entries(limits)) {
      if (key === 'color') continue;
      corrected[key] = 'a'.repeat(limit - 1) + 'z';
      await changeText(key, corrected[key]);
    }
    await fixture.whenStable();
    fixture.detectChanges();
    expect(approve.disabled).toBe(false);
    approve.click();
    expect(api.approve.mock.lastCall?.[1].fields).toEqual(corrected);
  });

  it('keeps editing with the draft intact and discards to the prior summary on confirmation', async () => {
    api.getReview.mockReturnValue(
      of({
        ...conflicting,
        proposed: { ...conflicting.proposed, birthDate: '2020-10-13', litterBrand: 'Pellets' },
      }),
    );
    api.approve.mockReturnValue(of(undefined));
    const root = fixture.nativeElement as HTMLElement;
    root.querySelector<HTMLButtonElement>('[data-review-item]')!.click();
    fixture.detectChanges();
    changeControl('decision-color', 'keep');
    adjust();
    changeControl('decision-color', 'apply');
    changeControl('color', '   ', 'input');
    changeControl('birth-precision', 'birthYear');
    const loader = TestbedHarnessEnvironment.loader(fixture);
    const litter = await loader.getHarness(
      MatAutocompleteHarness.with({ selector: '[name="litterBrand"]' }),
    );
    await litter.focus();
    await litter.clear();
    await litter.enterText('Pine');
    await litter.selectOption({ text: 'Pine pellets' });
    root.querySelector<HTMLInputElement>('[name="photo-photo-1"]')!.click();
    fixture.detectChanges();
    const toggle = root.querySelector<HTMLButtonElement>('[data-cancel-adjustments]')!;
    expect(toggle.textContent).toContain('Cancelar ajustes');
    toggle.click();
    fixture.detectChanges();
    const subject = `${item.catName} · ${item.ownerName}`;
    const approval = root.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    const description = root.querySelector('#' + approval.getAttribute('aria-describedby'));
    expect(description?.textContent?.trim()).toBe(subject);
    expect(
      document.querySelector('app-discard-changes-dialog mat-dialog-content')?.textContent,
    ).toContain(subject);
    await chooseDiscardAction('Seguir editando');
    expect(root.querySelector<HTMLInputElement>('[name="color"]')?.value).toBe('   ');
    expect(root.querySelector<HTMLInputElement>('[name="birthYear"]')?.value).toBe('2020');
    expect(await litter.getValue()).toBe('Pine pellets');
    expect(fixture.componentInstance.catalogSelection().litterDetail).toBe('pine');
    expect(root.querySelector<HTMLInputElement>('[name="photo-photo-1"]')?.checked).toBe(false);

    toggle.click();
    await chooseDiscardAction('Descartar cambios');
    expect(root.querySelector('[data-adjust]')).not.toBeNull();
    expect(root.querySelector('[name="color"]')).toBeNull();
    expect(root.querySelector<HTMLSelectElement>('[name="decision-color"]')?.value).toBe('keep');
    expect(root.querySelector('.proof-grid')?.textContent).not.toContain('No se guardará');
    expect(api.approve).not.toHaveBeenCalled();
    root.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    expect(api.approve).toHaveBeenCalledWith(
      item.id,
      expect.objectContaining({
        fields: { foodBrand: 'Proposed Food', birthDate: '2020-10-13', litterBrand: 'Pellets' },
        photoIds: ['photo-1'],
      }),
    );
    expect(api.approve.mock.lastCall?.[1]).not.toHaveProperty('catalogOptionIds');
  });

  it('edits a historical review date by segments and protects an incomplete adjustment', async () => {
    api.getReview.mockReturnValue(
      of({
        ...conflicting,
        proposed: { lastRabiesDate: '2021-10-12' },
        conflictFields: [],
        photos: [],
      }),
    );
    api.approve.mockReturnValue(of(undefined));
    const root = fixture.nativeElement as HTMLElement;
    root.querySelector<HTMLButtonElement>('[data-review-item]')!.click();
    fixture.detectChanges();
    adjust();

    const dateEditor = root
      .querySelector('[name="lastRabiesDate"]')!
      .closest('app-temporal-picker')!;
    const day = dateEditor.querySelector<HTMLInputElement>('[data-part="day"]')!;
    const approve = root.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    const enterDay = (value: string) => {
      day.value = value;
      day.dispatchEvent(new Event('input', { bubbles: true }));
      fixture.detectChanges();
    };
    expect(dateEditor.querySelector('button[aria-haspopup="dialog"]')).not.toBeNull();
    expect(day.value).toBe('12');
    expect(approve.disabled).toBe(false);
    enterDay('');
    expect(approve.disabled).toBe(true);
    const hint = document.getElementById(day.getAttribute('aria-describedby')!);
    expect(hint?.textContent?.trim()).toBe(
      TestBed.inject(I18nService).text().validation.invalidDate,
    );

    root.querySelector<HTMLButtonElement>('[data-cancel-adjustments]')!.click();
    await chooseDiscardAction('Seguir editando');
    expect(day.value).toBe('');
    enterDay('11');
    expect(approve.disabled).toBe(false);
    approve.click();
    expect(api.approve).toHaveBeenCalledWith(
      item.id,
      expect.objectContaining({ fields: { lastRabiesDate: '2021-10-11' } }),
    );
  });

  it('returns to the summary without confirmation after the changes are reverted', () => {
    const photo = new Subject<Blob>();
    api.getReviewPhoto.mockReturnValue(photo);
    const root = fixture.nativeElement as HTMLElement;
    root.querySelector<HTMLButtonElement>('[data-review-item]')!.click();
    fixture.detectChanges();
    adjust();
    photo.next(new Blob());
    photo.complete();
    changeControl('foodBrand', 'Different Food', 'input');
    changeControl('foodBrand', ' Proposed Food ', 'input');
    root.querySelector<HTMLButtonElement>('[data-cancel-adjustments]')!.click();
    fixture.detectChanges();
    expect(document.querySelector('mat-dialog-container')).toBeNull();
    expect(root.querySelector('[data-adjust]')).not.toBeNull();
    expect(root.querySelector('.proof-thumbnail img')).not.toBeNull();
  });

  it('displays a previously proposed coat length and only offers fixed choices and the historical value', () => {
    api.getReview.mockReturnValue(
      of({
        ...conflicting,
        current: { coat: 'Corto', color: 'Gray' },
        proposed: { coat: 'Semilargo histórico', color: 'White' },
        conflictFields: [],
        photos: [],
      }),
    );
    const root = fixture.nativeElement as HTMLElement;
    root.querySelector<HTMLButtonElement>('[data-review-item]')!.click();
    fixture.detectChanges();
    expect(root.querySelector('[aria-label="Largo del pelo"]')?.textContent).toContain(
      'Semilargo histórico',
    );
    expect(root.querySelector('[aria-label="Color y marcas"]')?.textContent).toContain('White');
    adjust();
    const coat = root.querySelector<HTMLSelectElement>('select[name="coat"]')!;
    expect(coat.value).toBe('Semilargo histórico');
    expect([...coat.options].map(({ value }) => value)).toEqual([
      '',
      'Corto',
      'Largo',
      'Sin pelo',
      'Semilargo histórico',
    ]);
    const color = root.querySelector<HTMLInputElement>('input[name="color"]')!;
    expect(color.value).toBe('White');
    expect(color.labels?.[0]?.textContent).toContain(fixture.componentInstance.copy().reviewed);
  });

  it('requires at least one field or photo to approve an existing proposal', () => {
    api.getReview.mockReturnValue(of({ ...conflicting, conflictFields: [] }));
    fixture.nativeElement.querySelector('[data-review-item]').click();
    fixture.detectChanges();
    adjust();
    const root = fixture.nativeElement as HTMLElement;
    for (const key of ['color', 'foodBrand']) {
      const decision = root.querySelector<HTMLSelectElement>(`[name="decision-${key}"]`)!;
      decision.value = 'keep';
      decision.dispatchEvent(new Event('change'));
    }
    fixture.detectChanges();

    const approve = root.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(approve.disabled).toBe(false);
    root.querySelector<HTMLInputElement>('[name="photo-photo-1"]')!.click();
    fixture.detectChanges();
    expect(approve.disabled).toBe(true);
    root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(api.approve).not.toHaveBeenCalled();

    api.approve.mockReturnValue(of(undefined));
    root.querySelector<HTMLInputElement>('[name="photo-photo-1"]')!.click();
    fixture.detectChanges();
    approve.click();
    expect(api.approve).toHaveBeenCalledWith(
      item.id,
      expect.objectContaining({ fields: {}, photoIds: ['photo-1'] }),
    );
  });

  it('shows the full new profile and sends only the selected birth precision and optional data', () => {
    api.getReview.mockReturnValue(
      of({
        ...conflicting,
        catId: null,
        catUpdatedAt: null,
        current: null,
        proposed: {
          name: 'Milo',
          sex: 'MALE',
          birthYear: '2021',
          careInstructions: 'Un plato aparte',
        },
        conflictFields: [],
        photos: [],
      }),
    );
    api.approve.mockReturnValue(of(undefined));
    fixture.nativeElement.querySelector('[data-review-item]').click();
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('button[type="submit"]')?.textContent).toContain('Dar de alta');
    expect(root.querySelector('[aria-label="Nacimiento"]')?.textContent).toContain(
      '2021 (solo año)',
    );
    expect(root.textContent).toContain('Un plato aparte');
    expect(root.querySelector('[name="careInstructions"]')).toBeNull();

    adjust();
    const birth = root.querySelector<HTMLSelectElement>('[name="birth-precision"]')!;
    birth.value = 'birthDate';
    birth.dispatchEvent(new Event('change'));
    const care = root.querySelector<HTMLSelectElement>('[name="decision-careInstructions"]')!;
    care.value = 'keep';
    care.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    const date = root.querySelector<HTMLInputElement>('[name="birthDate"]')!;
    const approve = root.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(approve.disabled).toBe(true);
    date.value = '2021-05-06';
    date.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    approve.click();

    expect(api.approve).toHaveBeenCalledWith(item.id, {
      fields: { name: 'Milo', sex: 'MALE', birthDate: '2021-05-06' },
      photoIds: [],
      expectedCatUpdatedAt: null,
      expectedReviewRevision: 3,
    });
  });

  it('keeps a historical litter description editable and accepts own litter without a brand', async () => {
    api.getReview.mockReturnValue(
      of({
        ...conflicting,
        current: { litterBrand: 'Usa las de CatWorld' },
        proposed: { litterBrand: 'Wood pellets' },
        conflictFields: [],
        photos: [],
      }),
    );
    api.approve.mockReturnValue(of(undefined));
    fixture.nativeElement.querySelector('[data-review-item]').click();
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.textContent).toContain('Wood pellets');
    adjust();
    const source = root.querySelector<HTMLSelectElement>('[name="litter-source"]')!;
    expect(source.value).toBe('own');
    const description = await TestbedHarnessEnvironment.loader(fixture).getHarness(
      MatAutocompleteHarness.with({ selector: '[name=litterBrand]' }),
    );
    expect(await description.getValue()).toBe('Wood pellets');
    await description.clear();
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();

    expect(api.approve).toHaveBeenCalledWith(
      item.id,
      expect.objectContaining({
        fields: { litterBrand: 'Trae sus propias piedritas' },
      }),
    );
  });

  it('requires resolving conflicting fields and applies only chosen corrections and photos', () => {
    api.approve.mockReturnValue(of(undefined));
    fixture.nativeElement.querySelector('[data-review-item]').click();
    fixture.detectChanges();

    const approve = fixture.nativeElement.querySelector(
      'button[type="submit"]',
    ) as HTMLButtonElement;
    expect(approve.disabled).toBe(true);
    expect(fixture.nativeElement.querySelector('[name="name"]')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Black');
    expect(fixture.nativeElement.textContent).toContain('Gray');

    const choice = fixture.nativeElement.querySelector(
      '[name="decision-color"]',
    ) as HTMLSelectElement;
    choice.scrollIntoView = vi.fn();
    const pendingDecision = (fixture.nativeElement as HTMLElement).querySelector(
      '.pending-decision',
    )!;
    pendingDecision.querySelector('button')!.click();
    expect(document.activeElement).toBe(choice);
    expect(choice.scrollIntoView).toHaveBeenCalled();
    choice.value = 'keep';
    choice.dispatchEvent(new Event('change'));
    adjust();
    const food = fixture.nativeElement.querySelector('[name="foodBrand"]') as HTMLInputElement;
    food.value = 'Corrected Food';
    food.dispatchEvent(new Event('input'));
    const photo = fixture.nativeElement.querySelector('[name="photo-photo-1"]') as HTMLInputElement;
    expect(photo.checked).toBe(true);
    fixture.detectChanges();
    expect(pendingDecision.isConnected).toBe(false);
    approve.click();

    expect(api.approve).toHaveBeenCalledWith(item.id, {
      fields: { foodBrand: 'Corrected Food' },
      photoIds: ['photo-1'],
      expectedCatUpdatedAt: conflicting.catUpdatedAt,
      expectedReviewRevision: 3,
    });
  });

  it('refreshes the queue if a proposal can no longer be reviewed', () => {
    api.listReview.mockReturnValue(of([]));
    api.getReview.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409 })));
    fixture.nativeElement.querySelector('[data-review-item]').click();
    fixture.detectChanges();

    const page = fixture.componentInstance;
    expect(page.selectedId()).toBeNull();
    expect(page.pending()).toEqual([]);
    expect(page.notice()).toBe('unavailable');
  });

  it('opens the current cat in a modal without discarding the review inputs', () => {
    fixture.nativeElement.querySelector('[data-review-item]').click();
    fixture.detectChanges();
    adjust();
    const root = fixture.nativeElement as HTMLElement;
    const input = root.querySelector<HTMLInputElement>('[name="foodBrand"]')!;
    input.value = 'Corrected Food';
    input.dispatchEvent(new Event('input'));
    const photo = root.querySelector<HTMLInputElement>('[name="photo-photo-1"]')!;
    photo.click();
    const modalButton = [...root.querySelectorAll('button')].find(
      (button) => button.textContent.trim() === 'Ver ficha actual',
    );
    expect(modalButton).toBeDefined();
    modalButton!.click();
    fixture.detectChanges();

    expect(details.open).toHaveBeenCalledWith({ entityType: 'cat', entityId: item.catId });
    expect(input.value).toBe('Corrected Food');
    expect(photo.checked).toBe(false);
  });

  it('shows long care instructions only once when keeping the recorded value', () => {
    const currentCare = 'Servir su comida habitual en el plato de siempre.\nRevisar el agua.';
    api.getReview.mockReturnValue(
      of({
        ...conflicting,
        current: { careInstructions: currentCare },
        proposed: { careInstructions: 'Dejar el plato en el rincón.' },
        conflictFields: ['careInstructions'],
        photos: [],
      }),
    );
    const root = fixture.nativeElement as HTMLElement;
    root.querySelector<HTMLButtonElement>('[data-review-item]')!.click();
    fixture.detectChanges();
    const choice = root.querySelector<HTMLSelectElement>('[name="decision-careInstructions"]')!;
    choice.value = 'keep';
    choice.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    const row = root.querySelector('[data-practice="family-review-field:careInstructions"]')!;
    expect([...row.querySelectorAll('dd')].map((value) => value.textContent)).toEqual([
      'Dejar el plato en el rincón.',
      currentCare,
    ]);
  });

  it('distinguishes an unfamiliar spelling from a complete catalog match', () => {
    fixture.nativeElement.querySelector('[data-review-item]').click();
    fixture.detectChanges();
    adjust();
    const root = fixture.nativeElement as HTMLElement;
    const input = root.querySelector<HTMLInputElement>('[name="foodBrand"]')!;
    const publication = () =>
      input.closest('app-cat-profile-option-field')?.querySelector('.publish-option');
    expect(publication()).toBeNull();

    for (const value of ['  PROPOSED   Food  ', 'Proposed Foods']) {
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      if (value === 'Proposed Foods') expect(publication()).not.toBeNull();
      else expect(publication()).toBeNull();
    }
  });

  it.each([undefined, 0, 1, 2])(
    'numbers the proofs and keeps their actions attached to the same IDs (portrait position: %s)',
    async (portraitPosition) => {
      const photos: CatIntakeReviewDetail['photos'] = [{ id: 'proof-1' }, { id: 'proof-2' }];
      if (portraitPosition !== undefined) {
        photos.splice(portraitPosition, 0, {
          id: 'portrait',
          frame: { frameX: 50, frameY: 50, frameZoom: 100 },
        });
      }
      const secondProof = new Blob();
      const secondSource = 'blob:http://localhost/second-proof';
      const loading = new Subject<Blob>();
      vi.mocked(URL.createObjectURL).mockImplementation((blob) =>
        blob === secondProof ? secondSource : 'blob:http://localhost/photo',
      );
      api.getReview.mockReturnValue(of({ ...conflicting, conflictFields: [], photos }));
      api.getReviewPhoto.mockImplementation((_reviewId, photoId) =>
        photoId === 'proof-2' ? loading : of(new Blob()),
      );
      api.approve.mockReturnValue(of(undefined));

      const root = openReview();
      const secondLabel = 'Comprobante de vacunación 2';
      const labels = () =>
        [...root.querySelectorAll('.proof-grid strong')].map((heading) => heading.textContent);
      const expectedLabels = ['Comprobante de vacunación 1', secondLabel];
      if (portraitPosition !== undefined)
        expectedLabels.splice(portraitPosition, 0, 'Foto de perfil');
      expect(labels()).toEqual(expectedLabels);
      expect(api.getReviewPhoto.mock.calls).toEqual(photos.map(({ id }) => [item.id, id]));
      const secondItem = [...root.querySelectorAll('.proof-grid li')].find(
        (entry) => entry.querySelector('strong')?.textContent?.trim() === secondLabel,
      )!;
      expect(secondItem.querySelector('.proof-thumbnail[aria-hidden="true"]')).not.toBeNull();
      expect(secondItem.querySelector('[role="status"]')?.textContent).toContain('Cargando foto');

      loading.next(secondProof);
      loading.complete();
      fixture.detectChanges();
      expect(secondItem.querySelector('.proof-thumbnail[aria-hidden="true"]')).toBeNull();
      root
        .querySelector<HTMLButtonElement>('[aria-label="Ampliar comprobante de vacunación 2"]')!
        .click();
      await fixture.whenStable();
      const photoDialog = document.querySelector('mat-dialog-container')!;
      expect(photoDialog.querySelector('h2')?.textContent).toBe(secondLabel);
      const full = photoDialog.querySelector<HTMLImageElement>('.proof-full');
      expect(full?.getAttribute('alt')).toBe(secondLabel);
      expect(full?.getAttribute('src')).toBe(secondSource);
      photoDialog
        .querySelector<HTMLButtonElement>('[data-practice="family-review-proof-close"]')!
        .click();
      await fixture.whenStable();

      adjust();
      const checkbox = root.querySelector<HTMLInputElement>(
        'input[aria-label="Guardar en la galería. Comprobante de vacunación 2"]',
      )!;
      expect(checkbox.name).toBe('photo-proof-2');
      expect(checkbox.checked).toBe(true);
      checkbox.click();
      fixture.detectChanges();
      expect(checkbox.checked).toBe(false);
      expect(labels()).toEqual(expectedLabels);
      root.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
      expect(api.approve).toHaveBeenCalledWith(
        item.id,
        expect.objectContaining({
          photoIds: photos.map(({ id }) => id).filter((id) => id !== 'proof-2'),
        }),
      );
    },
  );

  it('blocks approval until a failed record is explicitly excluded', () => {
    const loading = new Subject<Blob>();
    api.getReview.mockReturnValue(of({ ...conflicting, conflictFields: [] }));
    api.getReviewPhoto.mockReturnValue(loading);
    api.approve.mockReturnValue(of(undefined));
    fixture.nativeElement.querySelector('[data-review-item]').click();
    fixture.detectChanges();

    const form = fixture.nativeElement.querySelector('form') as HTMLFormElement;
    const approve = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(approve.disabled).toBe(true);

    loading.error(new HttpErrorResponse({ status: 500 }));
    fixture.detectChanges();
    expect(approve.disabled).toBe(true);
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(api.approve).not.toHaveBeenCalled();

    adjust();
    form.querySelector<HTMLButtonElement>('[data-exclude-photo]')!.click();
    fixture.detectChanges();
    expect(approve.disabled).toBe(false);
    approve.click();
    expect(api.approve).toHaveBeenCalledWith(item.id, expect.objectContaining({ photoIds: [] }));
  });

  it('waits for a retried record and includes it when selected', () => {
    const retry = new Subject<Blob>();
    api.getReview.mockReturnValue(of({ ...conflicting, conflictFields: [] }));
    api.getReviewPhoto
      .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })))
      .mockReturnValueOnce(retry);
    api.approve.mockReturnValue(of(undefined));
    fixture.nativeElement.querySelector('[data-review-item]').click();
    fixture.detectChanges();

    const form = fixture.nativeElement.querySelector('form') as HTMLFormElement;
    form.querySelector<HTMLButtonElement>('.proof-grid li button')!.click();
    fixture.detectChanges();
    const approve = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(approve.disabled).toBe(true);

    retry.next(new Blob());
    retry.complete();
    fixture.detectChanges();
    adjust();
    expect(form.querySelector<HTMLInputElement>('[name="photo-photo-1"]')!.checked).toBe(true);
    fixture.detectChanges();
    approve.click();
    expect(api.approve).toHaveBeenCalledWith(
      item.id,
      expect.objectContaining({ photoIds: ['photo-1'] }),
    );
  });

  it('reloads the comparison after a stale approval so it can be reviewed again', () => {
    api.getReview.mockReturnValueOnce(of({ ...conflicting, revision: 3 })).mockReturnValueOnce(
      of({
        ...conflicting,
        revision: 4,
        proposed: { color: 'White', foodBrand: 'Proposed Food' },
      }),
    );
    api.approve.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409 })));
    fixture.nativeElement.querySelector('[data-review-item]').click();
    fixture.detectChanges();

    const choice = fixture.nativeElement.querySelector(
      '[name="decision-color"]',
    ) as HTMLSelectElement;
    choice.value = 'apply';
    choice.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    fixture.nativeElement.querySelector('button[type="submit"]').click();
    fixture.detectChanges();

    expect(api.getReview).toHaveBeenCalledTimes(2);
    expect(api.approve).toHaveBeenCalledWith(
      item.id,
      expect.objectContaining({ expectedReviewRevision: 3 }),
    );
    expect(fixture.nativeElement.textContent).toContain('White');
    expect(fixture.nativeElement.querySelector('[role="alert"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('button[type="submit"]').disabled).toBe(true);
  });

  it('checks a lost approval response without repeating it or removing another cat from the queue', () => {
    const sibling = { ...item, id: 'proposal-2', catId: 'cat-2', catName: 'Nube' };
    api.getReview
      .mockReturnValueOnce(of({ ...conflicting, conflictFields: [] }))
      .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 503 })))
      .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 404 })));
    api.approve.mockImplementation(() => {
      api.listReview.mockReturnValue(of([sibling]));
      return throwError(() => new HttpErrorResponse({ status: 0 }));
    });
    const root = openReview();
    const approve = root.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    approve.click();
    fixture.detectChanges();

    expect(approve.disabled).toBe(true);
    const check = () => root.querySelector<HTMLButtonElement>('[data-check-decision]')!;
    check().click();
    fixture.detectChanges();
    expect(fixture.componentInstance.detail()?.id).toBe(item.id);
    expect(approve.disabled).toBe(true);
    expect(api.approve).toHaveBeenCalledOnce();

    check().click();
    fixture.detectChanges();
    expect(fixture.componentInstance.detail()).toBeNull();
    expect(fixture.componentInstance.notice()).toBe('unavailable');
    expect(root.querySelector('[data-review-item="proposal-2"]')).not.toBeNull();
    expect(root.querySelector('[data-review-item="' + item.id + '"]')).toBeNull();
    expect(api.getReview).toHaveBeenCalledTimes(3);
    expect(api.approve).toHaveBeenCalledOnce();
  });

  it('shows confirmed save failures by their actions and keeps the review and retry choices', () => {
    api.getReview.mockReturnValue(of({ ...conflicting, conflictFields: [] }));
    api.approve.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 400 })));
    api.dismiss
      .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 400 })))
      .mockReturnValueOnce(of(undefined));
    const root = openReview();
    adjust();
    changeControl('decision-color', 'keep');
    root.querySelector<HTMLInputElement>('[name="photo-photo-1"]')!.click();

    const approve = root.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    approve.click();
    fixture.detectChanges();
    const error = root.querySelector('.review-form > [role="alert"]');
    expect(error?.textContent).toContain('No pudimos aprobar la ficha');
    expect(error?.nextElementSibling).toBe(approve.closest('.review-actions'));
    expect(root.querySelector('.page-header + [role="alert"]')).toBeNull();
    approve.click();
    expect(api.approve.mock.lastCall).toEqual(api.approve.mock.calls[0]);
    expect(api.approve.mock.lastCall?.[1]).toMatchObject({
      fields: { foodBrand: 'Proposed Food' },
      photoIds: [],
    });

    root.querySelector<HTMLButtonElement>('[data-dismiss-review]')!.click();
    fixture.detectChanges();
    const dismiss = root.querySelector<HTMLButtonElement>('[data-confirm-dismiss]')!;
    dismiss.click();
    fixture.detectChanges();
    expect(
      dismiss.closest('.dismiss-confirmation')?.querySelector('[role="alert"]')?.textContent,
    ).toContain('No se pudo cerrar la propuesta');
    expect(dismiss.disabled).toBe(false);
    dismiss.click();
    expect(api.dismiss.mock.lastCall).toEqual(api.dismiss.mock.calls[0]);
    expect(fixture.componentInstance.notice()).toBe('dismissed');
  });

  it('requires explicit reselection of rejected homonyms without losing other choices', async () => {
    api.getReview.mockReturnValue(
      of({
        ...conflicting,
        proposed: { breed: 'Family breed', foodBrand: 'Proposed Food' },
        conflictFields: [],
      }),
    );
    catalog.set({ ...initialCatalog, breed: [{ name: 'Persian', id: 'old-breed' }] });
    api.approve
      .mockReturnValueOnce(rejectCatalog('breed'))
      .mockReturnValueOnce(rejectCatalog('foodBrand'))
      .mockReturnValueOnce(of(undefined));
    const root = openReview();
    adjust();
    await chooseCatalog('breed', 'Persian');
    await chooseCatalog('foodBrand', 'Proposed Food');
    root.querySelector<HTMLInputElement>('[name="photo-photo-1"]')!.click();
    const approve = root.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    approve.click();
    catalog.set({ ...initialCatalog, breed: [{ name: 'Persian', id: 'new-breed' }] });
    fixture.detectChanges();

    expect(root.querySelector('.catalog-review [role="alert"]')?.textContent).toContain('Raza');
    expect(root.querySelector('[aria-label="Raza"] [data-catalog-issue]')).not.toBeNull();
    expect(root.querySelector('[aria-label="Raza"] .success-check')).toBeNull();
    expect(root.querySelector<HTMLInputElement>('[name="breed"]')!.value).toBe('Persian');
    expect(fixture.componentInstance.catalogSelection().foodBrand).toBe('brand-1');
    expect(approve.disabled).toBe(true);
    approve.click();
    expect(api.approve).toHaveBeenCalledTimes(1);

    await chooseCatalog('breed', 'Persian');
    approve.click();
    fixture.detectChanges();
    expect(root.querySelector('.catalog-review [role="alert"]')?.textContent).toContain(
      'Marca de comida',
    );
    expect(root.querySelector('[aria-label="Raza"] [data-catalog-issue]')).toBeNull();
    expect(fixture.componentInstance.catalogSelection().breed).toBe('new-breed');
    expect(approve.disabled).toBe(true);
    catalog.update((options) => ({
      ...options,
      foodBrand: [{ name: 'Proposed Food', id: 'replacement-brand' }],
    }));
    await chooseCatalog('foodBrand', 'Proposed Food');
    approve.click();

    expect(api.approve).toHaveBeenLastCalledWith(
      item.id,
      expect.objectContaining({
        fields: { breed: 'Persian', foodBrand: 'Proposed Food' },
        catalogOptionIds: { breed: 'new-breed', foodBrand: 'replacement-brand' },
        photoIds: [],
      }),
    );
    expect(api.getReview).toHaveBeenCalledTimes(1);
  });

  it('keeps the variety wording when its selected brand is rejected and requires new compatible IDs', async () => {
    api.getReview.mockReturnValue(
      of({
        ...conflicting,
        current: { foodBrand: 'Current Food' },
        currentFoodBrandId: 'brand-2',
        proposed: { foodBrand: 'Proposed Food', foodDetail: 'Chicken' },
        proposedFoodDetailBrand: 'Proposed Food',
        conflictFields: [],
      }),
    );
    api.approve.mockReturnValueOnce(rejectCatalog('foodBrand')).mockReturnValueOnce(of(undefined));
    const root = openReview();
    adjust();
    await chooseCatalog('foodBrand', 'Proposed Food');
    await chooseCatalog('foodDetail', 'Chicken');
    const approve = root.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    approve.click();
    catalog.update((options) => ({
      ...options,
      foodBrand: [{ name: 'Proposed Food', id: 'new-brand' }],
    }));
    varieties.set([{ name: 'Chicken', id: 'new-variety', brandId: 'new-brand' }]);
    fixture.detectChanges();
    const page = fixture.componentInstance;
    expect(page.foodBrandIdForApproval()).toBeUndefined();
    expect(page.catalogSelection().foodDetail).toBeUndefined();
    expect(root.querySelector('[name="foodDetail"]')).toBeNull();
    expect(root.querySelector('[aria-label="Variedad del alimento"]')?.textContent).toContain(
      'Chicken',
    );
    expect(approve.disabled).toBe(true);

    await chooseCatalog('foodBrand', 'Proposed Food');
    expect(approve.disabled).toBe(false);
    changeControl('decision-foodDetail', 'apply');
    expect(approve.disabled).toBe(true);
    expect(root.querySelector('.catalog-review [role="alert"]')?.textContent).toContain(
      'Variedad del alimento',
    );
    await chooseCatalog('foodDetail', 'Chicken');
    approve.click();
    expect(api.approve).toHaveBeenLastCalledWith(
      item.id,
      expect.objectContaining({
        fields: { foodBrand: 'Proposed Food', foodDetail: 'Chicken' },
        catalogOptionIds: { foodBrand: 'new-brand' },
        foodVarietyId: 'new-variety',
        photoIds: ['photo-1'],
      }),
    );
  });

  it('omits a dependent retired variety when keeping the current brand and still approves the photo', async () => {
    api.getReview.mockReturnValue(
      of({
        ...conflicting,
        current: { foodBrand: 'Current Food', foodDetail: 'Turkey' },
        currentFoodBrandId: 'brand-2',
        proposed: { foodBrand: 'Proposed Food', foodDetail: 'Old Chicken' },
        proposedFoodDetailBrand: 'Proposed Food',
        retiredCatalogFields: ['foodDetail'],
        conflictFields: [],
      }),
    );
    api.approve.mockReturnValueOnce(rejectCatalog('foodBrand')).mockReturnValueOnce(of(undefined));
    const root = openReview();
    adjust();
    await chooseCatalog('foodBrand', 'Proposed Food');
    const approve = root.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    approve.click();
    fixture.detectChanges();

    changeControl('decision-foodBrand', 'keep');
    expect(root.querySelector<HTMLSelectElement>('[name="decision-foodDetail"]')?.value).toBe(
      'keep',
    );
    const variety = root.querySelector('[aria-label="Variedad del alimento"]');
    expect(variety?.querySelector('.comparison')?.textContent).toContain('Old Chicken');
    expect(variety?.querySelector('dl.field-decision')?.textContent).toContain('Turkey');
    expect(approve.disabled).toBe(false);

    changeControl('decision-foodBrand', 'apply');
    expect(root.querySelector<HTMLSelectElement>('[name="decision-foodDetail"]')?.value).toBe(
      'keep',
    );
    root.querySelector<HTMLButtonElement>('[data-cancel-adjustments]')!.click();
    fixture.detectChanges();
    await chooseDiscardAction('Descartar cambios');
    expect(fixture.componentInstance.selectedFields().foodDetail).toBe('Old Chicken');
    expect(fixture.componentInstance.catalogSelection().foodBrand).toBeUndefined();
    adjust();
    changeControl('decision-foodBrand', 'keep');
    approve.click();
    expect(api.approve).toHaveBeenLastCalledWith(item.id, {
      fields: {},
      photoIds: ['photo-1'],
      expectedCatUpdatedAt: conflicting.catUpdatedAt,
      expectedReviewRevision: 3,
    });
  });

  it('waits for a successful refresh before showing the rejected field’s suggestions again', async () => {
    api.getReview.mockReturnValue(
      of({
        ...conflicting,
        proposed: { breed: 'Persian', foodBrand: 'Proposed Food' },
        conflictFields: [],
      }),
    );
    catalog.set({ ...initialCatalog, breed: [{ name: 'Persian', id: 'breed-id' }] });
    const stillLoading = new Subject<boolean>();
    refreshOptions
      .mockImplementationOnce((onResult) =>
        onResult ? stillLoading.subscribe(onResult) : Subscription.EMPTY,
      )
      .mockImplementationOnce((onResult) => {
        catalog.set({ ...initialCatalog, breed: [{ name: 'Restored Persian', id: 'breed-id' }] });
        onResult?.(true);
        return Subscription.EMPTY;
      });
    api.approve.mockReturnValueOnce(rejectCatalog('breed')).mockReturnValueOnce(of(undefined));
    const root = openReview();
    adjust();
    await chooseCatalog('breed', 'Persian');
    const approve = root.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    approve.click();
    fixture.detectChanges();

    const loader = TestbedHarnessEnvironment.loader(fixture);
    const breed = await loader.getHarness(
      MatAutocompleteHarness.with({ selector: '[name="breed"]' }),
    );
    await breed.focus();
    expect(await breed.isOpen()).toBe(false);
    expect(approve.disabled).toBe(true);
    await chooseCatalog('foodBrand', 'Proposed Food');
    expect(fixture.componentInstance.catalogSelection().foodBrand).toBe('brand-1');

    stillLoading.next(false);
    stillLoading.complete();
    fixture.detectChanges();
    expect(await breed.getValue()).toBe('Persian');
    await breed.focus();
    expect(await breed.isOpen()).toBe(false);
    expect(approve.disabled).toBe(true);
    expect(api.approve).toHaveBeenCalledTimes(1);

    const reload = await loader.getHarness(
      MatButtonHarness.with({ text: 'Volver a cargar catálogo' }),
    );
    await reload.click();
    expect(await breed.getValue()).toBe('Persian');
    expect(fixture.componentInstance.catalogSelection().breed).toBeUndefined();
    await chooseCatalog('breed', 'Restored Persian');
    approve.click();
    expect(api.approve).toHaveBeenLastCalledWith(
      item.id,
      expect.objectContaining({
        fields: { breed: 'Restored Persian', foodBrand: 'Proposed Food' },
        catalogOptionIds: { breed: 'breed-id', foodBrand: 'brand-1' },
        photoIds: ['photo-1'],
      }),
    );
  });

  it.each([false, true])(
    'confirms the rejected replacement wording as text (active homonym: %s)',
    async (homonym) => {
      const breed = 'Persian';
      api.getReview.mockReturnValue(
        of({
          ...conflicting,
          proposed: { breed: 'Family breed' },
          conflictFields: [],
        }),
      );
      catalog.set({ ...initialCatalog, breed: [{ name: breed, id: 'old-breed' }] });
      api.approve
        .mockReturnValueOnce(rejectCatalog('breed'))
        .mockReturnValueOnce(
          throwError(
            () =>
              new HttpErrorResponse({
                status: 409,
                error: { code: 'CAT_CATALOG_TEXT_CONFIRMATION_REQUIRED', fields: { breed } },
              }),
          ),
        )
        .mockReturnValueOnce(of(undefined));
      const root = openReview();
      adjust();
      await chooseCatalog('breed', breed);
      const approve = root.querySelector<HTMLButtonElement>('button[type="submit"]')!;
      approve.click();
      catalog.set({
        ...initialCatalog,
        breed: homonym ? [{ name: breed, id: 'homonym' }] : [],
      });
      fixture.detectChanges();
      expect(approve.disabled).toBe(true);
      const keepText = await TestbedHarnessEnvironment.loader(fixture).getHarness(
        MatButtonHarness.with({ text: 'Conservar el texto original' }),
      );
      await keepText.click();
      expect(approve.disabled).toBe(false);
      approve.click();
      await fixture.whenStable();
      expect(api.approve).toHaveBeenCalledTimes(2);
      expect(api.approve.mock.lastCall?.[1]).toMatchObject({
        catalogOptionIds: { breed: 'old-breed' },
        unavailableCatalogFields: ['breed'],
      });
      expect(document.querySelector('mat-dialog-content')?.textContent).toContain(breed);
      await chooseDiscardAction('Guardar como texto');
      expect(api.approve).toHaveBeenLastCalledWith(
        item.id,
        expect.objectContaining({
          fields: { breed },
          confirmedCatalogText: { breed },
          catalogOptionIds: { breed: 'old-breed' },
          unavailableCatalogFields: ['breed'],
          photoIds: ['photo-1'],
        }),
      );
    },
  );

  it('keeps the selected variety scope for text and asks for a new choice if the ID is restored', async () => {
    api.getReview.mockReturnValue(
      of({
        ...conflicting,
        current: { foodBrand: 'Current Food' },
        currentFoodBrandId: 'brand-2',
        proposed: { foodBrand: 'Proposed Food', foodDetail: 'Chicken' },
        proposedFoodDetailBrand: 'Proposed Food',
        conflictFields: [],
      }),
    );
    varieties.set([
      ...initialVarieties,
      { id: 'old-variety', name: 'Chicken', brandId: 'brand-2' },
    ]);
    api.approve
      .mockReturnValueOnce(rejectCatalog('foodDetail'))
      .mockReturnValueOnce(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 409,
              error: {
                code: 'CAT_CATALOG_TEXT_CONFIRMATION_REQUIRED',
                fields: { foodDetail: 'Chicken' },
              },
            }),
        ),
      )
      .mockReturnValueOnce(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 409,
              error: {
                code: 'CAT_CATALOG_SELECTION_CHANGED',
                field: 'foodDetail',
                reason: 'selectAgain',
              },
            }),
        ),
      )
      .mockReturnValueOnce(of(undefined));

    const root = openReview();
    adjust();
    changeControl('decision-foodBrand', 'keep');
    changeControl('decision-foodDetail', 'apply');
    await chooseCatalog('foodDetail', 'Chicken');
    const approve = root.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    approve.click();
    varieties.set([...initialVarieties, { id: 'homonym', name: 'Chicken', brandId: 'brand-2' }]);
    fixture.detectChanges();
    expect(approve.disabled).toBe(true);

    const loader = TestbedHarnessEnvironment.loader(fixture);
    await (
      await loader.getHarness(MatButtonHarness.with({ text: 'Conservar el texto original' }))
    ).click();
    approve.click();
    await fixture.whenStable();
    expect(api.approve.mock.lastCall?.[1]).toMatchObject({
      fields: { foodDetail: 'Chicken' },
      foodVarietyId: 'old-variety',
      foodVarietyBrandId: 'brand-2',
      unavailableCatalogFields: ['foodDetail'],
    });

    varieties.set([
      ...initialVarieties,
      { id: 'old-variety', name: 'Restored Chicken', brandId: 'brand-2' },
    ]);
    await chooseDiscardAction('Guardar como texto');
    expect(approve.disabled).toBe(true);
    expect(
      await loader.getAllHarnesses(MatButtonHarness.with({ text: 'Conservar el texto original' })),
    ).toEqual([]);
    expect(api.getReview).toHaveBeenCalledTimes(1);
    await chooseCatalog('foodDetail', 'Restored Chicken');
    approve.click();
    expect(api.approve.mock.lastCall?.[1]).toMatchObject({
      fields: { foodDetail: 'Restored Chicken' },
      foodVarietyId: 'old-variety',
      foodVarietyBrandId: 'brand-2',
    });
    expect(api.approve.mock.lastCall?.[1]).not.toHaveProperty('unavailableCatalogFields');
    expect(api.approve.mock.lastCall?.[1]).not.toHaveProperty('confirmedCatalogText');
  });

  function openReview(): HTMLElement {
    const root = fixture.nativeElement as HTMLElement;
    root.querySelector<HTMLButtonElement>('[data-review-item]')!.click();
    fixture.detectChanges();
    return root;
  }

  function rejectCatalog(field: string) {
    return throwError(
      () =>
        new HttpErrorResponse({
          status: 409,
          error: { code: 'CAT_INTAKE_CATALOG_CHANGED', field },
        }),
    );
  }

  async function chooseCatalog(name: string, value: string): Promise<void> {
    const loader = TestbedHarnessEnvironment.loader(fixture);
    const option = await loader.getHarness(
      MatAutocompleteHarness.with({ selector: `[name="${name}"]` }),
    );
    await option.focus();
    if ((await option.getValue()) !== value) {
      await option.clear();
      await option.enterText(value);
    }
    await option.selectOption({ text: value });
    fixture.detectChanges();
  }

  function adjust(): void {
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('[data-adjust]')!
      .click();
    fixture.detectChanges();
  }

  function changeControl(name: string, value: string, event = 'change'): void {
    const root = fixture.nativeElement as HTMLElement;
    const control = root.querySelector<HTMLInputElement | HTMLSelectElement>(`[name="${name}"]`)!;
    control.value = value;
    control.dispatchEvent(new Event(event));
    fixture.detectChanges();
  }

  async function chooseDiscardAction(label: string): Promise<void> {
    await fixture.whenStable();
    const actions = document.querySelectorAll<HTMLButtonElement>('mat-dialog-actions button');
    const button = [...actions].find((action) => action.textContent.trim() === label);
    expect(button).toBeDefined();
    button!.click();
    await fixture.whenStable();
    fixture.detectChanges();
  }
});
