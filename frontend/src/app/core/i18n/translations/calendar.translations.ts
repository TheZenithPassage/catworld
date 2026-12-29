import { AppLanguage } from '../app-language';

export interface CalendarTranslations {
  title: string;
  navigation: {
    label: string;
    previous: string;
    next: string;
    today: string;
  };
  actions: {
    quote: string;
    createStay: string;
    retry: string;
  };
  preparation: {
    open: string;
    singular: string;
    plural: string;
    today: string;
    through: string;
  };
  statusFiltersAriaLabel: string;
  filters: {
    title: string;
    noVisibleStatuses: string;
    hiddenStatuses: (statuses: string) => string;
    includesCancelled: string;
  };
  displayModes: {
    title: string;
    options: {
      'daily-labels': {
        label: string;
        description: string;
      };
      'daily-counts': {
        label: string;
        description: string;
      };
      'entry-exit-markers': {
        label: string;
        description: string;
      };
    };
  };
  loading: string;
  empty: string;
  emptyFiltered: string;
  errorLoading: string;
  openStayInList: string;
  compactMarkerLabels: {
    start: string;
    end: string;
  };
  transferIndicators: {
    arrival: string;
    departure: string;
    arrivalAndDeparture: string;
  };
  boundaryLabels: {
    arrival: string;
    departure: string;
    arrivalAndDeparture: string;
  };
  dailyCounts: {
    singular: string;
    plural: string;
    accessibleSingular: string;
    accessiblePlural: string;
  };
  dailySummary: {
    title: string;
    totalSingular: string;
    totalPlural: string;
    visibleSingular: string;
    visiblePlural: string;
    empty: string;
    emptyFiltered: string;
    partiallyFiltered: string;
    stale: string;
    unverified: string;
    retryCalendar: string;
    movements: {
      arrival: string;
      departure: string;
      continuing: string;
    };
    scheduled: {
      arrival: string;
      departure: string;
    };
    notices: string;
    pendingReview: string;
    preparationError: string;
    close: string;
  };
}

