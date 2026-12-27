import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { I18nService } from '../../../core/i18n/i18n.service';
import { PRACTICE_WELCOME_COPY } from '../../../shared/practice/practice-welcome.translations';
import type { CalendarPracticeRun, CalendarTask } from './calendar-practice-progress';
import { calendarPracticeScenario } from './calendar-practice-scenario';
import { FirstPracticeBooking } from './first-practice-booking';

describe('FirstPracticeBooking', () => {
  const scenario = calendarPracticeScenario('2026-12-27');
  const run: CalendarPracticeRun = {
    accountId: 'operator',
    scope: 'calendar',
    scenario,
    pending: 'choose-dates',
  };
  const { startAt, endAt } = scenario.firstVisit.booking;

  let fixture: ComponentFixture<FirstPracticeBooking>;
  let element: HTMLElement;
  const visit = vi.fn();
  const checkpoint = vi.fn();

  beforeEach(() => {
    TestBed.inject(I18nService).language.set('es');
    fixture = TestBed.createComponent(FirstPracticeBooking);
    element = fixture.nativeElement;
    fixture.componentRef.setInput('ownerId', 'owner-id');
    fixture.componentRef.setInput('catId', 'cat-id');
    fixture.componentRef.setInput('busy', false);
    fixture.componentRef.setInput('error', null);
    visit.mockClear();
    checkpoint.mockClear();
    fixture.componentInstance.createVisit.subscribe(visit);
    fixture.componentInstance.pending.subscribe((task) => {
      checkpoint(task);
      show(task);
    });
  });

  function show(task: CalendarTask) {
    fixture.componentRef.setInput('run', { ...run, pending: task });
  }

  function dateInput(name: 'startAt' | 'endAt'): HTMLInputElement {
    return element.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
  }

  function editDate(name: 'startAt' | 'endAt', value: string): void {
    const input = dateInput(name);
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  async function submit(): Promise<void> {
    element
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await fixture.whenStable();
  }

  it('requires both date and time values and an explicit save after the checkpoint', async () => {
    const showInstruction = vi.fn();
    fixture.componentInstance.instruction.subscribe(showInstruction);
    show('choose-dates');
    await fixture.whenStable();

    const departure = dateInput('endAt');
    expect(dateInput('startAt').value).toBe('');
    expect(departure.value).toBe('');
    expect(showInstruction).toHaveBeenLastCalledWith(
      expect.objectContaining({ target: element.querySelector('form'), interactive: true }),
    );
    editDate('startAt', startAt);
    editDate('endAt', endAt.slice(0, -5) + '11:00');
    expect(element.querySelector('mat-error')).toBeNull();
    await submit();

    expect(element.querySelector('mat-error')?.textContent).toContain('18:00');
    expect(checkpoint).not.toHaveBeenCalled();
    expect(visit).not.toHaveBeenCalled();

    editDate('endAt', endAt);
    await fixture.whenStable();

    expect(checkpoint).toHaveBeenCalledExactlyOnceWith('save-first-visit');
    expect(dateInput('endAt')).toBe(departure);
    expect(element.textContent).toContain('7 noches');
    expect(visit).not.toHaveBeenCalled();

    await submit();
    expect(visit).toHaveBeenCalledExactlyOnceWith({
      ...scenario.firstVisit.booking,
      ownerId: 'owner-id',
      catIds: ['cat-id'],
    });
  });

  it('restores the chosen times and offers the same explicit save on recovery', async () => {
    show('save-first-visit');
    await fixture.whenStable();

    expect(dateInput('startAt').value).toBe(startAt);
    expect(dateInput('endAt').value).toBe(endAt);
    expect(element.textContent).toContain('7 noches');
    expect(visit).not.toHaveBeenCalled();

    await submit();
    expect(visit).toHaveBeenCalledTimes(1);
    expect(checkpoint).not.toHaveBeenCalled();
  });

  it.each(['create-owner', 'create-cat', 'save-first-visit'] as const)(
    'pauses the instruction for %s only while the result is still pending',
    async (task) => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      try {
        const cards = vi.fn();
        fixture.componentInstance.instruction.subscribe(cards);
        const body = () => cards.mock.lastCall?.[0].body;
        show(task);
        await fixture.whenStable();
        const instruction = body();
        const action = element.querySelector('button[type=submit]')!.textContent!.trim();
        expect(instruction).toContain(action);
        fixture.componentRef.setInput('busy', true);
        await fixture.whenStable();
        expect(body()).toBe(instruction);
        vi.advanceTimersByTime(1000);
        await fixture.whenStable();
        expect(body()).not.toBe(instruction);
        expect(body()).toContain(scenario.families.ana.cats[0].name);
        expect(body()).not.toContain(action);
        fixture.componentRef.setInput('busy', false);
        fixture.componentRef.setInput('error', 'No se pudo guardar.');
        await fixture.whenStable();
        expect(body()).toBe(instruction);
        expect(element.querySelector('[role=alert]')?.textContent).toContain('No se pudo guardar.');
      } finally {
        vi.useRealTimers();
      }
    },
  );

  it('announces preparation before changing the first owner action to saving', async () => {
    const copy = TestBed.inject(I18nService).text().owners.create;
    show('create-owner');
    fixture.componentRef.setInput('busy', true);
    const preparation = PRACTICE_WELCOME_COPY.es.preparing.message;
    fixture.componentRef.setInput('preparationMessage', preparation);
    await fixture.whenStable();
    const action = element.querySelector<HTMLButtonElement>('button[type=submit]')!;
    expect(action.disabled).toBe(true);
    expect(action.textContent?.trim()).toBe(copy.submit);
    expect(element.querySelector('[role=status]')?.textContent).toContain(preparation);

    fixture.componentRef.setInput('preparationMessage', null);
    await fixture.whenStable();
    expect(element.querySelector('[role=status]')).toBeNull();
    expect(action.disabled).toBe(true);
    expect(action.textContent?.trim()).toBe(copy.submitting);
  });

  it('keeps mistakes local and saves canonical records after the operator corrects them', async () => {
    const owner = vi.fn();
    const cat = vi.fn();
    fixture.componentInstance.createOwner.subscribe(owner);
    fixture.componentInstance.createCat.subscribe(cat);
    show('create-owner');
    await fixture.whenStable();

    const setName = (value: string) => {
      const input = element.querySelector<HTMLInputElement>('input')!;
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };

    setName('Elena');
    await fixture.whenStable();
    expect(element.querySelector('mat-error')).toBeNull();
    await submit();
    expect(element.querySelector('mat-error')?.textContent).toContain('Ana Ruiz');
    expect(owner).not.toHaveBeenCalled();

    setName('  aNArUiZ ');
    await submit();
    expect(owner).toHaveBeenCalledExactlyOnceWith(scenario.families.ana.owner);

    show('create-cat');
    await fixture.whenStable();
    setName('Luna');
    await submit();
    expect(element.querySelector('mat-error')?.textContent).toContain('Hembra');
    expect(cat).not.toHaveBeenCalled();

    const sex = element.querySelector<HTMLSelectElement>('select[name="sex"]')!;
    sex.value = 'FEMALE';
    sex.dispatchEvent(new Event('change', { bubbles: true }));
    await submit();
    expect(cat).toHaveBeenCalledExactlyOnceWith({
      ...scenario.families.ana.cats[0],
      ownerId: 'owner-id',
    });
  });
});
