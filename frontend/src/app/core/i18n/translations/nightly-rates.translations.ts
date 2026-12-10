import { AppLanguage } from '../app-language';
import { NightlyReferenceRateKey } from '../../../features/nightly-rates/models/nightly-reference-rate.model';

export interface NightlyRatesTranslations {
  title: string;
  description: string;
  totalPriceExplanation: string;
  loading: string;
  loadError: string;
  retry: string;
  unavailable: string;
  categories: Record<NightlyReferenceRateKey, string>;
  periods: {
    label: string;
    initial: string;
    current: string;
    add: string;
    effectiveFrom: string;
    save: string;
    cancel: string;
    invalidDate: string;
    duplicateDate: string;
    atLeastOneRate: string;
    draftExplanation: string;
  };
  form: {
    rateLabel: string;
    configure: string;
    change: string;
    clear: string;
    saving: string;
    clearing: string;
    errors: { required: string; positiveWhole: string; tooLong: string };
  };
  errors: {
    validation: string;
    forbidden: string;
    conflict: string;
    mutation: string;
    refresh: string;
  };
  transfer: {
    title: string;
    rateLabel: string;
    unavailable: string;
    configure: string;
    change: string;
    clear: string;
    saving: string;
    clearing: string;
  };
  litter: {
    title: string;
    rateLabel: string;
    loadError: string;
  };
}

export const NIGHTLY_RATES_TRANSLATIONS = {
  es: {
    title: 'Tarifas por noche de referencia',
    description: 'Consultá las tarifas por cantidad de gatos, duración y fecha de vigencia.',
    totalPriceExplanation:
      'Cada valor es el precio total de toda la estadía por noche para esa categoría, no un monto por gato.',
    loading: 'Cargando las tarifas por noche…',
    loadError: 'No se pudieron cargar las tarifas por noche actuales.',
    retry: 'Reintentar',
    unavailable: 'No disponible temporalmente',
    categories: {
      ONE_CAT: 'Un gato — menos de 7 noches',
      ONE_CAT_7_TO_14: 'Un gato — 7–14 noches',
      ONE_CAT_15_TO_29: 'Un gato — 15–29 noches',
      ONE_CAT_30_PLUS: 'Un gato — 30+ noches',
      TWO_CATS: 'Dos gatos',
      THREE_PLUS_CATS: 'Tres o más gatos',
    },
    periods: {
      label: 'Vigencia de las tarifas',
      initial: 'Período inicial',
      current: 'Vigente hoy',
      add: 'Agregar período',
      effectiveFrom: 'Vigente desde',
      save: 'Guardar período',
      cancel: 'Cancelar',
      invalidDate: 'Ingresá una fecha de vigencia válida.',
      duplicateDate: 'Ya hay un período que empieza en esa fecha.',
      atLeastOneRate: 'Ingresá una tarifa como mínimo.',
      draftExplanation:
        'Los importes se copian del período seleccionado. Revisalos antes de guardar.',
    },
    form: {
      rateLabel: 'Precio total por noche',
      configure: 'Configurar',
      change: 'Cambiar',
      clear: 'Quitar tarifa',
      saving: 'Guardando…',
      clearing: 'Quitando…',
      errors: {
        required: 'Ingresá un monto entero positivo.',
        positiveWhole: 'El monto debe ser un número entero positivo sin decimales.',
        tooLong: 'El monto puede tener como máximo 19 dígitos.',
      },
    },
    errors: {
      validation: 'El servidor rechazó el monto. Revisalo e intentá de nuevo.',
      forbidden: 'Ya no tenés permiso para cambiar esta tarifa.',
      conflict: 'La tarifa cambió al mismo tiempo. Volvé a intentarlo con los valores actuales.',
      mutation: 'No se pudo guardar el cambio. Intentá de nuevo.',
      refresh: 'El cambio se guardó, pero no se pudieron actualizar las tarifas actuales.',
    },
    transfer: {
      title: 'Asistencia de traslado',
      rateLabel: 'Precio por trayecto',
      unavailable: 'No disponible',
      configure: 'Configurar',
      change: 'Cambiar',
      clear: 'Quitar tarifa',
      saving: 'Guardando…',
      clearing: 'Quitando…',
    },
    litter: {
      title: 'Piedritas de CatWorld',
      rateLabel: 'Precio por kg',
      loadError: 'No se pudo cargar la tarifa de piedritas.',
    },
  },
  en: {
    title: 'Nightly reference rates',
    description: 'View rates by cat count, length of stay and effective date.',
    totalPriceExplanation:
      'Each value is the total whole-stay price per night for that category, not a per-cat amount.',
    loading: 'Loading nightly rates…',
    loadError: 'The current nightly rates could not be loaded.',
    retry: 'Retry',
    unavailable: 'Temporarily unavailable',
    categories: {
      ONE_CAT: 'One cat — under 7 nights',
      ONE_CAT_7_TO_14: 'One cat — 7–14 nights',
      ONE_CAT_15_TO_29: 'One cat — 15–29 nights',
      ONE_CAT_30_PLUS: 'One cat — 30+ nights',
      TWO_CATS: 'Two cats',
      THREE_PLUS_CATS: 'Three or more cats',
    },
    periods: {
      label: 'Rate period',
      initial: 'Initial period',
      current: 'Current',
      add: 'Add period',
      effectiveFrom: 'Effective from',
      save: 'Save period',
      cancel: 'Cancel',
      invalidDate: 'Enter a valid effective date.',
      duplicateDate: 'A period already starts on that date.',
      atLeastOneRate: 'Enter at least one rate.',
      draftExplanation: 'Amounts are copied from the selected period. Review them before saving.',
    },
    form: {
      rateLabel: 'Total price per night',
      configure: 'Configure',
      change: 'Change',
      clear: 'Clear rate',
      saving: 'Saving…',
      clearing: 'Clearing…',
      errors: {
        required: 'Enter a positive whole number.',
        positiveWhole: 'The amount must be a positive whole number without decimals.',
        tooLong: 'The amount can contain at most 19 digits.',
      },
    },
    errors: {
      validation: 'The server rejected this amount. Review it and try again.',
      forbidden: 'You no longer have permission to change this rate.',
      conflict: 'The rate changed at the same time. Try again with the current values.',
      mutation: 'The change could not be saved. Try again.',
      refresh: 'The change was saved, but the current rates could not be refreshed.',
    },
    transfer: {
      title: 'Transfer assistance',
      rateLabel: 'Price per leg',
      unavailable: 'Unavailable',
      configure: 'Configure',
      change: 'Change',
      clear: 'Clear rate',
      saving: 'Saving…',
      clearing: 'Clearing…',
    },
    litter: {
      title: 'CatWorld litter',
      rateLabel: 'Price per kg',
      loadError: 'The litter rate could not be loaded.',
    },
  },
} satisfies Record<AppLanguage, NightlyRatesTranslations>;
