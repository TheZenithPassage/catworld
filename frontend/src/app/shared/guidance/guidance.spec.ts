import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { AuthSessionService } from '../../core/auth/auth-session.service';
import { SectionHelp } from './section-help';
import { Guidance, HelpPreferences } from './guidance';

describe('Administration help', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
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
