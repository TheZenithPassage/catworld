import { AppLanguage } from '../app-language';

export interface AppShellTranslations {
  brand: string;
  navigationLabel: string;
  expandNavigation: string;
  collapseNavigation: string;
  nav: {
    more: string;
    operationsTasks: string;
    stays: string;
    calendar: string;
    cats: string;
    catIntake: string;
    owners: string;
    vets: string;
    accounts: string;
    catalogs: string;
    nightlyRates: string;
    payments: string;
    sensitiveActivity: string;
  };
  language: {
    switchToEnglish: string;
    switchToSpanish: string;
  };
  logout: string;
  theme: {
    toggleLabel: string;
    switchToLight: string;
    switchToDark: string;
  };
}

export const APP_SHELL_TRANSLATIONS = {
  es: {
    brand: 'CatWorld',
    navigationLabel: 'Navegación principal',
    expandNavigation: 'Ampliar navegación',
    collapseNavigation: 'Plegar navegación',
    nav: {
      more: 'Más',
      operationsTasks: 'Pendientes internos',
      stays: 'Estadías',
      calendar: 'Calendario',
      cats: 'Gatos',
      catIntake: 'Fichas recibidas',
      owners: 'Dueños',
      vets: 'Veterinarios',
      accounts: 'Cuentas',
      catalogs: 'Catálogos',
      nightlyRates: 'Tarifas por noche',
      payments: 'Pagos',
      sensitiveActivity: 'Actividad sensible',
    },
    language: {
      switchToEnglish: 'Cambiar a inglés',
      switchToSpanish: 'Cambiar a español rioplatense',
    },
    logout: 'Cerrar sesión',
    theme: {
      toggleLabel: 'Modo oscuro',
      switchToLight: 'Cambiar a modo claro',
      switchToDark: 'Cambiar a modo oscuro',
    },
  },
  en: {
    brand: 'CatWorld',
    navigationLabel: 'Primary navigation',
    expandNavigation: 'Expand navigation',
    collapseNavigation: 'Collapse navigation',
    nav: {
      more: 'More',
      operationsTasks: 'Internal tasks',
      stays: 'Stays',
      calendar: 'Calendar',
      cats: 'Cats',
      catIntake: 'Cat submissions',
      owners: 'Owners',
      vets: 'Vets',
      accounts: 'Accounts',
      catalogs: 'Catalogs',
      nightlyRates: 'Nightly rates',
      payments: 'Payments',
      sensitiveActivity: 'Sensitive activity',
    },
    language: {
      switchToEnglish: 'Switch to English',
      switchToSpanish: 'Switch to Rioplatense Spanish',
    },
    logout: 'Log out',
    theme: {
      toggleLabel: 'Dark mode',
      switchToLight: 'Switch to light mode',
      switchToDark: 'Switch to dark mode',
    },
  },
} satisfies Record<AppLanguage, AppShellTranslations>;