export const CALENDAR_TRANSLATIONS = {
  es: {
    title: 'Calendario',
    navigation: {
      label: 'Navegación por mes',
      previous: 'Mes anterior',
      next: 'Mes siguiente',
      today: 'Hoy',
    },
    actions: {
      quote: 'Cotizar',
      createStay: 'Crear estadía',
      retry: 'Reintentar',
    },
    preparation: {
      open: 'Ingresos para preparar',
      singular: '{{count}} ingreso para preparar',
      plural: '{{count}} ingresos para preparar',
      today: 'Lo que queda de hoy',
      through: 'Hasta el {{date}} inclusive',
    },
    statusFiltersAriaLabel: 'Filtros de estado del calendario',
    filters: {
      title: 'Filtros',
      noVisibleStatuses: 'Ningún estado visible',
      hiddenStatuses: (statuses) => `Estados ocultos: ${statuses}`,
      includesCancelled: 'Incluye canceladas',
    },
    displayModes: {
      title: 'Vista del calendario',
      options: {
        'daily-labels': {
          label: 'Estándar',
          description: 'Los nombres de los gatos en cada día de su estadía.',
        },
        'daily-counts': {
          label: 'Totales diarios',
          description: 'El total de gatos previstos cada día.',
        },
        'entry-exit-markers': {
          label: 'Entradas y salidas',
          description: 'Las llegadas y salidas previstas.',
        },
      },
    },
    loading: 'Cargando calendario...',
    empty: 'No hay estadías en estas fechas.',
    emptyFiltered: 'No hay estadías con estos filtros. Probá cambiarlos o limpiarlos.',
    errorLoading: 'No pudimos cargar el calendario.',
    openStayInList: 'Abrir los detalles de la estadía',
    compactMarkerLabels: {
      start: 'Entrada',
      end: 'Salida',
    },
    transferIndicators: {
      arrival: 'Traslado de llegada',
      departure: 'Traslado de salida',
      arrivalAndDeparture: 'Traslado de llegada y salida',
    },
    boundaryLabels: {
      arrival: 'Llegada',
      departure: 'Salida',
      arrivalAndDeparture: 'Llegada y salida',
    },
    dailyCounts: {
      singular: '{{count}} gato',
      plural: '{{count}} gatos',
      accessibleSingular: 'Abrir el resumen diario de {{count}} gato',
      accessiblePlural: 'Abrir el resumen diario de {{count}} gatos',
    },
    dailySummary: {
      title: 'Resumen diario',
      totalSingular: 'Total: {{count}} gato',
      totalPlural: 'Total: {{count}} gatos',
      visibleSingular: '{{count}} gato visible',
      visiblePlural: '{{count}} gatos visibles',
      empty: 'No hay estadías para mostrar este día.',
      emptyFiltered: 'Hay estadías ocultas. Revisá Filtros en el calendario.',
      partiallyFiltered: 'Hay más estadías. Revisá Filtros en el calendario.',
      stale: 'No pudimos actualizar el calendario. Los datos pueden estar desactualizados.',
      unverified: 'No pudimos comprobar las estadías de este día.',
      retryCalendar: 'Reintentar calendario',
      movements: {
        arrival: 'Llegadas',
        departure: 'Salidas',
        continuing: 'Estadías que continúan',
      },
      scheduled: {
        arrival: 'Llegadas previstas',
        departure: 'Salidas previstas',
      },
      notices: 'Para resolver',
      pendingReview: 'Ficha para revisar',
      preparationError: 'No pudimos ver qué falta preparar para este día.',
      close: 'Cerrar',
    },
  },
  en: {
    title: 'Calendar',
    navigation: {
      label: 'Month navigation',
      previous: 'Previous month',
      next: 'Next month',
      today: 'Today',
    },
    actions: {
      quote: 'Quote a stay',
      createStay: 'Create stay',
      retry: 'Retry',
    },
    preparation: {
      open: 'Arrivals to prepare',
      singular: '{{count}} arrival to prepare',
      plural: '{{count}} arrivals to prepare',
      today: 'Rest of today',
      through: 'Through {{date}}',
    },
    statusFiltersAriaLabel: 'Calendar status filters',
    filters: {
      title: 'Filters',
      noVisibleStatuses: 'No visible statuses',
      hiddenStatuses: (statuses) => `Hidden statuses: ${statuses}`,
      includesCancelled: 'Includes cancelled stays',
    },
    displayModes: {
      title: 'Calendar view',
      options: {
        'daily-labels': {
          label: 'Standard',
          description: 'Cat names on every day of their stay.',
        },
        'daily-counts': {
          label: 'Daily totals',
          description: 'The total number of cats scheduled each day.',
        },
        'entry-exit-markers': {
          label: 'Arrivals and departures',
          description: 'Scheduled arrivals and departures.',
        },
      },
    },
    loading: 'Loading calendar...',
    empty: 'No stays on these dates.',
    emptyFiltered: 'No stays match these filters. Try changing or clearing them.',
    errorLoading: 'We couldn’t load the calendar.',
    openStayInList: 'Open stay details',
    compactMarkerLabels: {
      start: 'Check-in',
      end: 'Check-out',
    },
    transferIndicators: {
      arrival: 'Arrival transfer',
      departure: 'Departure transfer',
      arrivalAndDeparture: 'Arrival and departure transfers',
    },
    boundaryLabels: {
      arrival: 'Arrival',
      departure: 'Departure',
      arrivalAndDeparture: 'Arrival and departure',
    },
    dailyCounts: {
      singular: '{{count}} cat',
      plural: '{{count}} cats',
      accessibleSingular: 'Open daily summary for {{count}} cat',
      accessiblePlural: 'Open daily summary for {{count}} cats',
    },
    dailySummary: {
      title: 'Daily summary',
      totalSingular: 'Total: {{count}} cat',
      totalPlural: 'Total: {{count}} cats',
      visibleSingular: '{{count}} visible cat',
      visiblePlural: '{{count}} visible cats',
      empty: 'No stays to show for this day.',
      emptyFiltered: 'There are hidden stays. Check Filters in the calendar.',
      partiallyFiltered: 'There are more stays. Check Filters in the calendar.',
      stale: 'We couldn’t refresh the calendar. The data may be out of date.',
      unverified: 'We couldn’t check the stays for this day.',
      retryCalendar: 'Retry calendar',
      movements: {
        arrival: 'Arrivals',
        departure: 'Departures',
        continuing: 'Continuing stays',
      },
      scheduled: {
        arrival: 'Scheduled arrivals',
        departure: 'Scheduled departures',
      },
      notices: 'Needs attention',
      pendingReview: 'Submission to review',
      preparationError: 'We couldn’t check what needs to be prepared for this day.',
      close: 'Close',
    },
  },
} satisfies Record<AppLanguage, CalendarTranslations>;
