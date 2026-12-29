import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatMenuHarness } from '@angular/material/menu/testing';
import { vi } from 'vitest';
import { AuthSessionService } from '../../core/auth/auth-session.service';
import { APP_TRANSLATIONS } from '../../core/i18n/app-translations';
import { PracticeAccess } from '../../core/practice/practice-access';
import { STAY_QUOTE_TRANSLATIONS } from '../../features/stays/components/stay-quote-pricing/stay-quote.translations';
import { ContextHelp } from './context-help';
import { GUIDE_TEXT } from './guidance.translations';
import { SectionHelp } from './section-help';
import { Guidance, HelpPreferences } from './guidance';

describe('Administration help', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('identifies the quote action in each language', () => {
    for (const language of ['es', 'en'] as const) {
      expect(GUIDE_TEXT[language](APP_TRANSLATIONS[language]).topics.quote.body).toContain(
        STAY_QUOTE_TRANSLATIONS[language].book,
      );
    }
  });

  it('remembers each introduction and the global opt-out for that account in this browser', () => {
    const first = new HelpPreferences();
    expect(first.firstVisit('one', 'calendar')).toBe(true);
    const later = new HelpPreferences();
    expect(later.firstVisit('one', 'calendar')).toBe(false);
    later.setDisabled('one', true);
    expect(new HelpPreferences().firstVisit('one', 'payments')).toBe(false);
    expect(later.firstVisit('two', 'payments')).toBe(true);
    later.setDisabled('one', false);
    expect(later.firstVisit('one', 'payments')).toBe(true);
    expect(later.firstVisit('one', 'calendar')).toBe(false);
  });

  it('limits automatic prompts to the current session when persistence is unavailable', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw Error('Storage disabled');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw Error('Storage disabled');
    });
    const memory = new HelpPreferences();
    expect(memory.firstVisit('one', 'calendar')).toBe(true);
    expect(memory.firstVisit('one', 'calendar')).toBe(false);
    memory.setDisabled('one', true);
    expect(memory.firstVisit('one', 'payments')).toBe(false);
  });

  it('keeps contextual questions visible by default and stores their preference per account', () => {
    const help = new HelpPreferences();
    expect(help.contextHidden('one')).toBe(false);
    help.setContextHidden('one', true);
    expect(new HelpPreferences().contextHidden('one')).toBe(true);
    expect(help.contextHidden('two')).toBe(false);
    expect(help.disabled('one')).toBe(false);
    help.setContextHidden('one', false);
    expect(new HelpPreferences().contextHidden('one')).toBe(false);
  });

  it('returns focus on Escape, and closes without moving focus when leaving a contextual question', async () => {
    const active = signal(false);
    const canPractice = signal(false);
    const open = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthSessionService, useValue: { authenticated: () => ({ username: 'one' }) } },
        {
          provide: PracticeAccess,
          useValue: {
            active,
            canPractice,
            entryBlocked: signal(false),
            hasProgress: () => false,
            open,
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(ContextHelp);
    fixture.componentRef.setInput('topic', 'period');
    fixture.componentRef.setInput('practiceTask', 'task:choose-family');
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const marker = root.querySelector('button')!;
    const card = () => document.querySelector<HTMLElement>('.context-card');
    expect(card()).toBeNull();
    marker.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(card()?.querySelector('h2')?.textContent).toBe(
      TestBed.inject(Guidance).text().topics.period.title,
    );
    expect(card()?.textContent).not.toContain('Practicar esta tarea');
    expect(document.querySelector('.cdk-overlay-backdrop')).toBeNull();
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    document.activeElement?.dispatchEvent(escape);
    fixture.detectChanges();
    expect(card()).toBeNull();
    expect(document.activeElement).toBe(marker);

    const nextField = document.createElement('input');
    root.appendChild(nextField);
    marker.click();
    fixture.detectChanges();
    await fixture.whenStable();
    card()!.querySelector('button')!.focus();
    fixture.detectChanges();
    expect(card()).not.toBeNull();

    marker.focus();
    fixture.detectChanges();
    expect(card()).not.toBeNull();

    card()!.querySelector('button')!.focus();
    nextField.focus();
    fixture.detectChanges();
    expect(card()).toBeNull();
    expect(document.activeElement).toBe(nextField);

    canPractice.set(true);
    marker.click();
    fixture.detectChanges();
    [...card()!.querySelectorAll('button')]
      .find((button) => button.textContent?.trim() === 'Practicar esta tarea')
      ?.click();
    expect(open).toHaveBeenCalledWith('task:choose-family');

    active.set(true);
    fixture.detectChanges();
    expect(root.querySelector('button')).toBeNull();
  });

  it('offers unfinished practice and toggles contextual questions without showing a legacy tour', async () => {
    const resume = vi.fn();
    const restart = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthSessionService, useValue: { authenticated: () => ({ username: 'one' }) } },
        {
          provide: PracticeAccess,
          useValue: {
            active: signal(false),
            enabled: signal(true),
            entryBlocked: signal(false),
            hint: signal(false),
            tasks: () => [{ scope: 'full', title: 'Encontrá una reserva' }],
            section: () => 'calendar',
            legacyCalendarFinished: () => false,
            canPractice: () => true,
            hasProgress: () => true,
            resume,
            restart,
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(SectionHelp);
    fixture.componentRef.setInput('section', 'calendar');
    fixture.componentRef.setInput('intro', ['booking', 'day']);
    fixture.detectChanges();
    expect(TestBed.inject(Guidance).presentation()).toBeNull();
    const menu = await TestbedHarnessEnvironment.loader(fixture).getHarness(MatMenuHarness);
    await menu.open();
    await menu.clickItem({ text: 'Continuar tutorial · Encontrá una reserva' });
    expect(resume).toHaveBeenCalledWith('full');
    await menu.open();
    await menu.clickItem({ text: 'Reiniciar la práctica de esta sección' });
    expect(restart).toHaveBeenCalledWith('calendar');
    await menu.open();
    await menu.clickItem({ text: 'Reiniciar el tutorial completo' });
    expect(restart).toHaveBeenCalledWith('full');
    await menu.open();
    await menu.clickItem({ text: 'Ocultar ayuda contextual' });
    expect(TestBed.inject(HelpPreferences).contextHidden('one')).toBe(true);
    await menu.open();
    await menu.clickItem({ text: 'Mostrar ayuda contextual' });
    expect(TestBed.inject(HelpPreferences).contextHidden('one')).toBe(false);
  });

  it('offers the welcome only on a ready calendar and keeps other first visits independent', () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthSessionService, useValue: { authenticated: () => ({ username: 'one' }) } },
      ],
    });
    const guide = TestBed.inject(Guidance);
    const section = (name: string, ready = true) => {
      const fixture = TestBed.createComponent(SectionHelp);
      fixture.componentRef.setInput('section', name);
      fixture.componentRef.setInput('ready', ready);
      fixture.componentRef.setInput(
        'intro',
        name === 'calendar' ? ['booking', 'day'] : ['payments'],
      );
      if (name === 'calendar') fixture.componentRef.setInput('welcome', guide.text().welcome);
      fixture.detectChanges();
      return fixture;
    };
    const direct = section('calendar', false);
    expect(guide.presentation()).toBeNull();
    direct.destroy();
    const initial = section('calendar');
    expect(guide.mode()).toBe('welcome');
    expect(guide.presentation()?.welcome).toBe(guide.text().welcome);
    guide.close();
    initial.destroy();
    const back = section('calendar');
    expect(guide.presentation()).toBeNull();
    back.componentInstance.start('welcome');
    expect(guide.presentation()?.automatic).toBe(false);
    back.destroy();
    section('payments');
    expect(guide.mode()).toBe('tour');
    expect(guide.presentation()?.automatic).toBe(true);
  });

  it('expands a visible stay to its own day even when an earlier day is empty', () => {
    const guide = TestBed.inject(Guidance);
    const grid = document.body.appendChild(document.createElement('div'));
    const target = (parent: HTMLElement) => {
      const el = parent.appendChild(document.createElement('div'));
      vi.spyOn(el, 'getClientRects').mockReturnValue([
        new DOMRect(2, 2, 20, 20),
      ] as unknown as DOMRectList);
      return el;
    };
    try {
      const first = target(grid),
        later = target(grid),
        stay = target(later);
      guide.register(first, 'day', '12');
      guide.register(later, 'day', '14');
      guide.register(stay, 'booking', 'Frida', later);
      expect(guide.available().find((p) => p.topic === 'day')?.element).toBe(later);
      guide.remove(stay);
      expect(guide.available().map((p) => p.element)).toEqual([first]);
    } finally {
      grid.remove();
    }
  });

  it('picks an available example when controls are hidden or replaced', () => {
    const guide = TestBed.inject(Guidance);
    const nodes = ['first', 'second'].map((name) => {
      const el = document.body.appendChild(document.createElement('button'));
      vi.spyOn(el, 'getClientRects').mockReturnValue([
        new DOMRect(2, 2, 20, 20),
      ] as unknown as DOMRectList);
      guide.register(el, 'booking', name);
      return el;
    });
    try {
      expect(guide.available().map((p) => p.example)).toEqual(['first']);
      nodes[0].style.visibility = 'hidden';
      expect(guide.available().map((p) => p.example)).toEqual(['second']);
      guide.remove(nodes[1]);
      expect(guide.available()).toEqual([]);
    } finally {
      nodes.forEach((el) => el.remove());
    }
  });
});
