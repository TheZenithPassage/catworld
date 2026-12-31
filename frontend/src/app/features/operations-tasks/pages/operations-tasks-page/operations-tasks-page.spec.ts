import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { OverlayContainer } from '@angular/cdk/overlay';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { EMPTY, Subject } from 'rxjs';

import { I18nService } from '../../../../core/i18n/i18n.service';
import { BACKGROUND_READ } from '../../../../core/auth/background-read';
import { AuthSessionService } from '../../../../core/auth/auth-session.service';
import { EntityDetailDialogService } from '../../../../shared/entity-detail/entity-detail-dialog.service';
import {
  OperationsTask,
  OperationsTaskBucket,
} from '../../data-access/operations-task-api.service';
import { OperationsTasksPage } from './operations-tasks-page';

describe('OperationsTasksPage', () => {
  const url = '/api/operations/tasks';
  const owner = {
    id: '00000000-0000-0000-0000-000000000011',
    fullName: 'Example Owner',
    currentCats: [{ id: '00000000-0000-0000-0000-000000000012', name: 'Clementine' }],
  };
  const stay = {
    id: '00000000-0000-0000-0000-000000000013',
    startAt: '2026-11-14T12:00',
    endAt: '2026-11-15T12:00',
    status: 'RESERVED',
    ownerName: owner.fullName,
    ownerDeceased: false,
    cats: owner.currentCats,
  };
  const stayLookupUrl = '/api/stays/' + stay.id + '/lookup';
  const task: OperationsTask = {
    id: '00000000-0000-0000-0000-000000000014',
    description: 'Prepare a clean carrier',
    dueDate: '2026-11-14',
    stayId: stay.id,
    ownerId: null,
    catId: null,
    bucket: 'TODAY',
    revision: 0,
    created: {
      actorId: '00000000-0000-0000-0000-000000000015',
      username: 'staff-example',
      at: '2026-11-14T11:00:00Z',
    },
    lastTransition: null,
  };

  let fixture: ComponentFixture<OperationsTasksPage>;
  let http: HttpTestingController;
  let host: HTMLElement;
  let overlay: HTMLElement;
  let openDetail: ReturnType<typeof vi.fn>;
  let resumed: Subject<void>;

  beforeEach(async () => {
    openDetail = vi.fn(() => EMPTY);
    resumed = new Subject<void>();
    await TestBed.configureTestingModule({
      imports: [OperationsTasksPage],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: EntityDetailDialogService, useValue: { open: openDetail } },
        { provide: AuthSessionService, useValue: { sessionResumed: resumed } },
      ],
    }).compileComponents();
    TestBed.inject(I18nService).language.set('en');
    http = TestBed.inject(HttpTestingController);
    overlay = TestBed.inject(OverlayContainer).getContainerElement();
    fixture = TestBed.createComponent(OperationsTasksPage);
    host = fixture.nativeElement;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
    vi.restoreAllMocks();
    http.verify();
    localStorage.removeItem('catworld.language');
  });

  it('starts with open tasks grouped and filters each of the six tabs', () => {
    const examples: [string, OperationsTaskBucket][] = [
      ['Today', 'TODAY'],
      ['Overdue', 'OVERDUE'],
      ['Upcoming', 'UPCOMING'],
      ['No due date', 'UNDATED'],
      ['Resolved', 'RESOLVED'],
    ];
    expectList(
      examples.map(([label, bucket]) => ({
        ...task,
        id: bucket,
        description: 'Example ' + label,
        bucket,
      })),
    );

    expect(tabs().map((tab) => tab.textContent!.trim())).toEqual([
      'All',
      ...examples.map(([label]) => label),
    ]);
    expect(activeTab()).toBe('All');
    expect(host.querySelector('form')).toBeNull();
    expect(host.textContent).not.toContain('Example Resolved');
    expect(host.querySelector('#task-group-OVERDUE')?.parentElement?.textContent).toContain(
      'Example Overdue',
    );

    for (const [label] of examples) {
      selectTab(label);
      expect(host.textContent).toContain('Example ' + label);
      expect(host.querySelectorAll('.task-item')).toHaveLength(1);
    }
    http.expectNone({ method: 'GET', url });
  });

  it('labels the task deadline separately from the linked stay dates', () => {
    const dueDate = '2026-11-18';
    expectList([{ ...task, dueDate }]);
    const deadline = host.querySelector<HTMLTimeElement>(`time[datetime="${dueDate}"]`)!;
    const stayContext = host.querySelector('.task-stay-link');

    expect(deadline.parentElement?.textContent).toContain('Due date');
    expect(stayContext?.textContent).toContain('Clementine');
    expect(stayContext?.textContent).not.toContain(deadline.textContent?.trim());
  });

  it('creates a linked task in the modal and opens its existing stay detail', async () => {
    expectList([]);
    const dialog = await openTaskDialog();
    const linkInput = dialog.querySelector<HTMLInputElement>('input[name="taskLinkLookup"]')!;
    linkInput.focus();
    input(dialog, 'input[name="taskLinkLookup"]', 'Clementine');
    expect(dialog.querySelector('[role="status"]')?.textContent).toContain('Searching…');
    expect(linkInput.getAttribute('aria-expanded')).toBe('false');
    const lookup = await vi.waitFor(() =>
      http.expectOne(
        (request) =>
          request.url === url + '/link-options' && request.params.get('q') === 'Clementine',
      ),
    );
    lookup.flush({
      owners: { items: [owner], hasMore: false },
      cats: {
        items: [{ ...owner.currentCats[0], ownerId: owner.id, ownerName: owner.fullName }],
        hasMore: false,
      },
      stays: { items: [stay], hasMore: true },
      ownersFirst: false,
    });
    TestBed.tick();
    expect(
      Array.from(overlay.querySelectorAll('.mat-mdc-optgroup-label')).map((label) =>
        label.textContent?.trim(),
      ),
    ).toEqual(['Cats', 'Owners', 'Stays']);
    expect(overlay.querySelector('mat-optgroup:last-of-type .link-option')?.textContent).toContain(
      '12:00',
    );
    const panel = overlay.querySelector('.operations-task-link-options');
    expect(panel).not.toBeNull();
    overlay.querySelector<HTMLElement>('.link-more')!.click();
    http
      .expectOne(
        (request) =>
          request.url === url + '/link-options' &&
          request.params.get('group') === 'STAY' &&
          request.params.get('page') === '1',
      )
      .flush({
        stays: { items: [{ ...stay, id: 'older-stay', status: 'CHECKED_OUT' }], hasMore: false },
      });
    await vi.waitFor(() => {
      TestBed.tick();
      expect(overlay.querySelectorAll('mat-optgroup:last-of-type [role="option"]')).toHaveLength(2);
    });
    expect(overlay.querySelector('.operations-task-link-options')).toBe(panel);
    overlay.querySelector<HTMLElement>('mat-optgroup:last-of-type [role="option"]')!.click();
    TestBed.tick();
    await fixture.whenStable();
    expect(dialog.querySelector('.selected-task-link')?.textContent).toContain('Stay ·');
    expect(dialog.querySelector('.selected-task-link')?.textContent).toContain('Example Owner');
    expect(document.activeElement).toBe(dialog.querySelector('.selected-task-link'));

    input(dialog, 'textarea', '  Prepare a clean carrier  ');
    input(dialog, 'input[name="dueDate"]', '2026-11-14');
    submit(dialog);

    const request = http.expectOne({ method: 'POST', url });
    expect(request.request.body).toEqual({
      description: task.description,
      dueDate: task.dueDate,
      stayId: stay.id,
      ownerId: null,
      catId: null,
    });
    request.flush(null, { status: 404, statusText: 'Not Found' });
    TestBed.tick();
    expect(dialog.textContent).toContain('That cat, owner or stay is no longer available.');
    expect(dialog.querySelector('a[target="_blank"]')).toBeNull();
    expect(dialog.querySelector<HTMLTextAreaElement>('textarea')!.value).toContain(
      'Prepare a clean carrier',
    );
    submit(dialog);
    http.expectOne({ method: 'POST', url }).flush(task, { status: 201, statusText: 'Created' });
    await vi.waitFor(() => expect(overlay.querySelector('[role="dialog"]')).toBeNull());
    expectList([task]);

    expect(activeTab()).toBe('All');
    expect(host.textContent).toContain(task.description);
    expect(host.querySelector('.task-stay-link')?.textContent).toContain(
      'Stay · Clementine · Example Owner',
    );
    clickAction('View stay');
    expect(openDetail).toHaveBeenCalledWith({ entityType: 'stay', entityId: stay.id });
  });

  it('keeps overlong instructions and clears each error when the field is corrected', async () => {
    expectList([]);
    const dialog = await openTaskDialog();
    const description = 'a'.repeat(500);
    const excess = description + ' and check the medication';
    const field = dialog.querySelector('textarea')!;
    expect(field.hasAttribute('maxlength')).toBe(false);
    input(dialog, 'textarea', excess);
    submit(dialog);
    TestBed.tick();
    http.expectNone({ method: 'POST', url });
    expect(field.value).toBe(excess);
    expect(dialog.textContent).toContain('Enter at most 500 characters.');

    input(dialog, 'textarea', description);
    input(dialog, '[data-part="day"]', '31');
    input(dialog, '[data-part="month"]', '02');
    input(dialog, '[data-part="year"]', '2027');
    submit(dialog);
    TestBed.tick();
    http.expectNone({ method: 'POST', url });
    expect(dialog.querySelectorAll('mat-error, [role="alert"]')).toHaveLength(1);
    expect(document.activeElement).toBe(dialog.querySelector('[data-part="day"]'));

    input(dialog, '[data-part="month"]', '01');
    expect(dialog.querySelector('mat-error, [role="alert"]')).toBeNull();
    submit(dialog);
    const request = http.expectOne({ method: 'POST', url });
    expect(request.request.body).toMatchObject({ description, dueDate: '2027-01-31' });
    request.flush({ ...task, ...request.request.body });
    await vi.waitFor(() => expect(overlay.querySelector('[role="dialog"]')).toBeNull());
    expectList([]);
  });

  it('opens the existing owner and cat detail dialogs for direct links', () => {
    expectList([
      { ...task, id: 'owner-task', stayId: null, ownerId: owner.id },
      { ...task, id: 'cat-task', stayId: null, catId: owner.currentCats[0].id },
    ]);
    clickAction('View owner');
    expect(openDetail).toHaveBeenCalledWith({ entityType: 'owner', entityId: owner.id });
    clickAction('View cat');
    expect(openDetail).toHaveBeenCalledWith({
      entityType: 'cat',
      entityId: owner.currentCats[0].id,
    });
  });

  it('keeps the failed draft and switches tabs when the new task would be filtered out', async () => {
    expectList([]);
    selectTab('Today');
    const dialog = await openTaskDialog();
    input(dialog, 'textarea', 'Call the family');
    submit(dialog);

    const request = http.expectOne({ method: 'POST', url });
    expect(request.request.body).toEqual({
      description: 'Call the family',
      dueDate: null,
      stayId: null,
      ownerId: null,
      catId: null,
    });
    request.flush(null, { status: 500, statusText: 'Failed' });
    TestBed.tick();
    expect(dialog.querySelector<HTMLTextAreaElement>('textarea')!.value).toBe('Call the family');
    expect(dialog.textContent).toContain('We could not confirm whether the task was created.');
    const review = dialog.querySelector<HTMLAnchorElement>('a[target="_blank"]')!;
    expect(review.getAttribute('href')).toBe('/operations/tasks');
    expect(review.textContent).toContain('Review tasks in another tab');
    expect(document.activeElement).toBe(dialog.querySelector('[role="alert"]'));

    submit(dialog);
    const undated: OperationsTask = {
      ...task,
      description: 'Call the family',
      dueDate: null,
      stayId: null,
      bucket: 'UNDATED',
    };
    http.expectOne({ method: 'POST', url }).flush(undated);
    await vi.waitFor(() => expect(overlay.querySelector('[role="dialog"]')).toBeNull());
    expectList([undated]);
    expect(activeTab()).toBe('No due date');
    expect(host.textContent).toContain(undated.description);
  });

  it('keeps the selected tab while resolving and reopening with the current revision', () => {
    expectList([task]);
    selectTab('Today');
    clickAction('Resolve');
    const resolutionUrl = url + '/' + task.id + '/resolution';
    const resolve = http.expectOne({ method: 'PUT', url: resolutionUrl });
    expect(resolve.request.body).toEqual({ resolved: true, revision: 0 });
    const resolved: OperationsTask = {
      ...task,
      bucket: 'RESOLVED',
      revision: 1,
      lastTransition: { ...task.created, username: 'admin-example' },
    };
    resolve.flush(resolved);
    expectList([resolved]);
    expect(activeTab()).toBe('Today');
    expect(host.textContent).not.toContain(task.description);

    selectTab('Resolved');
    expect(host.textContent).toContain('Resolved by admin-example');
    clickAction('Reopen');
    const reopen = http.expectOne({ method: 'PUT', url: resolutionUrl });
    expect(reopen.request.body).toEqual({ resolved: false, revision: 1 });
    const reopened = { ...task, revision: 2, lastTransition: task.created };
    reopen.flush(reopened);
    expectList([reopened]);
    expect(activeTab()).toBe('Resolved');
    selectTab('Today');
    expect(host.textContent).toContain('Reopened by staff-example');
  });

  it('keeps keyboard focus while resolving and returns it to the next task in the tab', async () => {
    const nextTask = { ...task, id: 'next-task', description: 'Check the vaccine record' };
    expectList([task, nextTask]);
    selectTab('Today');
    const current = host.querySelector<HTMLButtonElement>(`[data-task-id="${task.id}"]`)!;
    current.focus();
    current.click();
    fixture.detectChanges();
    expect(document.activeElement).toBe(current);
    expect(current.getAttribute('aria-disabled')).toBe('true');
    current.click();
    const resolved: OperationsTask = { ...task, bucket: 'RESOLVED', revision: 1 };
    http.expectOne({ method: 'PUT', url: url + '/' + task.id + '/resolution' }).flush(resolved);
    expectList([resolved, nextTask]);
    await fixture.whenStable();
    expect(document.activeElement).toBe(host.querySelector('[data-task-id="next-task"]'));
    expect(activeTab()).toBe('Today');
  });

  it.each(['TODAY', 'RESOLVED'] as const)(
    'keeps a failed resolution beside its %s task and retains focus',
    (bucket) => {
      const currentTask = { ...task, stayId: null, bucket };
      const other = { ...currentTask, id: 'other', description: 'Another task' };
      expectList([other, currentTask]);
      selectTab(bucket === 'TODAY' ? 'Today' : 'Resolved');
      const action = host.querySelector<HTMLButtonElement>(`[data-task-id="${task.id}"]`)!;
      action.focus();
      action.click();
      http.expectOne({ method: 'PUT', url: url + '/' + task.id + '/resolution' }).flush(null, {
        status: 503,
        statusText: 'Unavailable',
      });
      fixture.detectChanges();
      const row = action.closest('li')!;
      expect(row.querySelector('[role="alert"]')?.textContent).toContain('Could not update');
      expect(host.querySelectorAll('[role="alert"]')).toHaveLength(1);
      expect(document.activeElement).toBe(action);
      expect(
        host
          .querySelector('[data-task-id="other"]')!
          .closest('li')!
          .querySelector('[role="alert"]'),
      ).toBeNull();
      selectTab(bucket === 'TODAY' ? 'Resolved' : 'Today');
      expect(host.querySelector('[role="alert"]')).toBeNull();
      selectTab(bucket === 'TODAY' ? 'Today' : 'Resolved');
      host.querySelector<HTMLButtonElement>(`[data-task-id="${task.id}"]`)!.click();
      fixture.detectChanges();
      expect(host.querySelector('[role="alert"]')).toBeNull();
      http.expectOne({ method: 'PUT', url: url + '/' + task.id + '/resolution' }).flush({
        ...currentTask,
        bucket: bucket === 'TODAY' ? 'RESOLVED' : 'TODAY',
      });
      expectList([other]);
    },
  );

  it('blocks the stale action until a failed refresh can be retried', () => {
    expectList([task]);
    clickAction('Resolve');
    const resolutionUrl = url + '/' + task.id + '/resolution';
    http.expectOne({ method: 'PUT', url: resolutionUrl }).flush(null, {
      status: 409,
      statusText: 'Conflict',
    });
    const action = host.querySelector<HTMLButtonElement>(`[data-task-id="${task.id}"]`)!;
    fixture.detectChanges();
    expect(action.getAttribute('aria-disabled')).toBe('true');
    http.expectOne({ method: 'GET', url }).flush(null, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(action.getAttribute('aria-disabled')).toBe('true');
    expect(host.textContent).toContain('Could not confirm its status.');
    action.click();
    http.expectNone({ method: 'PUT', url: resolutionUrl });

    Array.from(host.querySelectorAll('button'))
      .find((button) => button.textContent?.trim() === 'Retry')!
      .click();
    expectList([{ ...task, revision: 2, lastTransition: task.created }]);
    expect(host.textContent).toContain('The task changed. Review the updated list.');
    action.click();
    const resolve = http.expectOne({ method: 'PUT', url: resolutionUrl });
    expect(resolve.request.body).toEqual({ resolved: true, revision: 2 });
    resolve.flush({ ...task, revision: 3, bucket: 'RESOLVED' });
    expectList([{ ...task, revision: 3, bucket: 'RESOLVED' }]);
  });

  it('explains a conflict separately when the refreshed task leaves the tab', async () => {
    const previous = { ...task, id: 'previous', stayId: null };
    const current = { ...task, stayId: null };
    expectList([previous, current]);
    selectTab('Today');
    const action = host.querySelector<HTMLButtonElement>(`[data-task-id="${task.id}"]`)!;
    action.focus();
    action.click();
    http.expectOne({ method: 'PUT', url: url + '/' + task.id + '/resolution' }).flush(null, {
      status: 409,
      statusText: 'Conflict',
    });
    expectList([previous, { ...current, bucket: 'RESOLVED', revision: 1 }]);
    expect(host.querySelector(`[data-practice="task-row-${task.id}"]`)).toBeNull();
    const notice = host.querySelector('.task-conflict-notice')!;
    expect(notice.textContent).toContain(current.description);
    expect(notice.textContent).toContain('The task changed. Review the updated list.');
    expect(notice.textContent).toContain('Resolved');
    expect(host.querySelectorAll('[role="alert"]')).toHaveLength(1);
    await fixture.whenStable();
    expect(document.activeElement).toBe(notice);
    const close = notice.querySelector<HTMLButtonElement>('button')!;
    close.focus();
    close.click();
    fixture.detectChanges();
    expect(document.activeElement).toBe(host.querySelector('[data-task-id="previous"]'));
    selectTab('Resolved');
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(host.querySelector(`[data-task-id="${task.id}"]`)).not.toBeNull();
  });

  it('keeps a task in its actual open group after a conflict and allows another action', () => {
    const current = { ...task, stayId: null };
    expectList([current]);
    clickAction('Resolve');
    http.expectOne({ method: 'PUT', url: url + '/' + task.id + '/resolution' }).flush(null, {
      status: 409,
      statusText: 'Conflict',
    });
    const moved = { ...current, bucket: 'UPCOMING' as const, revision: 1 };
    expectList([moved]);
    const row = host.querySelector(`[data-practice="task-row-${task.id}"]`)!;
    expect(row.closest('section')?.getAttribute('aria-labelledby')).toBe('task-group-UPCOMING');
    expect(host.querySelectorAll(`[data-practice="task-row-${task.id}"]`)).toHaveLength(1);
    row.querySelector<HTMLButtonElement>(`[data-task-id="${task.id}"]`)!.click();
    const retry = http.expectOne({ method: 'PUT', url: url + '/' + task.id + '/resolution' });
    expect(retry.request.body.revision).toBe(1);
    retry.flush({ ...moved, bucket: 'RESOLVED', revision: 2 });
    expectList([]);
  });

  it('does not show a late conflict in a different tab', () => {
    expectList([{ ...task, stayId: null }]);
    clickAction('Resolve');
    const request = http.expectOne({ method: 'PUT', url: url + '/' + task.id + '/resolution' });
    selectTab('Resolved');
    request.flush(null, { status: 409, statusText: 'Conflict' });
    expectList([{ ...task, stayId: null, bucket: 'RESOLVED', revision: 1 }]);
    expect(host.querySelector('[role="alert"]')).toBeNull();
  });

  it('does not move focus when the operator continues elsewhere while a conflict reloads', async () => {
    const current = { ...task, stayId: null };
    const other = { ...current, id: 'other', description: 'Another task' };
    expectList([current, other]);
    const action = host.querySelector<HTMLButtonElement>(`[data-task-id="${task.id}"]`)!;
    action.focus();
    action.click();
    http.expectOne({ method: 'PUT', url: url + '/' + task.id + '/resolution' }).flush(null, {
      status: 409,
      statusText: 'Conflict',
    });
    const otherAction = host.querySelector<HTMLButtonElement>('[data-task-id="other"]')!;
    otherAction.focus();
    expectList([other, { ...current, bucket: 'RESOLVED', revision: 1 }]);
    await fixture.whenStable();
    expect(document.activeElement).toBe(otherAction);
  });

  it.each([true, false])(
    'reveals the conflict after retry only when retry still has focus: %s',
    async (keepRetryFocus) => {
      const current = { ...task, stayId: null };
      const other = { ...current, id: 'other', description: 'Another task' };
      expectList([current, other]);
      clickAction('Resolve');
      http.expectOne({ method: 'PUT', url: url + '/' + task.id + '/resolution' }).flush(null, {
        status: 409,
        statusText: 'Conflict',
      });
      http.expectOne({ method: 'GET', url }).flush(null, {
        status: 503,
        statusText: 'Unavailable',
      });
      fixture.detectChanges();
      const retry = host.querySelector<HTMLButtonElement>('[data-task-load-error] button')!;
      retry.focus();
      retry.click();
      const otherAction = host.querySelector<HTMLButtonElement>('[data-task-id="other"]')!;
      if (!keepRetryFocus) otherAction.focus();
      expectList([other, { ...current, bucket: 'RESOLVED', revision: 1 }]);
      await fixture.whenStable();
      expect(document.activeElement).toBe(
        keepRetryFocus ? host.querySelector('.task-conflict-notice') : otherAction,
      );
    },
  );

  it('recovers linked stay details after failure and refreshes the dates on return', () => {
    const sameStay = { ...task, id: 'another-task' };
    const listed = [task, sameStay];
    http.expectOne({ method: 'GET', url }).flush(listed);
    fixture.detectChanges();
    http.expectOne(stayLookupUrl).flush(null, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();

    const retry = host.querySelector<HTMLButtonElement>('.task-stay-unavailable button')!;
    expect(retry.closest('li')?.textContent).toContain('Could not load the stay details.');
    retry.focus();
    retry.click();
    fixture.detectChanges();
    expect(document.activeElement).toBe(host.querySelector('.task-open-link'));
    http.expectNone(url);
    flushLinkedStay(stay.startAt);
    expect(host.querySelectorAll('.task-stay-link')).toHaveLength(2);
    expect(host.querySelector('.task-stay-link')?.textContent).toContain('12:00');
    expect(host.querySelector('.task-stay-unavailable')).toBeNull();

    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    const refresh = http.expectOne({ method: 'GET', url });
    expect(refresh.request.context.get(BACKGROUND_READ)).toBe(true);
    refresh.flush(listed);
    fixture.detectChanges();
    flushLinkedStay('2026-11-14T13:00');
    expect(host.querySelector('.task-stay-link')?.textContent).toContain('13:00');

    function flushLinkedStay(startAt: string): void {
      const request = http.expectOne(stayLookupUrl);
      expect(request.request.context.get(BACKGROUND_READ)).toBe(true);
      request.flush({ stayId: stay.id, startAt, endAt: stay.endAt, owner, cats: stay.cats });
      fixture.detectChanges();
    }
  });

  it('shows the description error only on submission and clears it while editing', async () => {
    expectList([]);
    const dialog = await openTaskDialog();
    const description = dialog.querySelector<HTMLTextAreaElement>('textarea')!;

    description.dispatchEvent(new Event('blur'));
    TestBed.tick();
    expect(description.getAttribute('aria-invalid')).not.toBe('true');
    expect(dialog.querySelector('mat-error')).toBeNull();

    input(dialog, 'textarea', '   ');
    submit(dialog);
    TestBed.tick();
    expect(description.getAttribute('aria-invalid')).toBe('true');
    expect(dialog.querySelector('mat-error')?.textContent).toContain('Enter what needs doing.');
    http.expectNone({ method: 'POST', url });

    input(dialog, 'textarea', 'Call the family');
    expect(description.getAttribute('aria-invalid')).not.toBe('true');
    expect(dialog.querySelector('mat-error')).toBeNull();
  });

  it('creates an unlinked task even when an optional search has typed text', async () => {
    expectList([]);
    const dialog = await openTaskDialog();
    input(dialog, 'input[name="taskLinkLookup"]', 'Example');
    input(dialog, 'textarea', 'Check the carrier');
    submit(dialog);

    const request = http.expectOne({ method: 'POST', url });
    expect(request.request.body).toEqual({
      description: 'Check the carrier',
      dueDate: null,
      stayId: null,
      ownerId: null,
      catId: null,
    });
    request.flush({ ...task, description: 'Check the carrier', stayId: null, bucket: 'UNDATED' });
    await vi.waitFor(() => expect(overlay.querySelector('[role="dialog"]')).toBeNull());
    expectList([]);
  });

  it('refreshes a visible list every minute and on return, keeping the list during errors', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    expectList([task]);

    selectTab('Today');
    vi.advanceTimersByTime(59_999);
    http.expectNone({ method: 'GET', url });
    vi.advanceTimersByTime(1);
    const background = http.expectOne({ method: 'GET', url });
    vi.advanceTimersByTime(60_000);
    http.expectNone({ method: 'GET', url });
    background.flush(null, { status: 500, statusText: 'Failed' });
    fixture.detectChanges();

    expect(host.textContent).toContain(task.description);
    const retry = Array.from(host.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Retry',
    )!;
    retry.click();
    expectList([{ ...task, description: 'Updated elsewhere' }]);
    expect(host.textContent).toContain('Updated elsewhere');
    expect(activeTab()).toBe('Today');

    visibility.mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(120_000);
    http.expectNone({ method: 'GET', url });
    visibility.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    expectList([{ ...task, description: 'Changed in another session' }]);
    expect(host.textContent).toContain('Changed in another session');
  });

  it('updates tasks on window focus and session resume with background reads', () => {
    expectList([{ ...task, stayId: null }]);
    selectTab('Today');
    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(new Event('focus'));
    const focused = http.expectOne({ method: 'GET', url });
    expect(focused.request.context.get(BACKGROUND_READ)).toBe(true);
    focused.flush([{ ...task, stayId: null, bucket: 'RESOLVED', revision: 1 }]);
    fixture.detectChanges();
    expect(host.textContent).not.toContain(task.description);
    expect(activeTab()).toBe('Today');

    resumed.next();
    const unlocked = http.expectOne({ method: 'GET', url });
    expect(unlocked.request.context.get(BACKGROUND_READ)).toBe(true);
    unlocked.flush([{ ...task, stayId: null, description: 'Updated after unlock' }]);
    fixture.detectChanges();
    expect(host.textContent).toContain('Updated after unlock');
  });

  async function openTaskDialog(): Promise<HTMLElement> {
    const open = Array.from(host.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'New task',
    );
    expect(open).toBeDefined();
    open!.click();
    TestBed.tick();
    await fixture.whenStable();
    const dialog = overlay.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(dialog).not.toBeNull();
    return dialog;
  }

  function expectList(tasks: OperationsTask[]): void {
    http.expectOne({ method: 'GET', url }).flush(tasks);
    fixture.detectChanges();
    flushStaySummary();
  }

  function flushStaySummary(): void {
    for (const lookup of http.match({ method: 'GET', url: stayLookupUrl })) {
      expect(lookup.request.context.get(BACKGROUND_READ)).toBe(true);
      lookup.flush({
        stayId: stay.id,
        startAt: stay.startAt,
        endAt: stay.endAt,
        owner,
        cats: stay.cats,
      });
    }
    fixture.detectChanges();
  }

  function tabs(): HTMLButtonElement[] {
    return Array.from(host.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
  }

  function activeTab(): string {
    return tabs()
      .find((tab) => tab.getAttribute('aria-selected') === 'true')!
      .textContent!.trim();
  }

  function selectTab(label: string): void {
    tabs()
      .find((tab) => tab.textContent?.trim() === label)!
      .click();
    fixture.detectChanges();
    flushStaySummary();
  }

  function clickAction(action: string): void {
    Array.from(host.querySelectorAll('button'))
      .find((button) => button.getAttribute('aria-label') === action + ' · ' + task.description)!
      .click();
  }

  function input(container: HTMLElement, selector: string, value: string): void {
    const element = container.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!;
    element.value = value;
    element.dispatchEvent(new Event('input', { bubbles: true }));
    TestBed.tick();
  }

  function submit(container: HTMLElement): void {
    container
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  }
});
