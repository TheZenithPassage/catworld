import { AppLanguage } from '../app-language';
import { NightlyReferenceRateKey } from '../../../features/nightly-rates/models/nightly-reference-rate.model';
import { SensitiveEconomicEventType } from '../../../features/sensitive-activity/models/sensitive-economic-activity';

export interface SensitiveActivityTranslations {
  title: string;
  description: string;
  loading: string;
  empty: string;
  forbidden: string;
  malformed: string;
  failure: string;
  retry: string;
  openDetail: string;
  detailTitle: string;
  close: string;
  unavailable: string;
  filters: {
    stayPeriod: string;
    incompatibleEvent: string;
    active: string;
    staySubtitle: string;
    pendingTitle: string;
    pendingMessage: string;
    general: string;
    affectedStay: string;
    eventOccurred: string;
    stayFrom: string;
    stayTo: string;
    findStay: string;
    stayCriteriaHelp: string;
    invalidStayPeriod: string;
    chooseOneEntity: string;
    candidates: string;
    candidatesLoading: string;
    candidatesEmpty: string;
    candidatesError: string;
    select: string;
    change: string;
    removeStay: string;
    label: string;
    actorId: string;
    occurredFrom: string;
    occurredTo: string;
    eventType: string;
    allTypes: string;
    ownerId: string;
    catId: string;
    stayId: string;
    apply: string;
    refresh: string;
    clear: string;
    invalidPeriod: string;
    invalidBusinessDateTime: string;
    invalidDateTime: string;
    invalidId: string;
  };
  eventHelp: Partial<Record<SensitiveEconomicEventType, string>>;
  events: Record<SensitiveEconomicEventType, string>;
  categories: Record<NightlyReferenceRateKey, string>;
  fields: Record<
    | 'actor'
    | 'occurredAt'
    | 'category'
    | 'previousRate'
    | 'newRate'
    | 'retainedRate'
    | 'nights'
    | 'suggestedAmount'
    | 'arrivalTransfer'
    | 'departureTransfer'
    | 'transferWaived'
    | 'transferRate'
    | 'transfer'
    | 'agreement'
    | 'previousAgreement'
    | 'newAgreement'
    | 'amount'
    | 'previousAmount'
    | 'newAmount'
    | 'paymentDate'
    | 'note'
    | 'registeredBy'
    | 'registeredAt'
    | 'annulled'
    | 'reason'
    | 'stay'
    | 'owner'
    | 'cats'
    | 'stayDates'
    | 'cancelledAt',
    string
  >;
  yes: string;
  no: string;
}

const sharedEvents = {
  NIGHTLY_RATE_CHANGED: 'Nightly rate changed',
  PRICING_OVERRIDE: 'Pricing override',
  AGREED_AMOUNT_CORRECTED: 'Agreed amount corrected',
  PAYMENT_EDITED: 'Payment edited',
  PAYMENT_ANNULLED: 'Payment voided',
  PAYMENT_REMOVED: 'Payment removed',
} satisfies Record<SensitiveEconomicEventType, string>;

