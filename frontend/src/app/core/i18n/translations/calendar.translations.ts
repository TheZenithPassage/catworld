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
  };
  statusFiltersAriaLabel: string;
  filters: {
    title: string;
    noVisibleStatuses: string;
    noneApplied: string;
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
    empty: string;
    movements: {
      arrival: string;
      departure: string;
      continuing: string;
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
    },
    statusFiltersAriaLabel: 'Filtros de estado del calendario',
    filters: {
      title: 'Filtros',
      noVisibleStatuses: 'Ningún estado visible',
      noneApplied: 'Sin filtros aplicados',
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
          description: 'Muestra un resumen compacto del total de gatos de cada día.',
        },
        'entry-exit-markers': {
          label: 'Entradas y salidas',
          description: 'Muestra solo el inicio y el final de cada estadía.',
        },
      },
    },
    loading: 'Cargando calendario...',
    empty: 'No hay estadías en el período mostrado.',
    emptyFiltered: 'Ninguna estadía coincide con los filtros seleccionados.',
    errorLoading: 'Error al cargar el calendario',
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
      empty: 'No hay estadías para este día con los filtros seleccionados.',
      movements: {
        arrival: 'Llegadas',
        departure: 'Salidas',
        continuing: 'Estadías que continúan',
      },
      notices: 'Para resolver',
      pendingReview: 'Ficha para revisar',
      preparationError: 'No pudimos cargar los pendientes de este día.',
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
      quote: 'Get a quote',
      createStay: 'Create stay',
      retry: 'Retry',
    },
    preparation: {
      open: 'Arrivals to prepare',
      singular: '{{count}} arrival to prepare',
      plural: '{{count}} arrivals to prepare',
    },
    statusFiltersAriaLabel: 'Calendar status filters',
    filters: {
      title: 'Filters',
      noVisibleStatuses: 'No visible statuses',
      noneApplied: 'No filters applied',
    },
    displayModes: {
      title: 'Calendar view',
      options: {
        'daily-labels': {
          label: 'Standard',
          description: 'Cat names on every day of their stay.',
        },
        'daily-counts': {
          label: 'Daily counts',
          description: 'Shows a compact summary of the total cats for each day.',
        },
        'entry-exit-markers': {
          label: 'Arrivals & exits',
          description: 'Shows only the start and end of each stay.',
        },
      },
    },
    loading: 'Loading calendar...',
    empty: 'No stays in the displayed period.',
    emptyFiltered: 'No stays match the selected filters.',
    errorLoading: 'Error loading calendar',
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
      empty: 'No stays for this day match the selected filters.',
      movements: {
        arrival: 'Arrivals',
        departure: 'Departures',
        continuing: 'Continuing stays',
      },
      notices: 'Needs attention',
      pendingReview: 'Submission to review',
      preparationError: 'Could not load items needing attention for this day.',
      close: 'Close',
    },
  },
} satisfies Record<AppLanguage, CalendarTranslations>;
