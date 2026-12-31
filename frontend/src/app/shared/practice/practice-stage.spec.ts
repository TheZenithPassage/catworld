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
  let motion: { matches: boolean };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideNoopAnimations(), provideLocationMocks()],
    });
    motion = { matches: true };
    vi.stubGlobal('matchMedia', () => Object.assign(motion, { addEventListener: () => undefined }));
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

  it('keeps a compact dialog result visible after rejecting autofocus in its scroll area', () => {
    const dialog = document.createElement('mat-dialog-container');
    const content = document.createElement('mat-dialog-content');
    const result = document.createElement('p');
    const reference = document.createElement('h2');
    const firstOption = document.createElement('button');
    content.append(reference, firstOption, result);
    dialog.append(content);
    page.append(dialog);
    let offset = 0;
    const scrollBy = vi.fn(({ top }: ScrollToOptions) => {
      offset += top ?? 0;
    });
    Object.defineProperties(content, {
      getBoundingClientRect: { value: () => new DOMRect(0, 100, 320, 400) },
      scrollBy: { value: scrollBy },
    });
    Object.defineProperty(result, 'getBoundingClientRect', {
      value: () => new DOMRect(12, 590 - offset, 296, 75),
    });

    const card = show({
      body: 'Read the saved care instructions.',
      action: 'Continue',
      target: result,
      context: () => [reference],
    });

    expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ top: 173, behavior: 'instant' });
    expect(result.getBoundingClientRect().bottom).toBe(492);

    // A native focus call can scroll the dialog before the focusin guard runs.
    offset = 0;
    firstOption.focus();
    expect(document.activeElement).toBe(card);
    expect(scrollBy).toHaveBeenNthCalledWith(2, { top: 173, behavior: 'instant' });
    expect(result.getBoundingClientRect().bottom).toBe(492);
  });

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
    expect(field.getAttribute('aria-controls')).toBe(overlay.id);
    expect(field.getAttribute('aria-expanded')).toBe('true');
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

  it('compacts a docked instruction when its normal size covers the supporting result', async () => {
    vi.stubGlobal('innerWidth', 390);
    vi.stubGlobal('innerHeight', 530);
    const target = document.createElement('button');
    const result = document.createElement('p');
    page.append(result, target);
    const targetTop = () => window.innerHeight - 124;
    vi.mocked(HTMLElement.prototype.getBoundingClientRect).mockImplementation(function (
      this: HTMLElement,
    ) {
      if (this === target) return new DOMRect(149, targetTop(), 216, 44);
      if (this === result) return new DOMRect(25, targetTop() - 199, 340, 83);
      if (this.classList.contains('practice-stage-card')) {
        const height = this.classList.contains('practice-stage-compact') ? 100 : 128;
        return new DOMRect(
          parseFloat(this.style.left) || 12,
          parseFloat(this.style.top) || 8,
          366,
          height,
        );
      }
      return this.isConnected && !this.hidden ? new DOMRect(80, 100, 150, 38) : new DOMRect();
    });
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.getBoundingClientRect().width;
    });

    const card = show({
      body: 'Review the result before continuing.',
      target,
      context: () => [result],
      interactive: true,
    });
    expect(card.classList.contains('practice-stage-compact')).toBe(false);

    vi.stubGlobal('innerHeight', 345);
    window.dispatchEvent(new Event('resize'));
    await vi.waitFor(() => expect(card.classList.contains('practice-stage-compact')).toBe(true));
    expect(card.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      result.getBoundingClientRect().bottom,
    );
    expect(card.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      target.getBoundingClientRect().top,
    );

    vi.stubGlobal('innerHeight', 530);
    window.dispatchEvent(new Event('resize'));
    await vi.waitFor(() => expect(card.classList.contains('practice-stage-compact')).toBe(false));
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

  it('keeps the overlay on the same area as its explanation gives way to the result', async () => {
    const target = document.createElement('section');
    page.append(target);
    const first = show({ title: 'The month', body: 'Watch', target, action: 'Continue' });
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(target.hasAttribute('aria-expanded')).toBe(false);
    expect(target.hasAttribute('aria-haspopup')).toBe(false);
    expect(target.hasAttribute('aria-controls')).toBe(false);
    const overlay = document.querySelector('.driver-overlay');
    expect(overlay).not.toBeNull();
    const ready = vi.fn();
    expect(show({ target, body: '', presentation: 'panorama', onHighlighted: ready })).toBe(first);
    expect(document.body.classList.contains('practice-stage-between')).toBe(false);
    expect(first.querySelector<HTMLElement>('.driver-popover-title')?.style.display).toBe('none');
    await vi.waitFor(() => expect(ready).toHaveBeenCalledOnce());
    const summary = show({ target, body: 'Read', action: 'Continue', keepVisible: () => [] });
    expect(summary).toBe(first);
    expect(summary.querySelector('.practice-stage-message')?.textContent).toContain('Read');
    expect(document.querySelector('.driver-overlay')).toBe(overlay);
    expect(document.body.classList.contains('practice-stage-between')).toBe(false);
    show({ target, title: 'The month', body: 'Revisit', action: 'Continue' });
    expect(first.querySelector('.practice-stage-message')).toBeNull();
    expect(first.querySelector('.driver-popover-title')?.textContent).toBe('The month');
  });

  it('retires the complete explanation once before revealing the same area', async () => {
    motion.matches = false;
    const target = document.createElement('section');
    page.append(target);
    const wrapper = show({ body: 'Watch', target, action: 'Continue' });
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const transition = { cancel: vi.fn(), onfinish: vi.fn() };
    const animate = vi.fn().mockReturnValue(transition);
    Object.defineProperty(wrapper, 'animate', { value: animate });
    const ready = vi.fn();
    const leave = vi.fn();
    fixture.componentInstance.leave.subscribe(leave);
    show({ body: '', target, presentation: 'panorama', onHighlighted: ready });
    expect(animate).toHaveBeenCalledWith(
      { opacity: [expect.any(String), '0'] },
      expect.objectContaining({ duration: expect.any(Number) }),
    );
    expect(ready).not.toHaveBeenCalled();
    expect(wrapper.querySelector<HTMLButtonElement>('.driver-popover-next-btn')?.disabled).toBe(
      true,
    );
    wrapper.querySelector<HTMLButtonElement>('.driver-popover-close-btn')!.click();
    expect(leave).toHaveBeenCalledOnce();
    transition.onfinish();
    await vi.waitFor(() => expect(ready).toHaveBeenCalledOnce());
    const summary = show({ target, body: 'Compare', action: 'Next' });
    expect(summary.querySelector<HTMLButtonElement>('.driver-popover-next-btn')?.disabled).toBe(
      false,
    );
  });

  it('changes what can be used without dropping the highlight on a shared target', async () => {
    const target = document.createElement('button');
    const activate = vi.fn();
    target.addEventListener('click', activate);
    page.append(target);
    show({ target, body: 'Read' });
    await new Promise((resolve) => requestAnimationFrame(resolve));
    target.click();
    expect(activate).not.toHaveBeenCalled();
    show({ target, body: 'Use', interactive: true });
    expect(document.body.classList.contains('practice-stage-between')).toBe(false);
    expect(target.classList.contains('driver-no-interaction')).toBe(false);
    target.click();
    expect(activate).toHaveBeenCalledOnce();
    show({ target, body: 'Read again' });
    expect(document.body.classList.contains('practice-stage-between')).toBe(false);
    target.click();
    expect(activate).toHaveBeenCalledOnce();
  });

  it('keeps exit available but holds Continue until a distant result scrolls into view', async () => {
    const target = document.createElement('span');
    let top = window.innerHeight + 40;
    target.scrollIntoView = vi.fn();
    target.getBoundingClientRect = () => new DOMRect(80, top, 132, 32);
    page.append(target);
    const advance = vi.fn();
    const leave = vi.fn();
    fixture.componentInstance.advance.subscribe(advance);
    fixture.componentInstance.leave.subscribe(leave);
    const card = show({ body: 'Review the amount', target, context: () => [], action: 'Continue' });
    const next = card.querySelector<HTMLButtonElement>('.driver-popover-next-btn')!;
    await new Promise((resolve) => requestAnimationFrame(resolve));
    next.click();
    expect(advance).not.toHaveBeenCalled();
    card.querySelector<HTMLButtonElement>('.driver-popover-close-btn')!.click();
    expect(leave).toHaveBeenCalledOnce();
    top = 120;
    document.dispatchEvent(new Event('transitionend'));
    await vi.waitFor(() =>
      expect(document.body.classList.contains('practice-stage-between')).toBe(false),
    );
    next.click();
    expect(advance).toHaveBeenCalledOnce();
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
      presentation: 'finish',
      gesture: { kind: 'wave' },
    });
    expect(farewell.querySelector('.practice-stage-mark')).not.toBeNull();
    expect(farewell.querySelector('.practice-gesture')).toBeNull();
    expect(page.classList.contains('driver-active-element')).toBe(false);
    button.click();
    expect(activate).not.toHaveBeenCalled();
  });

  it('plays a gesture once per result even when cancelling exit recreates the stage', async () => {
    motion.matches = false;
    const finish: PracticeCard = {
      body: 'Finished',
      action: 'Done',
      presentation: 'finish',
      gesture: { kind: 'wave' },
    };
    const first = show(finish);
    await vi.waitFor(() => expect(first.querySelector('.practice-gesture')).not.toBeNull());
    expect(first.querySelector('.practice-gesture')?.getAttribute('aria-hidden')).toBe('true');
    fixture.destroy();
    fixture = TestBed.createComponent(PracticeStage);
    const returned = show(finish);
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(returned.querySelector('.practice-gesture')).toBeNull();
    const fresh = show({ ...finish, gesture: { kind: 'wave' } });
    await vi.waitFor(() => expect(fresh.querySelector('.practice-gesture')).not.toBeNull());
  });
});
