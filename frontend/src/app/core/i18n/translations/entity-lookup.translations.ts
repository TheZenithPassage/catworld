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
  applySearchFilters: (applyLabel: string) => string;
  searchChangesPending: string;
  paymentFilterPending: string;
  progress: (loaded: number, total: number) => string;
}

export const ENTITY_LOOKUP_TRANSLATIONS = {
  es: {
    clear: 'Borrar selección',
    loading: 'Buscando…',
    noResults: 'No se encontraron resultados.',
    loadFailed: 'No se pudieron cargar los resultados.',
    retry: 'Reintentar',
    required: 'Seleccioná un resultado.',
    unresolved: 'Seleccioná un resultado o borrá el texto.',
    selected: 'Selección confirmada',
    chooseCat: 'Elegí un gato de la lista o borrá el texto.',
    chooseOwner: 'Elegí un dueño de la lista o borrá el texto.',
    applySearchFilters: (applyLabel) =>
      `Elegí un gato o un dueño de la lista. Tocá «${applyLabel}» para aplicar la búsqueda.`,
    searchChangesPending: 'Los resultados siguen mostrando la búsqueda aplicada.',
    paymentFilterPending: 'Completá la selección para ver los pagos.',
    progress: (loaded, total) => `${loaded} de ${total} resultados cargados.`,
  },
  en: {
    clear: 'Clear selection',
    loading: 'Searching…',
    noResults: 'No results found.',
    loadFailed: 'Results could not be loaded.',
    retry: 'Retry',
    required: 'Select a result.',
    unresolved: 'Select a result or clear the text.',
    selected: 'Selection confirmed',
    chooseCat: 'Choose a cat from the list or clear the text.',
    chooseOwner: 'Choose an owner from the list or clear the text.',
    applySearchFilters: (applyLabel) =>
      `Choose a cat or owner from the list. Select “${applyLabel}” to apply the search.`,
    searchChangesPending: 'Results still show the last applied search.',
    paymentFilterPending: 'Finish selecting a cat or owner to see payments.',
    progress: (loaded, total) => `${loaded} of ${total} results loaded.`,
  },
} satisfies Record<AppLanguage, EntityLookupTranslations>;
