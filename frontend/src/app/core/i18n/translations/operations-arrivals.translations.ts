import { AppLanguage } from '../app-language';

interface ArrivalsTranslations {
  title: string;
  backToCalendar: string;
  settings: string;
  daysAhead: string;
  invalidDaysAhead: string;
  arrival: string;
  departure: string;
  openStay: string;
  shareProfile: string;
  reviewProposal: string;
  reviewedArrivalRemoved: string;
  loading: string;
  empty: string;
  error: string;
  retry: string;
  refresh: string;
}

export const OPERATIONS_ARRIVALS_TRANSLATIONS = {
  es: {
    title: 'Ingresos para preparar',
    backToCalendar: 'Volver al calendario',
    settings: 'Período',
    daysAhead: 'Días desde hoy',
    invalidDaysAhead: 'Ingresá un número entero de 0 o más.',
    arrival: 'Ingreso',
    departure: 'Salida',
    openStay: 'Ver estadía',
    shareProfile: 'Compartir ficha',
    reviewProposal: 'Revisar ficha recibida',
    reviewedArrivalRemoved: 'La estadía revisada ya no figura entre los ingresos para preparar.',
    loading: 'Cargando ingresos para preparar…',
    empty: 'No hay llegadas que necesiten preparación en estas fechas.',
    error: 'No se pudieron cargar los ingresos para preparar.',
    retry: 'Reintentar',
    refresh: 'Actualizar',
  },
  en: {
    title: 'Arrivals to prepare',
    backToCalendar: 'Back to calendar',
    settings: 'Date range',
    daysAhead: 'Days from today',
    invalidDaysAhead: 'Enter a whole number of 0 or more.',
    arrival: 'Arrival',
    departure: 'Departure',
    openStay: 'View stay',
    shareProfile: 'Share cat form',
    reviewProposal: 'Review submitted form',
    reviewedArrivalRemoved: 'The reviewed stay is no longer listed among arrivals to prepare.',
    loading: 'Loading arrivals to prepare…',
    empty: 'No arrivals need preparation on these dates.',
    error: 'Arrivals to prepare could not be loaded.',
    retry: 'Try again',
    refresh: 'Refresh',
  },
} satisfies Record<AppLanguage, ArrivalsTranslations>;
