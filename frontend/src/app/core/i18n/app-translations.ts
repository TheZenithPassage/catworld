import { VALIDATION_TRANSLATIONS } from './translations/validation.translations';
import { AppLanguage } from './app-language';
import { CATALOGS_TRANSLATIONS } from './translations/catalogs.translations';
import { MONTHLY_PAYMENTS_TRANSLATIONS } from './translations/monthly-payments.translations';
import {
  APP_SHELL_TRANSLATIONS,
  AppShellTranslations,
} from './translations/app-shell.translations';
import { AUTH_TRANSLATIONS, AuthTranslations } from './translations/auth.translations';
import { CALENDAR_TRANSLATIONS, CalendarTranslations } from './translations/calendar.translations';
import { CATS_TRANSLATIONS, CatsTranslations } from './translations/cats.translations';
import {
  DASHBOARD_TRANSLATIONS,
  DashboardTranslations,
} from './translations/dashboard.translations';
import { DELETION_TRANSLATIONS, DeletionTranslations } from './translations/deletion.translations';
import { OWNERS_TRANSLATIONS, OwnersTranslations } from './translations/owners.translations';
import { STAYS_TRANSLATIONS, StaysTranslations } from './translations/stays.translations';
import { VETS_TRANSLATIONS, VetsTranslations } from './translations/vets.translations';
import { ACCOUNTS_TRANSLATIONS, AccountsTranslations } from './translations/accounts.translations';
import {
  NIGHTLY_RATES_TRANSLATIONS,
  NightlyRatesTranslations,
} from './translations/nightly-rates.translations';
import {
  SENSITIVE_ACTIVITY_TRANSLATIONS,
  SensitiveActivityTranslations,
} from './translations/sensitive-activity.translations';
import {
  ENTITY_DETAIL_TRANSLATIONS,
  EntityDetailTranslations,
} from './translations/entity-detail.translations';
import {
  ENTITY_LOOKUP_TRANSLATIONS,
  EntityLookupTranslations,
} from './translations/entity-lookup.translations';
import { OPERATIONS_TASKS_TRANSLATIONS } from './translations/operations-tasks.translations';
import { PUBLIC_SITE_TRANSLATIONS } from './translations/public-site.translations';

export interface AppTranslations {
  validation: (typeof VALIDATION_TRANSLATIONS)[AppLanguage];
  app: AppShellTranslations;
  monthlyPayments: (typeof MONTHLY_PAYMENTS_TRANSLATIONS)['es' | 'en'];
  auth: AuthTranslations;
  dashboard: DashboardTranslations;
  deletion: DeletionTranslations;
  calendar: CalendarTranslations;
  cats: CatsTranslations;
  owners: OwnersTranslations;
  stays: StaysTranslations;
  vets: VetsTranslations;
  accounts: AccountsTranslations;
  catalogs: (typeof CATALOGS_TRANSLATIONS)['es' | 'en'];
  nightlyRates: NightlyRatesTranslations;
  sensitiveActivity: SensitiveActivityTranslations;
  entityDetail: EntityDetailTranslations;
  entityLookup: EntityLookupTranslations;
  operationsTasks: (typeof OPERATIONS_TASKS_TRANSLATIONS)[AppLanguage];
  publicSite: (typeof PUBLIC_SITE_TRANSLATIONS)[AppLanguage];
}

export const APP_TRANSLATIONS = {
  es: {
    validation: VALIDATION_TRANSLATIONS.es,
    app: APP_SHELL_TRANSLATIONS.es,
    monthlyPayments: MONTHLY_PAYMENTS_TRANSLATIONS.es,
    auth: AUTH_TRANSLATIONS.es,
    dashboard: DASHBOARD_TRANSLATIONS.es,
    deletion: DELETION_TRANSLATIONS.es,
    calendar: CALENDAR_TRANSLATIONS.es,
    cats: CATS_TRANSLATIONS.es,
    owners: OWNERS_TRANSLATIONS.es,
    stays: STAYS_TRANSLATIONS.es,
    vets: VETS_TRANSLATIONS.es,
    accounts: ACCOUNTS_TRANSLATIONS.es,
    catalogs: CATALOGS_TRANSLATIONS.es,
    nightlyRates: NIGHTLY_RATES_TRANSLATIONS.es,
    sensitiveActivity: SENSITIVE_ACTIVITY_TRANSLATIONS.es,
    entityDetail: ENTITY_DETAIL_TRANSLATIONS.es,
    entityLookup: ENTITY_LOOKUP_TRANSLATIONS.es,
    operationsTasks: OPERATIONS_TASKS_TRANSLATIONS.es,
    publicSite: PUBLIC_SITE_TRANSLATIONS.es,
  },
  en: {
    validation: VALIDATION_TRANSLATIONS.en,
    app: APP_SHELL_TRANSLATIONS.en,
    monthlyPayments: MONTHLY_PAYMENTS_TRANSLATIONS.en,
    auth: AUTH_TRANSLATIONS.en,
    dashboard: DASHBOARD_TRANSLATIONS.en,
    deletion: DELETION_TRANSLATIONS.en,
    calendar: CALENDAR_TRANSLATIONS.en,
    cats: CATS_TRANSLATIONS.en,
    owners: OWNERS_TRANSLATIONS.en,
    stays: STAYS_TRANSLATIONS.en,
    vets: VETS_TRANSLATIONS.en,
    accounts: ACCOUNTS_TRANSLATIONS.en,
    catalogs: CATALOGS_TRANSLATIONS.en,
    nightlyRates: NIGHTLY_RATES_TRANSLATIONS.en,
    sensitiveActivity: SENSITIVE_ACTIVITY_TRANSLATIONS.en,
    entityDetail: ENTITY_DETAIL_TRANSLATIONS.en,
    entityLookup: ENTITY_LOOKUP_TRANSLATIONS.en,
    operationsTasks: OPERATIONS_TASKS_TRANSLATIONS.en,
    publicSite: PUBLIC_SITE_TRANSLATIONS.en,
  },
} satisfies Record<AppLanguage, AppTranslations>;