export const SENSITIVE_ACTIVITY_TRANSLATIONS = {
  es: {
    title: 'Historial de precios y pagos',
    description:
      'Consultá quién cambió una tarifa, corrigió un precio o editó, anuló o eliminó un pago.',
    loading: 'Cargando historial…',
    empty: 'No hay cambios que coincidan con estos filtros. Probá cambiarlos o limpiarlos.',
    forbidden: 'Ya no tenés permiso para consultar esta actividad.',
    malformed: 'No pudimos mostrar el historial. Volvé a intentarlo.',
    failure: 'No pudimos cargar el historial.',
    retry: 'Reintentar',
    openDetail: 'Abrir detalle',
    detailTitle: 'Detalle de actividad',
    close: 'Cerrar',
    unavailable: 'No disponible',
    filters: {
      stayPeriod: 'Período de estadía',
      incompatibleEvent:
        'Para ver cambios de tarifa, quitá los filtros de estadía o elegí otro tipo de cambio.',
      general: 'General',
      active: 'Filtros activos',
      staySubtitle: 'Filtrá por fechas de estadía o elegí una estadía exacta.',
      pendingTitle: 'Cambios sin aplicar',
      pendingMessage: 'Aplicá los filtros para actualizar los resultados.',
      affectedStay: 'Contexto de la estadía afectada',
      eventOccurred: 'Fecha del cambio',
      stayFrom: 'Estadía desde',
      stayTo: 'Estadía hasta',
      findStay: 'Buscar estadía específica',
      stayCriteriaHelp: 'Seleccioná un dueño, un gato o fechas válidas para buscar una estadía.',
      invalidStayPeriod:
        'Revisá las fechas. «Estadía desde» no puede quedar después de «Estadía hasta».',
      chooseOneEntity: 'Seleccioná un dueño o un gato, no ambos.',
      candidates: 'Estadías coincidentes',
      candidatesLoading: 'Buscando estadías…',
      candidatesEmpty: 'No hay estadías que coincidan.',
      candidatesError: 'No se pudieron cargar las estadías.',
      select: 'Seleccionar',
      change: 'Cambiar',
      removeStay: 'Quitar estadía exacta',
      label: 'Filtros del historial de precios y pagos',
      actorId: 'Usuario',
      occurredFrom: 'Desde',
      occurredTo: 'Hasta',
      eventType: 'Tipo de cambio',
      allTypes: 'Todos los cambios',
      ownerId: 'Dueño',
      catId: 'Gato',
      stayId: 'Estadía exacta',
      apply: 'Aplicar filtros',
      refresh: 'Actualizar',
      clear: 'Limpiar filtros',
      invalidPeriod: 'La fecha inicial debe ser anterior a la final.',
      invalidBusinessDateTime: 'Esa hora no existe en la fecha elegida. Probá con otra hora.',
      invalidDateTime: 'Ingresá una fecha y hora válidas.',
      invalidId: 'Revisá los nombres seleccionados. Si hace falta, elegilos de nuevo.',
    },
    eventHelp: {
      PRICING_OVERRIDE: 'Precio acordado que sustituye la referencia de la estadía.',
      AGREED_AMOUNT_CORRECTED: 'Corrección del monto acordado de una estadía existente.',
    },
    events: {
      NIGHTLY_RATE_CHANGED: 'Tarifa por noche modificada',
      PRICING_OVERRIDE: 'Excepción de precio',
      AGREED_AMOUNT_CORRECTED: 'Monto acordado corregido',
      PAYMENT_EDITED: 'Pago editado',
      PAYMENT_ANNULLED: 'Pago anulado',
      PAYMENT_REMOVED: 'Pago eliminado',
    },
    categories: {
      ONE_CAT: 'Un gato — menos de 7 noches',
      ONE_CAT_7_TO_14: 'Un gato — 7–14 noches',
      ONE_CAT_15_TO_29: 'Un gato — 15–29 noches',
      ONE_CAT_30_PLUS: 'Un gato — 30+ noches',
      TWO_CATS: 'Dos gatos',
      THREE_PLUS_CATS: 'Tres o más gatos',
    },
    fields: {
      actor: 'Usuario',
      occurredAt: 'Fecha y hora',
      category: 'Categoría',
      previousRate: 'Tarifa anterior',
      newRate: 'Tarifa nueva',
      retainedRate: 'Tarifa aplicada',
      nights: 'Noches',
      suggestedAmount: 'Monto sugerido',
      arrivalTransfer: 'Traslado de llegada',
      departureTransfer: 'Traslado de salida',
      transferWaived: 'Traslado exento',
      transferRate: 'Tarifa de traslado aplicada',
      transfer: 'Monto de traslado',
      agreement: 'Monto acordado',
      previousAgreement: 'Acuerdo anterior',
      newAgreement: 'Acuerdo nuevo',
      amount: 'Monto',
      previousAmount: 'Monto anterior',
      newAmount: 'Monto nuevo',
      paymentDate: 'Fecha del pago',
      note: 'Nota',
      registeredBy: 'Registrado por',
      registeredAt: 'Registrado el',
      annulled: 'Anulado',
      reason: 'Motivo',
      stay: 'Estadía',
      owner: 'Dueño',
      cats: 'Gatos',
      stayDates: 'Fechas de estadía',
      cancelledAt: 'Cancelada el',
    },
    yes: 'Sí',
    no: 'No',
  },
  en: {
    title: 'Price and payment history',
    description:
      'See who changed a rate, corrected a price, or edited, voided or deleted a payment.',
    loading: 'Loading history…',
    empty: 'No changes match these filters. Try changing or clearing them.',
    forbidden: 'You no longer have permission to view this activity.',
    malformed: 'We couldn’t display the history. Try again.',
    failure: 'We couldn’t load the history.',
    retry: 'Retry',
    openDetail: 'Open detail',
    detailTitle: 'Activity detail',
    close: 'Close',
    unavailable: 'Unavailable',
    filters: {
      stayPeriod: 'Stay period',
      incompatibleEvent:
        'To see nightly-rate changes, remove the stay filters or choose a different type of change.',
      general: 'General',
      active: 'Active filters',
      staySubtitle: 'Filter by stay dates or choose one exact stay.',
      pendingTitle: 'Unapplied changes',
      pendingMessage: 'Apply filters to update the results.',
      affectedStay: 'Affected Stay Context',
      eventOccurred: 'When the change happened',
      stayFrom: 'Stay From',
      stayTo: 'Stay To',
      findStay: 'Find specific stay',
      stayCriteriaHelp: 'Choose an owner, cat or valid stay dates to search.',
      invalidStayPeriod: 'Check the stay dates. “Stay From” can’t be after “Stay To.”',
      chooseOneEntity: 'Choose an owner or cat, not both.',
      candidates: 'Matching stays',
      candidatesLoading: 'Loading stays…',
      candidatesEmpty: 'No matching stays.',
      candidatesError: 'Could not load stays.',
      select: 'Select',
      change: 'Change',
      removeStay: 'Remove exact stay',
      label: 'Price and payment history filters',
      actorId: 'User',
      occurredFrom: 'From',
      occurredTo: 'To',
      eventType: 'Change type',
      allTypes: 'All changes',
      ownerId: 'Owner',
      catId: 'Cat',
      stayId: 'Exact Stay',
      apply: 'Apply filters',
      refresh: 'Refresh',
      clear: 'Clear filters',
      invalidPeriod: 'The start date must be earlier than the end date.',
      invalidBusinessDateTime: 'That time doesn’t exist on the selected date. Choose another time.',
      invalidDateTime: 'Enter a valid date and time.',
      invalidId: 'Check the selected names. Choose them again if needed.',
    },
    eventHelp: {
      PRICING_OVERRIDE: 'An agreed price that overrides the stay reference price.',
      AGREED_AMOUNT_CORRECTED: 'A correction to an existing stay’s agreed amount.',
    },
    events: sharedEvents,
    categories: {
      ONE_CAT: 'One cat — under 7 nights',
      ONE_CAT_7_TO_14: 'One cat — 7–14 nights',
      ONE_CAT_15_TO_29: 'One cat — 15–29 nights',
      ONE_CAT_30_PLUS: 'One cat — 30+ nights',
      TWO_CATS: 'Two cats',
      THREE_PLUS_CATS: 'Three or more cats',
    },
    fields: {
      actor: 'User',
      occurredAt: 'Date and time',
      category: 'Category',
      previousRate: 'Previous rate',
      newRate: 'New rate',
      retainedRate: 'Retained rate',
      nights: 'Nights',
      suggestedAmount: 'Suggested amount',
      arrivalTransfer: 'Arrival transfer',
      departureTransfer: 'Departure transfer',
      transferWaived: 'Transfer waived',
      transferRate: 'Retained transfer rate',
      transfer: 'Transfer amount',
      agreement: 'Agreed amount',
      previousAgreement: 'Previous agreement',
      newAgreement: 'New agreement',
      amount: 'Amount',
      previousAmount: 'Previous amount',
      newAmount: 'New amount',
      paymentDate: 'Payment date',
      note: 'Note',
      registeredBy: 'Registered by',
      registeredAt: 'Registered at',
      annulled: 'Voided',
      reason: 'Reason',
      stay: 'Stay',
      owner: 'Owner',
      cats: 'Cats',
      stayDates: 'Stay dates',
      cancelledAt: 'Cancelled at',
    },
    yes: 'Yes',
    no: 'No',
  },
} satisfies Record<AppLanguage, SensitiveActivityTranslations>;
