import { AppLanguage } from '../app-language';

export interface EntityLookupTranslations {
  clear: string;
  loading: string;
  noResults: string;
  loadFailed: string;
  retry: string;
  required: string;
  unresolved: string;
  selected: string;
  chooseCat: string;
  chooseOwner: string;
  searchChangesPending: (applyLabel: string) => string;
  paymentFilterPending: string;
  progress: (loaded: number, total: number) => string;
}

export const ENTITY_LOOKUP_TRANSLATIONS = {
  es: {
    clear: 'Borrar selección',
    loading: 'Buscando…',
    noResults: 'No encontramos coincidencias. Probá con otro nombre.',
    loadFailed: 'No pudimos completar la búsqueda.',
    retry: 'Reintentar',
    required: 'Elegí una opción de la lista.',
    unresolved: 'Elegí una opción de la lista o borrá el texto.',
    selected: 'Selección confirmada',
    chooseCat: 'Elegí un gato de la lista o borrá el texto.',
    chooseOwner: 'Elegí un dueño de la lista o borrá el texto.',
    searchChangesPending: (applyLabel) =>
      `Seguís viendo los resultados anteriores. Usá «${applyLabel}» para actualizarlos.`,
    paymentFilterPending:
      'Elegí un gato o un dueño de la lista, o borrá lo que escribiste para ver los pagos.',
    progress: (loaded, total) => `${loaded} de ${total} resultados cargados.`,
  },
  en: {
    clear: 'Clear selection',
    loading: 'Searching…',
    noResults: 'No matches. Try another name.',
    loadFailed: 'We couldn’t complete the search.',
    retry: 'Retry',
    required: 'Choose an option from the list.',
    unresolved: 'Choose an option from the list or clear the text.',
    selected: 'Selection confirmed',
    chooseCat: 'Choose a cat from the list or clear the text.',
    chooseOwner: 'Choose an owner from the list or clear the text.',
    searchChangesPending: (applyLabel) =>
      `You’re still seeing the previous results. Select “${applyLabel}” to update them.`,
    paymentFilterPending:
      'Choose a cat or owner from the list, or clear what you typed to see payments.',
    progress: (loaded, total) => `${loaded} of ${total} results loaded.`,
  },
} satisfies Record<AppLanguage, EntityLookupTranslations>;
