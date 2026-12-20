import { provideLocationMocks } from '@angular/common/testing';
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogClose, MatDialogContent } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nService } from '../../core/i18n/i18n.service';
import { PracticeCard, PracticeStage } from './practice-stage';

@Component({
  imports: [MatDialogClose, MatDialogContent],
  template: `
    <button mat-dialog-close>Close</button>
    <mat-dialog-content>
      <button class="disclosure" aria-controls="practice-disclosure" aria-expanded="true">
        Filters
      </button>
      <section id="practice-disclosure">Filters panel</section>
      <section class="duration">Two nights</section>
    </mat-dialog-content>
  `,
})
class PracticeDialogExample {}

describe(PracticeStage.name, () => {
  let fixture: ComponentFixture<PracticeStage>;
  let page: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideNoopAnimations(), provideLocationMocks()],
    });
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: () => undefined,
    }));
    // jsdom does not lay out even visible elements.
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.isConnected && !this.hidden ? new DOMRect(80, 100, 150, 38) : new DOMRect();
    });
    fixture = TestBed.createComponent(PracticeStage);
    page = document.createElement('main');
    document.body.append(page);
  });

  afterEach(() => {
    fixture.destroy();
    page.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function show(card: PracticeCard): HTMLElement {
    fixture.componentRef.setInput('card', card);
    fixture.detectChanges();
    return document.querySelector<HTMLElement>('.practice-stage-card')!;
  }

  it('localizes the card controls, preserves literal lesson content, and exposes the actions supplied', () => {
    TestBed.inject(I18nService).language.set('es');
    const advance = vi.fn();
    const leave = vi.fn();
    fixture.componentInstance.advance.subscribe(advance);
    fixture.componentInstance.leave.subscribe(leave);
    const card = show({ body: 'Elegí Luna <Ana Ruiz>.' });

    expect(card.getAttribute('aria-label')).toBe('Modo práctica');
    expect(card.querySelector('.driver-popover-description')?.textContent).toBe(
      'Elegí Luna <Ana Ruiz>.',
    );
    expect(card.querySelector<HTMLElement>('.driver-popover-title')?.style.display).toBe('none');
    expect(card.querySelector<HTMLElement>('.driver-popover-next-btn')?.style.display).toBe('none');
    card.querySelector<HTMLButtonElement>('.driver-popover-close-btn')?.click();
    expect(leave).toHaveBeenCalledOnce();

    TestBed.inject(I18nService).language.set('en');
    show({ title: 'The calendar', body: 'The first practice booking.', action: 'Continue' });
    expect(card.getAttribute('aria-labelledby')).toBe('driver-popover-title');
    expect(card.querySelector('.driver-popover-close-btn')?.textContent).toBe('Leave practice');
    const next = card.querySelector<HTMLButtonElement>('.driver-popover-next-btn')!;
    expect(next.textContent).toBe('Continue');
    next.click();
    expect(advance).toHaveBeenCalledOnce();
  });

  it('keeps focus in the live input, allows its lookup results and ignores unrelated clicks', () => {
    const field = document.createElement('input');
    const outside = document.createElement('button');
    const overlay = document.createElement('div');
    const option = document.createElement('button');
    const clickOutside = vi.fn();
    const clickOption = vi.fn();
    const leave = vi.fn();
    outside.addEventListener('click', clickOutside);
    option.addEventListener('click', clickOption);
    fixture.componentInstance.leave.subscribe(leave);

    overlay.className = 'cdk-overlay-pane';
    overlay.id = 'practice-test-options';
    overlay.append(option);
    page.append(field, outside, overlay);
    field.setAttribute('aria-controls', overlay.id);
    field.setAttribute('aria-expanded', 'true');
    field.focus();

    show({ body: 'Buscá a Luna.', target: field, interactive: true });
    show({ body: 'Elegí a Luna, de Ana Ruiz.', target: field, interactive: true });
    expect(document.activeElement).toBe(field);
    outside.click();
    option.click();
    expect(clickOutside).not.toHaveBeenCalled();
    expect(clickOption).toHaveBeenCalledOnce();

    const escape = () =>
      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    escape();
    expect(leave).not.toHaveBeenCalled();
    field.setAttribute('aria-expanded', 'false');
    escape();
    expect(leave).toHaveBeenCalledOnce();
  });

  it('keeps the card above each Material dialog and restricts interaction on the way back', async () => {
    const stack = new Set<HTMLElement>();
    Object.defineProperties(HTMLElement.prototype, {
      showPopover: {
        configurable: true,
        value(this: HTMLElement) {
          stack.add(this);
        },
      },
      hidePopover: {
        configurable: true,
        value(this: HTMLElement) {
          stack.delete(this);
        },
      },
    });
    const dialogs = TestBed.inject(MatDialog);
    try {
      const leave = vi.fn();
      fixture.componentInstance.leave.subscribe(leave);
      show({ body: 'Open the day.', target: page, interactive: true });

      const dayRef = dialogs.open(PracticeDialogExample);
      TestBed.tick();
      const day = document.querySelector<HTMLElement>('.cdk-overlay-popover')!;
      const disclosure = day.querySelector<HTMLElement>('.disclosure')!;
      const dayClose = day.querySelector<HTMLButtonElement>('[mat-dialog-close]')!;
      show({ body: 'Open the filters.', target: disclosure, interactive: true });
      await vi.waitFor(() => {
        const path = document.querySelector('.driver-overlay path')!;
        expect(path.id).toBe('practice-stage-cutout');
        expect(path.closest('.practice-stage-layer')).toBeNull();
        expect(document.querySelector('.practice-stage-layer use')?.getAttribute('href')).toBe(
          '#' + path.id,
        );
      });

      dayClose.click();
      expect(dialogs.openDialogs).toEqual([dayRef]);
      disclosure.focus();
      disclosure.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }));
      expect(leave).toHaveBeenCalledOnce();

      const stayRef = dialogs.open(PracticeDialogExample);
      TestBed.tick();
      const stay = document.querySelectorAll<HTMLElement>('.cdk-overlay-popover')[1];
      const stayClose = stay.querySelector<HTMLButtonElement>('[mat-dialog-close]')!;
      const card = show({
        body: 'Check the number of nights.',
        target: stay.querySelector<HTMLElement>('.duration'),
        action: 'Continue',
      });
      expect([...stack].filter((element) => element.isConnected).slice(-3)).toEqual([
        stay,
        document.querySelector('.practice-stage-layer'),
        card,
      ]);
      stayClose.focus();
      expect(document.activeElement).toBe(card);
      stay.querySelector<HTMLElement>('.cdk-overlay-backdrop')!.click();
      expect(dialogs.openDialogs).toEqual([dayRef, stayRef]);

      const closeCard = show({ body: 'Close the stay.', target: stayClose, interactive: true });
      const exit = closeCard.querySelector<HTMLButtonElement>('.driver-popover-close-btn')!;
      // Driver's Tab cycle includes only rendered controls. jsdom has no layout.
      for (const control of [exit, stayClose]) {
        Object.defineProperty(control, 'offsetWidth', { configurable: true, value: 40 });
      }
      await new Promise((resolve) => requestAnimationFrame(resolve));
      exit.focus();
      exit.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Tab' }));
      expect(document.activeElement).toBe(stayClose);
      stayClose.dispatchEvent(
        new KeyboardEvent('keydown', { bubbles: true, key: 'Tab', shiftKey: true }),
      );
      expect(document.activeElement).toBe(exit);
      const closedStay = firstValueFrom(stayRef.afterClosed());
      stayClose.click();
      await closedStay;
      const dayCard = show({ body: 'Close the day.', target: dayClose, interactive: true });
      expect([...stack].filter((element) => element.isConnected).slice(-3)).toEqual([
        day,
        document.querySelector('.practice-stage-layer'),
        dayCard,
      ]);

      const closedDay = firstValueFrom(dayRef.afterClosed());
      dayClose.click();
      await closedDay;
      show({ body: 'Review the calendar.', target: page, action: 'Continue' });
      expect(document.querySelector('.practice-stage-layer')).toBeNull();
    } finally {
      dialogs.closeAll();
      Reflect.deleteProperty(HTMLElement.prototype, 'showPopover');
      Reflect.deleteProperty(HTMLElement.prototype, 'hidePopover');
    }
  });

  it('keeps supporting facts readable without enabling unrelated actions or stale references', async () => {
    const close = document.createElement('button');
    const row = document.createElement('button');
    const action = vi.fn();
    const unrelated = vi.fn();
    close.addEventListener('click', action);
    row.addEventListener('click', unrelated);
    page.append(close, row);
    const card = show({
      body: 'Check the amount before returning.',
      target: close,
      interactive: true,
      context: () => [row],
    });
    const readable = () => document.querySelector('#practice-readable-context');
    await vi.waitFor(() => expect(readable()?.children).toHaveLength(2));
    expect(card.ariaDetailsElements).toEqual([row]);
    row.click();
    close.click();
    expect(unrelated).not.toHaveBeenCalled();
    expect(action).toHaveBeenCalledOnce();
    row.remove();
    document.dispatchEvent(new Event('transitionend'));
    await vi.waitFor(() => expect(readable()).toBeNull());
    expect(card.ariaDetailsElements).toEqual([]);
  });

  it('waits for a replacement with usable bounds before revealing a result', async () => {
    const first = document.createElement('button');
    const replacement = document.createElement('button');
    const ready = vi.fn();
    page.append(first, replacement);
    show({ body: 'Open the detail.', target: first, interactive: true });
    first.remove();
    replacement.hidden = true;
    show({ body: 'Read the result.', target: replacement, onHighlighted: ready });
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(ready).not.toHaveBeenCalled();
    expect(document.body.classList.contains('practice-stage-between')).toBe(true);
    replacement.hidden = false;
    document.dispatchEvent(new Event('transitionend'));
    await vi.waitFor(() => expect(ready).toHaveBeenCalledOnce());
    expect(document.body.classList.contains('practice-stage-between')).toBe(false);
    replacement.remove();
    document.dispatchEvent(new Event('transitionend'));
    expect(document.body.classList.contains('practice-stage-between')).toBe(true);
  });

  it('centers the closing card and leaves the calendar inactive', () => {
    const button = document.createElement('button');
    const activate = vi.fn();
    button.addEventListener('click', activate);
    page.append(button);
    show({ body: 'Here is today.', target: page, action: 'Continue' });
    const farewell = show({
      body: 'You know your calendar!',
      target: page,
      action: 'Finish',
      animation: 'finish',
    });
    expect(farewell.querySelector('.practice-stage-mark')).not.toBeNull();
    expect(page.classList.contains('driver-active-element')).toBe(false);
    button.click();
    expect(activate).not.toHaveBeenCalled();
  });
});
