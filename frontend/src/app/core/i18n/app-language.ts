// Keys identify the catalogs used by the existing features.
export const APP_LANGUAGES = {
  es: { locale: 'es-AR', formattingLocale: 'es-AR' },
  en: { locale: 'en', formattingLocale: 'en-GB' },
} as const;

export type AppLanguage = keyof typeof APP_LANGUAGES;
export type AppLocale = (typeof APP_LANGUAGES)[AppLanguage]['locale'];

export const DEFAULT_APP_LANGUAGE: AppLanguage = 'es';

export function appLanguageFromPreference(value: string | null): AppLanguage {
  const locale = value === 'es' ? 'es-AR' : value;
  const languages = Object.keys(APP_LANGUAGES) as AppLanguage[];

  return (
    languages.find((language) => APP_LANGUAGES[language].locale === locale) ?? DEFAULT_APP_LANGUAGE
  );
}
