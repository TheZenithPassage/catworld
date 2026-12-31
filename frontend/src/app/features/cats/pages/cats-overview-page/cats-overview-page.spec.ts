import { I18nService } from '../../../../core/i18n/i18n.service';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { EMPTY, of, Subject } from 'rxjs';
import { vi } from 'vitest';
import { EntityDetailDialogService } from '../../../../shared/entity-detail/entity-detail-dialog.service';
import { CatApiService } from '../../services/cat-api.service';
import { CatsOverviewPage } from './cats-overview-page';
describe('CatsOverviewPage paging and photos', () => {
  let callback: IntersectionObserverCallback;
  const observe = vi.fn(),
    disconnect = vi.fn(),
    unobserve = vi.fn();
  const createObserver = vi.fn();
  const api = { getCatOverview: vi.fn(), getFramedCatPhoto: vi.fn() };
  beforeEach(async () => {
    vi.clearAllMocks();
    api.getCatOverview.mockReturnValue(of({ items: [], page: 0, pageSize: 10, totalElements: 0 }));
    globalThis.IntersectionObserver = class {
      constructor(cb: IntersectionObserverCallback) {
        createObserver();
        callback = cb;
      }
      observe = observe;
      disconnect = disconnect;
      unobserve = unobserve;
    } as any;
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:cat');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    await TestBed.configureTestingModule({
      imports: [CatsOverviewPage],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        { provide: CatApiService, useValue: api },
        { provide: EntityDetailDialogService, useValue: { open: () => EMPTY } },
      ],
    }).compileComponents();
  });
  it('keeps a failed read translated until retry succeeds', () => {
    const failed = new Subject<any>();
    const retry = new Subject<any>();
    api.getCatOverview.mockReturnValueOnce(failed).mockReturnValueOnce(retry);
    const f = TestBed.createComponent(CatsOverviewPage);
    f.detectChanges();
    failed.error(new Error('unavailable'));
    const i18n = TestBed.inject(I18nService);
    const calls = api.getCatOverview.mock.calls.length;
    for (const language of ['es', 'en', 'es'] as const) {
      i18n.language.set(language);
      f.detectChanges();
      const state = f.nativeElement.querySelector('app-ui-state');
      expect(state.textContent).toContain(f.componentInstance.text().cats.overview.errorLoading);
      expect(state.textContent).toContain(f.componentInstance.text().cats.overview.retry);
      expect(api.getCatOverview).toHaveBeenCalledTimes(calls);
    }
    f.nativeElement.querySelector('app-ui-state button').click();
    expect(api.getCatOverview).toHaveBeenCalledTimes(calls + 1);
    retry.next({ items: [], page: 0, pageSize: 10, totalElements: 0 });
    f.detectChanges();
    expect(f.componentInstance.error()).toBeNull();
  });
  it('invalidates an in-flight overview response before the search debounce fires', () => {
    vi.useFakeTimers();
    const initial = new Subject<any>();
    api.getCatOverview.mockReturnValueOnce(initial).mockReturnValueOnce(
      of({
        items: [{ id: 'new', name: 'New', ownerId: 'o', ownerName: 'Ada', hasPhoto: false }],
        page: 0,
        pageSize: 10,
        totalElements: 1,
      }),
    );
    const f = TestBed.createComponent(CatsOverviewPage);
    f.detectChanges();
    vi.runAllTimers();
    expect(api.getCatOverview).toHaveBeenCalledTimes(1);
    f.componentInstance.setSearchText('N');
    initial.next({
      items: [{ id: 'old', name: 'Old', ownerId: 'o', ownerName: 'Ada', hasPhoto: false }],
      page: 4,
      pageSize: 10,
      totalElements: 41,
    });
    expect(f.componentInstance.cats()).toEqual([]);
    expect(f.componentInstance.page()).toBe(0);
    vi.advanceTimersByTime(299);
    expect(api.getCatOverview).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(api.getCatOverview).toHaveBeenLastCalledWith(0, 'N');
    expect(f.componentInstance.cats()[0].name).toBe('New');
    vi.useRealTimers();
  });
  it('clamps a non-zero page to zero when the matching population becomes empty', () => {
    vi.useFakeTimers();
    api.getCatOverview
      .mockReturnValueOnce(of({ items: [], page: 0, pageSize: 10, totalElements: 0 }))
      .mockReturnValueOnce(of({ items: [], page: 3, pageSize: 10, totalElements: 0 }))
      .mockReturnValueOnce(of({ items: [], page: 0, pageSize: 10, totalElements: 0 }));
    const f = TestBed.createComponent(CatsOverviewPage);
    f.detectChanges();
    vi.runAllTimers();
    f.componentInstance.loadCats(3);
    expect(api.getCatOverview).toHaveBeenLastCalledWith(0, '');
    expect(f.componentInstance.page()).toBe(0);
    expect(f.componentInstance.totalElements()).toBe(0);
    vi.useRealTimers();
  });
  it('cancels pending search and active overview work when destroyed', () => {
    vi.useFakeTimers();
    const initial = new Subject<any>();
    const active = new Subject<any>();
    api.getCatOverview.mockReturnValueOnce(initial).mockReturnValueOnce(active);
    const f = TestBed.createComponent(CatsOverviewPage);
    f.componentInstance.loadCats();
    f.componentInstance.setSearchText('M');
    f.componentInstance.loadCats(0);
    expect(active.observed).toBe(true);
    f.destroy();
    expect(active.observed).toBe(false);
    vi.advanceTimersByTime(300);
    expect(api.getCatOverview).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
  it('cancels deferred photo observation when destroyed', () => {
    vi.useFakeTimers();
    api.getCatOverview.mockReturnValue(
      of({
        items: [{ id: 'c', name: 'Milo', ownerId: 'o', ownerName: 'Ada', hasPhoto: true }],
        page: 0,
        pageSize: 10,
        totalElements: 1,
      }),
    );
    const f = TestBed.createComponent(CatsOverviewPage);
    f.componentInstance.loadCats();
    f.detectChanges();
    f.destroy();
    vi.runAllTimers();
    expect(createObserver).not.toHaveBeenCalled();
    expect(api.getFramedCatPhoto).not.toHaveBeenCalled();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
  it('cancels an in-flight photo before it can create a Blob URL after destruction', () => {
    vi.useFakeTimers();
    const photo = new Subject<{
      blob: Blob;
      frame: { frameX: number; frameY: number; frameZoom: number };
    }>();
    api.getCatOverview.mockReturnValue(
      of({
        items: [{ id: 'c', name: 'Milo', ownerId: 'o', ownerName: 'Ada', hasPhoto: true }],
        page: 0,
        pageSize: 10,
        totalElements: 1,
      }),
    );
    api.getFramedCatPhoto.mockReturnValue(photo);
    const f = TestBed.createComponent(CatsOverviewPage);
    f.detectChanges();
    vi.runAllTimers();
    f.detectChanges();
    vi.runAllTimers();
    const target = f.nativeElement.querySelector('[data-cat-photo="true"]');
    callback(
      [{ isIntersecting: true, target } as IntersectionObserverEntry],
      {} as IntersectionObserver,
    );
    expect(photo.observed).toBe(true);
    f.destroy();
    expect(photo.observed).toBe(false);
    photo.next({ blob: new Blob(['x']), frame: { frameX: 20, frameY: 50, frameZoom: 125 } });
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
  it('shows the ordinary empty state when an effective search probes a globally empty population', () => {
    vi.useFakeTimers();
    api.getCatOverview
      .mockReturnValueOnce(
        of({
          items: [{ id: 'c', name: 'Milo', ownerId: 'o', ownerName: 'Ada', hasPhoto: false }],
          page: 0,
          pageSize: 10,
          totalElements: 1,
        }),
      )
      .mockReturnValueOnce(of({ items: [], page: 0, pageSize: 10, totalElements: 0 }))
      .mockReturnValueOnce(of({ items: [], page: 0, pageSize: 10, totalElements: 0 }));
    const f = TestBed.createComponent(CatsOverviewPage);
    f.detectChanges();
    vi.runAllTimers();
    f.componentInstance.setSearchText(' Missing ');
    vi.advanceTimersByTime(300);
    f.detectChanges();
    expect(api.getCatOverview).toHaveBeenNthCalledWith(2, 0, 'Missing');
    expect(api.getCatOverview).toHaveBeenNthCalledWith(3, 0, '');
    expect(f.componentInstance.globallyEmpty()).toBe(true);
    expect(f.nativeElement.querySelector('app-ui-state').textContent).toContain(
      f.componentInstance.text().cats.overview.empty,
    );
    vi.useRealTimers();
  });
  it('shows the filtered empty state when an unfiltered Cat probe finds records', () => {
    vi.useFakeTimers();
    api.getCatOverview
      .mockReturnValueOnce(
        of({
          items: [{ id: 'c', name: 'Milo', ownerId: 'o', ownerName: 'Ada', hasPhoto: false }],
          page: 0,
          pageSize: 10,
          totalElements: 1,
        }),
      )
      .mockReturnValueOnce(of({ items: [], page: 0, pageSize: 10, totalElements: 0 }))
      .mockReturnValueOnce(
        of({
          items: [{ id: 'c', name: 'Milo', ownerId: 'o', ownerName: 'Ada', hasPhoto: false }],
          page: 0,
          pageSize: 10,
          totalElements: 1,
        }),
      );
    const f = TestBed.createComponent(CatsOverviewPage);
    f.detectChanges();
    vi.runAllTimers();
    f.componentInstance.setSearchText('Missing');
    vi.advanceTimersByTime(300);
    f.detectChanges();
    expect(f.componentInstance.globallyEmpty()).toBe(false);
    expect(f.nativeElement.querySelector('app-ui-state').textContent).toContain(
      f.componentInstance.text().cats.overview.emptyFiltered,
    );
    vi.useRealTimers();
  });
  it('cancels a stale Cat empty-state probe before a newer search can be overwritten', () => {
    vi.useFakeTimers();
    const staleProbe = new Subject<any>();
    api.getCatOverview
      .mockReturnValueOnce(
        of({
          items: [{ id: 'c', name: 'Milo', ownerId: 'o', ownerName: 'Ada', hasPhoto: false }],
          page: 0,
          pageSize: 10,
          totalElements: 1,
        }),
      )
      .mockReturnValueOnce(of({ items: [], page: 0, pageSize: 10, totalElements: 0 }))
      .mockReturnValueOnce(staleProbe)
      .mockReturnValueOnce(
        of({
          items: [{ id: 'n', name: 'New', ownerId: 'o', ownerName: 'Ada', hasPhoto: false }],
          page: 0,
          pageSize: 10,
          totalElements: 1,
        }),
      );
    const f = TestBed.createComponent(CatsOverviewPage);
    f.detectChanges();
    vi.runAllTimers();
    f.componentInstance.setSearchText('Missing');
    vi.advanceTimersByTime(300);
    expect(staleProbe.observed).toBe(true);
    f.componentInstance.setSearchText('New');
    expect(staleProbe.observed).toBe(false);
    vi.advanceTimersByTime(300);
    staleProbe.next({ items: [], page: 0, pageSize: 10, totalElements: 0 });
    expect(f.componentInstance.cats()[0].name).toBe('New');
    expect(f.componentInstance.globallyEmpty()).toBe(false);
    vi.useRealTimers();
  });
  it('treats whitespace-only Cat search text as unfiltered', () => {
    vi.useFakeTimers();
    const f = TestBed.createComponent(CatsOverviewPage);
    f.detectChanges();
    vi.runAllTimers();
    f.componentInstance.setSearchText('   ');
    vi.advanceTimersByTime(300);
    expect(api.getCatOverview).toHaveBeenLastCalledWith(0, '');
    expect(api.getCatOverview).toHaveBeenCalledTimes(2);
    expect(f.componentInstance.globallyEmpty()).toBe(true);
    vi.useRealTimers();
  });
  it('debounces remote search and loads a Blob only when visible', () => {
    vi.useFakeTimers();
    const photo = new Subject<{
      blob: Blob;
      frame: { frameX: number; frameY: number; frameZoom: number };
    }>();
    api.getCatOverview.mockReturnValue(
      of({
        items: [{ id: 'c', name: 'Milo', ownerId: 'o', ownerName: 'Ada', hasPhoto: true }],
        page: 0,
        pageSize: 10,
        totalElements: 1,
      }),
    );
    api.getFramedCatPhoto.mockReturnValue(photo);
    const f = TestBed.createComponent(CatsOverviewPage);
    f.detectChanges();
    vi.runAllTimers();
    f.detectChanges();
    vi.runAllTimers();
    expect(observe).toHaveBeenCalled();
    const target = f.nativeElement.querySelector('[data-cat-photo="true"]');
    callback(
      [{ isIntersecting: true, target } as IntersectionObserverEntry],
      {} as IntersectionObserver,
    );
    expect(api.getFramedCatPhoto).toHaveBeenCalledWith('c');
    photo.next({ blob: new Blob(['x']), frame: { frameX: 20, frameY: 50, frameZoom: 125 } });
    expect(f.componentInstance.photos()['c']?.url).toBe('blob:cat');
    f.componentInstance.setSearchText('A');
    vi.advanceTimersByTime(300);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:cat');
    expect(api.getCatOverview).toHaveBeenLastCalledWith(0, 'A');
    vi.useRealTimers();
  });
  it('keeps nested Owner activation from opening the Cat', async () => {
    vi.useFakeTimers();
    api.getCatOverview.mockReturnValue(
      of({
        items: [{ id: 'c', name: 'Milo', ownerId: 'o', ownerName: 'Ada', hasPhoto: false }],
        page: 0,
        pageSize: 10,
        totalElements: 1,
      }),
    );
    const details = TestBed.inject(EntityDetailDialogService);
    const spy = vi.spyOn(details, 'open');
    const f = TestBed.createComponent(CatsOverviewPage);
    f.detectChanges();
    vi.runAllTimers();
    f.detectChanges();
    const ownerLink = f.nativeElement.querySelector('.owner-search-link') as HTMLAnchorElement;
    ownerLink.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }));
    expect(spy).not.toHaveBeenCalled();
    expect(f.nativeElement.querySelector('mat-paginator')).not.toBeNull();
    f.componentInstance.activateCat(
      { key: 'Enter', preventDefault: vi.fn() } as unknown as KeyboardEvent,
      { id: 'c', name: 'Milo', ownerId: 'o', ownerName: 'Ada', hasPhoto: false },
    );
    expect(spy).toHaveBeenCalledWith({ entityType: 'cat', entityId: 'c' });
    vi.useRealTimers();
  });
});
