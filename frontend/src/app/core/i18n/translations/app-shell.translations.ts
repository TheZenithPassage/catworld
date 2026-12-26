import { AppLanguage } from '../app-language';

export interface AppShellTranslations {
  brand: string;
  navigationLabel: string;
  expandNavigation: string;
  collapseNavigation: string;
  compactNavigation: string;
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
    publicSite: string;
    catalogs: string;
    nightlyRates: string;
    payments: string;
    sensitiveActivity: string;
    settings: string;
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
    expandNavigation: 'Expandir menú',
    collapseNavigation: 'Contraer menú',
    compactNavigation: 'Navegación compacta',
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
      publicSite: 'Web pública',
      catalogs: 'Catálogos',
      nightlyRates: 'Tarifas por noche',
      payments: 'Pagos',
      sensitiveActivity: 'Historial de precios y pagos',
      settings: 'Configuración',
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
    expandNavigation: 'Expand menu',
    collapseNavigation: 'Collapse menu',
    compactNavigation: 'Compact navigation',
    nav: {
      more: 'More',
      operationsTasks: 'Internal tasks',
      stays: 'Stays',
      calendar: 'Calendar',
      cats: 'Cats',
      catIntake: 'Cat forms',
      owners: 'Owners',
      vets: 'Vets',
      accounts: 'Accounts',
      publicSite: 'Public website',
      catalogs: 'Catalogs',
      nightlyRates: 'Nightly rates',
      payments: 'Payments',
      sensitiveActivity: 'Price and payment history',
      settings: 'Settings',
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
