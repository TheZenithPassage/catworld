import { TestBed } from '@angular/core/testing';

import { I18nService } from './i18n.service';

describe('I18nService', () => {
  const storageKey = 'catworld.language';

  let service: I18nService;

  beforeEach(() => {
    localStorage.clear();
    document.documentElement.lang = '';

    TestBed.configureTestingModule({});
  });

  afterEach(() => {
    localStorage.clear();
    document.documentElement.lang = '';
    TestBed.resetTestingModule();
  });

  it('uses Rioplatense Spanish by default when no language preference is stored', () => {
    service = TestBed.inject(I18nService);
    TestBed.tick();

    expect(service.language()).toBe('es');
    expect(service.dateLocale()).toBe('es-AR');
    expect(localStorage.getItem(storageKey)).toBe('es-AR');
    expect(document.documentElement.lang).toBe('es-AR');
  });

  it('upgrades the historical Spanish preference to es-AR and uses its catalog', () => {
    localStorage.setItem(storageKey, 'es');

    service = TestBed.inject(I18nService);
    TestBed.tick();

    expect(service.text().app.nav.owners).toBe('Dueños');
    expect(localStorage.getItem(storageKey)).toBe('es-AR');
    expect(document.documentElement.lang).toBe('es-AR');
  });

  it('loads the canonical Rioplatense Spanish preference', () => {
    localStorage.setItem(storageKey, 'es-AR');

    service = TestBed.inject(I18nService);
    TestBed.tick();

    expect(service.language()).toBe('es');
    expect(localStorage.getItem(storageKey)).toBe('es-AR');
  });

  it('reads English from localStorage when stored preference exists', () => {
    localStorage.setItem(storageKey, 'en');

    service = TestBed.inject(I18nService);
    TestBed.tick();

    expect(service.language()).toBe('en');
    expect(service.interfaceLocale()).toBe('en');
    expect(service.formattingLocale()).toBe('en-GB');
    expect(service.dateLocale()).toBe('en-GB');
    expect(document.documentElement.lang).toBe('en');
  });

  it('ignores invalid stored language and falls back to Spanish', () => {
    localStorage.setItem(storageKey, 'fr');

    service = TestBed.inject(I18nService);
    TestBed.tick();

    expect(service.language()).toBe('es');
    expect(service.dateLocale()).toBe('es-AR');
    expect(localStorage.getItem(storageKey)).toBe('es-AR');
    expect(document.documentElement.lang).toBe('es-AR');
  });

  it('toggles language, persists it and updates the document language', () => {
    service = TestBed.inject(I18nService);
    TestBed.tick();

    service.toggleLanguage();
    TestBed.tick();

    expect(service.language()).toBe('en');
    expect(service.dateLocale()).toBe('en-GB');
    expect(localStorage.getItem(storageKey)).toBe('en');
    expect(document.documentElement.lang).toBe('en');

    service.toggleLanguage();
    TestBed.tick();

    expect(service.language()).toBe('es');
    expect(service.dateLocale()).toBe('es-AR');
    expect(localStorage.getItem(storageKey)).toBe('es-AR');
    expect(document.documentElement.lang).toBe('es-AR');
  });
});
