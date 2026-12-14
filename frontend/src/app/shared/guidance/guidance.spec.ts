import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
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
