import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { DOCUMENT } from '@angular/common';

import {
  APP_LANGUAGES,
  AppLanguage,
  AppLocale,
  DEFAULT_APP_LANGUAGE,
  appLanguageFromPreference,
} from './app-language';
import { APP_TRANSLATIONS } from './app-translations';

@Injectable({
  providedIn: 'root',
})
export class I18nService {
  private readonly storageKey = 'catworld.language';
  private readonly document = inject(DOCUMENT);

  readonly language = signal<AppLanguage>(this.readStoredLanguage());
  readonly text = computed(() => APP_TRANSLATIONS[this.language()]);
  readonly interfaceLocale = computed(() => APP_LANGUAGES[this.language()].locale);
  readonly formattingLocale = computed(() => APP_LANGUAGES[this.language()].formattingLocale);
  readonly dateLocale = this.formattingLocale;

  constructor() {
    effect(() => {
      const locale = this.interfaceLocale();

      this.storeLocale(locale);
      this.document.documentElement.lang = locale;
    });
  }

  toggleLanguage(): void {
    this.language.update((currentLanguage) => (currentLanguage === 'es' ? 'en' : 'es'));
  }

  private readStoredLanguage(): AppLanguage {
    try {
      return appLanguageFromPreference(localStorage.getItem(this.storageKey));
    } catch {
      return DEFAULT_APP_LANGUAGE;
    }
  }

  private storeLocale(locale: AppLocale): void {
    try {
      localStorage.setItem(this.storageKey, locale);
    } catch {
      return;
    }
  }
}
