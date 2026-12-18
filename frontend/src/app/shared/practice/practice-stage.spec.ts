import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nService } from '../../core/i18n/i18n.service';
import { PracticeCard, PracticeStage } from './practice-stage';

describe(PracticeStage.name, () => {
  let fixture: ComponentFixture<PracticeStage>;
  let page: HTMLElement;

  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: () => undefined,
    }));
    fixture = TestBed.createComponent(PracticeStage);
    page = document.createElement('main');
    document.body.append(page);
  });

  afterEach(() => {
    fixture.destroy();
    page.remove();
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

    expect(card.getAttribute('aria-label')).toBe('Práctica');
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
    expect(card.querySelector('.driver-popover-close-btn')?.textContent).toBe('Exit guide');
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
});
