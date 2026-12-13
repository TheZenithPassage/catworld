import { AppLanguage } from '../app-language';

export interface StaysTranslations {
  emptyValue: string;
  nights: {
    singular: string;
    plural: string;
  };
  status: {
    reserved: string;
    'checked-in': string;
    'checked-out': string;
    cancelled: string;
  };
  operationalIndicators: {
    transferAssistance: string;
  };
  pricing: {
    title: string;
    loading: string;
    enterInputs: string;
    nights: string;
    retainedRate: string;
    accommodation: string;
    transfer: string;
    transferAssistance: string;
    transferLegs: string;
    transferRate: string;
    transferUnavailable: string;
    litter: {
      title: string;
      catLabel: (name: string) => string;
      choices: Record<'OWN' | 'HALF' | 'ONE', string>;
      perKg: (rate: string) => string;
      totalKg: (weight: string) => string;
      unavailable: string;
      change: string;
      unconfirmed: string;
    };
    arrivalTransfer: string;
    departureTransfer: string;
    transferWaived: string;
    suggestion: string;
    agreement: string;
    finalPrice: string;
    correctedPrice: string;
    currentAgreement: string;
    reason: string;
    reasonDifferentPlaceholder: string;
    reasonSuggestedPlaceholder: string;
    unavailable: string;
    pricePending: string;
    markPricePending: string;
    confirmPendingPrice: string;
    pendingPriceSubmitting: string;
    pendingPriceNoLongerPending: string;
    useSuggestedAmount: (amount: string) => string;
    useCurrentRate: string;
    useOriginalRate: string;
    returnWithoutRate: string;
    useCurrentTransferRate: string;
    useCapturedTransferRate: string;
    confirm: string;
    confirmAfterReason: string;
    confirmed: string;
    stale: string;
    staleUpdate: string;
    noReconfirmation: string;
    adminRequired: string;
    economics: string;
    noPaymentInformation: string;
    totalPaid: string;
    remaining: string;
    correctAgreement: string;
    correctionTitle: string;
    correctionReason: string;
    correctionSubmitting: string;
    correct: string;
    cancelCorrection: string;
    errors: {
      invalidAmount: string;
      reasonRequired: string;
      confirmationRequired: string;
      previewRequired: string;
      previewFailed: string;
      stale: string;
      adminRequired: string;
      correctionReasonRequired: string;
      correctionFailed: string;
    };
  };
  pricingPage: {
    title: string;
    breakdown: string;
    description: string;
    back: string;
    loading: string;
    loadFailed: string;
    noEconomics: string;
  };
  payments: {
    title: string;
    description: string;
    empty: string;
    amount: string;
    amountHint: string;
    date: string;
    note: string;
    state: string;
    active: string;
    annulled: string;
    registeredBy: string;
    registeredAt: string;
    annulledBy: string;
    annulledAt: string;
    register: string;
    edit: string;
    annul: string;
    remove: string;
    save: string;
    cancel: string;
    paymentDate: string;
    reason: string;
    removalReason: string;
    removingSubject: string;
    readOnlyStay: string;
    dismissError: string;
    retryRemoval: string;
    submitting: string;
    dialogTitles: { register: string; edit: string; annul: string };
    errors: {
      amountRequired: string;
      invalidAmount: string;
      amountUnchanged: string;
      dateRequired: string;
      reasonRequired: string;
      validation: string;
      overpayment: string;
      registerOverpayment: string;
      editOverpayment: string;
      totalLimit: string;
      activeFloor: string;
      permission: string;
      missing: string;
      conflict: string;
      generic: string;
    };
  };
  filters: {
    dateFrom: string;
    dateTo: string;
    dateMatchMode: string;
    dateModes: Record<'OVERLAPS' | 'STAY_WITHIN_RANGE' | 'RANGE_WITHIN_STAY', string>;
    invalidDateRange: string;
    invalidDate: string;
    dateOutOfRange: string;
    dateHelp: Record<
      'OVERLAPS' | 'STAY_WITHIN_RANGE' | 'RANGE_WITHIN_STAY',
      {
        both: (from: string, to: string) => string;
        sameDay: (date: string) => string;
        from: (from: string) => string;
        to: (to: string) => string;
      }
    >;
    apply: string;
    clear: string;
    searchAriaLabel: string;
    cat: string;
    searchCat: string;
    noCatsMatch: string;
    owner: string;
    searchOwnerOrCats: string;
    noOwnersMatch: string;
  };
  vaccineConflict: {
    title: string;
    description: string;
    vaccine: {
      rabies: string;
      tripleFeline: string;
    };
    reason: {
      MISSING: string;
      EXPIRED_BY_ARRIVAL: string;
      EXPIRES_DURING_STAY: string;
    };
    actions: {
      dismiss: string;
      cancel: string;
      continue: string;
    };
  };
  cancellation: {
    action: string;
    title: string;
    description: string;
    cats: string;
    period: string;
    consequence: string;
    dismiss: string;
    confirm: string;
    cancelling: string;
    retry: string;
    failed: string;
    contextLoadFailed: string;
  };
  overview: {
    title: string;
    description: string;
    create: string;
    statusFiltersAriaLabel: string;
    openDetailAriaLabel: (cats: string, owner: string, start: string, end: string) => string;
    loading: string;
    retry: string;
    empty: string;
    emptyFiltered: string;
    errorLoading: string;
    errorCancelling: string;
    table: {
      state: string;
      start: string;
      end: string;
      nights: string;
      cats: string;
      owner: string;
      notes: string;
      actions: string;
    };
    edit: string;
    paymentHistory: string;
    cancel: string;
    cancelling: string;
    alreadyCancelled: string;
    alreadyCheckedOut: string;
    cancelConfirmPrefix: string;
    cancelConfirmSuffix: string;
    catSingular: string;
    catPlural: string;
  };
  create: {
    title: string;
    description: string;
    cancel: string;
    loading: string;
    owner: string;
    selectOwner: string;
    createOwner: string;
    selectOwnerForCats: string;
    catsForOwner: string;
    noCatsForOwner: string;
    createCat: string;
    startDateTime: string;
    endDateTime: string;
    notes: string;
    submit: string;
    submitting: string;
    errors: {
      loadFormDataFailed: string;
      selectAtLeastOneCat: string;
      datesRequired: string;
      endAfterStart: string;
      createFailed: string;
      bookingConflict: (catName: string) => string;
      notesTooLong: string;
    };
  };
  edit: {
    title: string;
    description: string;
    backToStays: string;
    loading: string;
    owner: string;
    cats: string;
    startDateTime: string;
    endDateTime: string;
    notes: string;
    submit: string;
    submitting: string;
    errors: {
      stayIdMissing: string;
      closedCannotBeModified: string;
      loadFailed: string;
      dataNotLoaded: string;
      datesRequired: string;
      arrivalDayLocked: string;
      endBeforeActualArrival: string;
      endAfterStart: string;
      updateFailed: string;
      notesTooLong: string;
    };
  };
  detail: {
    title: string;
    close: string;
    edit: string;
    loading: string;
    loadFailed: string;
    operationalLoadFailed: string;
    retry: string;
    cancelEdit: string;
    start: string;
    end: string;
    nights: string;
    notes: string;
    owner: string;
    cats: string;
    status: string;
    pricing: string;
    movement: {
      scheduledArrival: string;
      scheduledDeparture: string;
      actualArrival: string;
      actualDeparture: string;
      arrivalDetails: string;
      departureDetails: string;
      recordedBy: string;
      correctedBy: string;
    };
  };
}

export const STAYS_TRANSLATIONS = {
  es: {
    emptyValue: '-',
    nights: {
      singular: 'noche',
      plural: 'noches',
    },
    status: {
      reserved: 'Reservada',
      'checked-in': 'En curso',
      'checked-out': 'Finalizada',
      cancelled: 'Cancelada',
    },
    operationalIndicators: {
      transferAssistance: 'Traslado requerido',
    },
    pricing: {
      title: 'Precio acordado',
      loading: 'Calculando la propuesta de precio...',
      enterInputs: 'Seleccioná fechas y gatos válidos para obtener la propuesta.',
      nights: 'Noches',
      retainedRate: 'Tarifa aplicada',
      accommodation: 'Alojamiento',
      transfer: 'Traslado',
      transferAssistance: 'Asistencia de traslado',
      transferLegs: 'Tramos de traslado',
      transferRate: 'Tarifa de traslado aplicada',
      transferUnavailable: 'No hay tarifa de traslado disponible; el traslado aporta 0.',
      litter: {
        title: 'Piedritas de CatWorld',
        catLabel: (name) => `Piedritas para ${name}`,
        choices: {
          OWN: 'Trae sus propias piedritas',
          HALF: 'Usa las de CatWorld (½ kg/día)',
          ONE: 'Usa las de CatWorld (1 kg/día)',
        },
        perKg: (rate) => `Tarifa de piedritas de ${rate} por kg`,
        totalKg: (weight) => `${weight} kg en la estadía`,
        unavailable:
          'La cotización está incompleta porque falta la tarifa de piedritas de CatWorld.',
        change: 'Cambiar',
        unconfirmed: 'Por confirmar',
      },
      arrivalTransfer: 'Traslado de ida',
      departureTransfer: 'Traslado de vuelta',
      transferWaived: 'Traslados sin cargo',
      suggestion: 'Precio sugerido',
      agreement: 'Precio acordado',
      finalPrice: 'Precio final',
      correctedPrice: 'Precio corregido',
      currentAgreement: 'Precio acordado actual',
      reason: 'Motivo del precio',
      reasonDifferentPlaceholder: 'Indicá el motivo si no se usa el monto sugerido',
      reasonSuggestedPlaceholder: 'Motivo opcional',
      unavailable: 'No disponible',
      pricePending: 'Precio por definir',
      markPricePending: 'Marcar el precio como pendiente',
      confirmPendingPrice: 'Confirmar precio',
      pendingPriceSubmitting: 'Confirmando precio…',
      pendingPriceNoLongerPending:
        'El precio ya no está pendiente. Volvé al detalle para actualizarlo.',
      useSuggestedAmount: (amount) => `Usar ${amount}`,
      useCurrentRate: 'Usar tarifa actual',
      useOriginalRate: 'Usar tarifa original',
      returnWithoutRate: 'Volver sin tarifa',
      useCurrentTransferRate: 'Usar tarifa de traslado actual',
      useCapturedTransferRate: 'Usar tarifa de traslado aplicada',
      confirm: 'Confirmar precio',
      confirmAfterReason: 'Agregá un motivo para confirmar',
      confirmed: 'Precio confirmado',
      stale: 'La base del precio cambió. Revisá la nueva propuesta y volvé a confirmarla.',
      staleUpdate: 'La base del precio cambió. Revisá la propuesta actualizada antes de guardar.',
      noReconfirmation: 'Este cambio no requiere volver a confirmar el precio.',
      adminRequired: 'Solo un administrador puede completar un cambio que modifica el precio.',
      economics: 'Economía',
      noPaymentInformation: 'No hay información de pago',
      totalPaid: 'Total pagado',
      remaining: 'Pendiente',
      correctAgreement: 'Corregir precio acordado',
      correctionTitle: 'Corregir precio acordado',
      correctionReason: 'Motivo de la corrección',
      correctionSubmitting: 'Guardando corrección...',
      correct: 'Guardar corrección',
      cancelCorrection: 'Cancelar',
      errors: {
        invalidAmount: 'Ingresá un monto entero no negativo de hasta 19 dígitos.',
        reasonRequired: 'Indicá un motivo cuando el monto difiere de la propuesta.',
        confirmationRequired: 'Revisá y confirmá el precio actual antes de continuar.',
        previewRequired: 'Es necesaria una propuesta de precio actual.',
        previewFailed: 'No se pudo obtener la propuesta de precio.',
        stale: 'La confirmación del precio está desactualizada. Confirmá la nueva propuesta.',
        adminRequired: 'Solo un administrador puede confirmar este nuevo precio.',
        correctionReasonRequired: 'Indicá el motivo de la corrección.',
        correctionFailed: 'No se pudo corregir el monto acordado.',
      },
    },
    pricingPage: {
      title: 'Precios y pagos',
      breakdown: 'Desglose del precio',
      description: 'Consultá el acuerdo económico y el historial de pagos de la estadía.',
      back: 'Volver',
      loading: 'Cargando precios y pagos...',
      loadFailed: 'No se pudieron cargar los precios y pagos de la estadía.',
      noEconomics: 'Esta estadía no tiene un acuerdo económico registrado.',
    },
    payments: {
      title: 'Pagos de la estadía',
      description: 'Historial operativo y estado económico de la estadía.',
      empty: 'No hay pagos registrados.',
      amount: 'Monto',
      amountHint: 'Ingresá el monto en pesos enteros usando solo dígitos.',
      date: 'Fecha de pago',
      note: 'Nota',
      state: 'Estado',
      active: 'Activo',
      annulled: 'Anulado',
      registeredBy: 'Registrado por',
      registeredAt: 'Registrado el',
      annulledBy: 'Anulado por',
      annulledAt: 'Anulado el',
      register: 'Registrar pago',
      edit: 'Editar',
      annul: 'Anular',
      remove: 'Eliminar permanentemente',
      save: 'Guardar',
      cancel: 'Cancelar',
      paymentDate: 'Fecha real del pago',
      reason: 'Motivo obligatorio',
      removalReason: 'Motivo de la eliminación',
      removingSubject: 'pago',
      readOnlyStay: 'Las fechas y notas de esta estadía son de solo lectura.',
      dismissError: 'Cerrar error',
      retryRemoval: 'Reintentar eliminación',
      submitting: 'Guardando...',
      dialogTitles: {
        register: 'Registrar pago',
        edit: 'Editar monto del pago',
        annul: 'Anular pago',
      },
      errors: {
        amountRequired: 'Indicá el monto recibido.',
        invalidAmount: 'Ingresá un monto entero positivo de hasta 19 dígitos.',
        amountUnchanged: 'Ingresá un monto distinto al actual.',
        dateRequired: 'Indicá la fecha real del pago.',
        reasonRequired: 'Indicá un motivo.',
        validation: 'El pago no cumple la validación del servidor.',
        overpayment: 'El pago supera el monto acordado.',
        registerOverpayment: 'El monto que ingresaste supera el saldo pendiente.',
        editOverpayment: 'Con este cambio, el total pagado superaría el precio acordado.',
        totalLimit: 'El total de pagos supera el límite admitido.',
        activeFloor: 'El cambio dejaría el acuerdo por debajo de los pagos activos.',
        permission: 'No tenés permiso para realizar esta acción.',
        missing: 'La estadía o el pago ya no existe.',
        conflict: 'Los datos cambiaron. Revisá el estado actual e intentá de nuevo.',
        generic: 'No se pudo completar la acción de pago.',
      },
    },
    filters: {
      dateFrom: 'Desde',
      dateTo: 'Hasta',
      dateMatchMode: 'Relación con el período',
      dateModes: {
        OVERLAPS: 'Coincide con el período',
        STAY_WITHIN_RANGE: 'Empieza y termina dentro del período',
        RANGE_WITHIN_STAY: 'Cubre todo el período',
      },
      invalidDateRange: 'Hasta no puede ser anterior a Desde.',
      invalidDate: 'Ingresá una fecha válida y completa.',
      dateOutOfRange: 'Ingresá una fecha entre el 1 de enero de 2000 y el 31 de diciembre de 2200.',
      dateHelp: {
        OVERLAPS: {
          both: (from, to) => `Incluye estadías presentes al menos un día entre ${from} y ${to}.`,
          sameDay: (date) => `Incluye estadías presentes el ${date}.`,
          from: (from) => `Incluye estadías que terminan el ${from} o después.`,
          to: (to) => `Incluye estadías que empiezan el ${to} o antes.`,
        },
        STAY_WITHIN_RANGE: {
          both: (from, to) =>
            `Incluye estadías que empiezan el ${from} o después y terminan el ${to} o antes.`,
          sameDay: (date) => `Incluye estadías que empiezan y terminan el ${date}.`,
          from: (from) => `Incluye estadías que empiezan el ${from} o después.`,
          to: (to) => `Incluye estadías que terminan el ${to} o antes.`,
        },
        RANGE_WITHIN_STAY: {
          both: (from, to) =>
            `Incluye estadías que empiezan el ${from} o antes y terminan el ${to} o después.`,
          sameDay: (date) => `Incluye estadías presentes el ${date}.`,
          from: (from) => `Incluye solo estadías presentes el ${from}.`,
          to: (to) => `Incluye solo estadías presentes el ${to}.`,
        },
      },
      apply: 'Filtrar',
      clear: 'Limpiar',
      searchAriaLabel: 'Filtros de búsqueda de estadías',
      cat: 'Gato',
      searchCat: 'Buscar gato',
      noCatsMatch: 'Ningún gato coincide con esta búsqueda.',
      owner: 'Dueño',
      searchOwnerOrCats: 'Buscar dueño o uno de sus gatos',
      noOwnersMatch: 'Ningún dueño coincide con esta búsqueda.',
    },
    vaccineConflict: {
      title: 'Conflictos de vacunación',
      description:
        'Las vacunas guardadas no cubren toda la estadía. Revisá cada conflicto antes de continuar.',
      vaccine: {
        rabies: 'Rabia',
        tripleFeline: 'Triple felina',
      },
      reason: {
        MISSING: 'Falta la fecha de vacunación',
        EXPIRED_BY_ARRIVAL: 'La vacuna ya estará vencida al ingreso',
        EXPIRES_DURING_STAY: 'La vacuna vence durante la estadía',
      },
      actions: {
        dismiss: 'Cerrar',
        cancel: 'Cancelar',
        continue: 'Continuar de todos modos',
      },
    },
    cancellation: {
      action: 'Cancelar estadía',
      title: 'Cancelar estadía',
      description: 'Confirmá la cancelación de esta estadía.',
      cats: 'Gatos',
      period: 'Periodo',
      consequence:
        'La estadía quedará cancelada. Esta acción es distinta de eliminarla permanentemente.',
      dismiss: 'Conservar estadía',
      confirm: 'Cancelar estadía',
      cancelling: 'Cancelando...',
      retry: 'Reintentar cancelación',
      failed: 'No se pudo cancelar la estadía. Podés volver a intentarlo.',
      contextLoadFailed:
        'No se pudieron cargar los gatos de la estadía. Intentá cancelar de nuevo.',
    },
    overview: {
      title: 'Estadías',
      description: 'Desde aquí podés administrar las estadías activas y crear nuevas.',
      create: 'Crear estadía',
      statusFiltersAriaLabel: 'Filtros de estado de estadías',
      openDetailAriaLabel: (cats, owner, start, end) =>
        `Abrir detalle de la estadía de ${cats}, de ${owner}, del ${start} al ${end}`,
      loading: 'Cargando estadías...',
      retry: 'Reintentar',
      empty: 'No hay estadías registradas.',
      emptyFiltered: 'Ninguna estadía coincide con los filtros seleccionados.',
      errorLoading: 'Error al cargar estadías',
      errorCancelling: 'Error al cancelar la estadía',
      table: {
        state: 'Estado',
        start: 'Inicio',
        end: 'Fin',
        nights: 'Noches',
        cats: 'Gatos',
        owner: 'Dueño',
        notes: 'Notas',
        actions: 'Acciones',
      },
      edit: 'Editar',
      paymentHistory: 'Ver pagos',
      cancel: 'Cancelar',
      cancelling: 'Cancelando...',
      alreadyCancelled: 'Cancelada',
      alreadyCheckedOut: 'Finalizada',
      cancelConfirmPrefix: '¿Cancelar estadía para ',
      cancelConfirmSuffix: '?',
      catSingular: 'gato',
      catPlural: 'gatos',
    },
    create: {
      title: 'Crear estadía',
      description: 'Registrar una nueva estadía.',
      cancel: 'Cancelar',
      loading: 'Cargando datos del formulario...',
      owner: 'Dueño',
      selectOwner: 'Seleccioná un dueño',
      createOwner: 'Crear dueño',
      selectOwnerForCats: 'Elegí al dueño para ver sus gatos.',
      catsForOwner: 'Gatos de',
      noCatsForOwner: 'No se encontraron gatos para este dueño.',
      createCat: 'Crear gato',
      startDateTime: 'Fecha/hora de inicio',
      endDateTime: 'Fecha/hora de fin',
      notes: 'Notas',
      submit: 'Crear estadía',
      submitting: 'Creando...',
      errors: {
        loadFormDataFailed: 'Error al cargar los datos del formulario',
        selectAtLeastOneCat: 'Seleccioná al menos un gato',
        datesRequired: 'La fecha de inicio y fin son obligatorias',
        endAfterStart: 'La fecha de fin debe ser posterior a la fecha de inicio',
        createFailed: 'Error al crear la estadía',
        bookingConflict: (catName: string) => catName + ' ya tiene una estadía en esas fechas.',
        notesTooLong: 'Las notas no pueden superar los 10.000 caracteres',
      },
    },
    edit: {
      title: 'Editar estadía',
      description: 'Actualizar fechas y notas de la estadía.',
      backToStays: 'Volver',
      loading: 'Cargando estadía...',
      owner: 'Dueño',
      cats: 'Gatos',
      startDateTime: 'Fecha/hora de inicio',
      endDateTime: 'Fecha/hora de fin',
      notes: 'Notas',
      submit: 'Guardar cambios',
      submitting: 'Guardando...',
      errors: {
        stayIdMissing: 'Falta el id de la estadía',
        closedCannotBeModified: 'Las estadías cerradas no se pueden modificar',
        loadFailed: 'Error al cargar la estadía',
        dataNotLoaded: 'Los datos de la estadía no están cargados',
        datesRequired: 'La fecha de inicio y fin son obligatorias',
        arrivalDayLocked: 'El día previsto de ingreso queda fijo cuando la estadía está en curso.',
        endBeforeActualArrival:
          'La salida prevista debe ser en el momento del ingreso real o después.',
        endAfterStart: 'La fecha de fin debe ser posterior a la fecha de inicio',
        updateFailed: 'Error al actualizar la estadía',
        notesTooLong: 'Las notas no pueden superar los 10.000 caracteres',
      },
    },
    detail: {
      title: 'Detalle de la estadía',
      close: 'Cerrar detalle de la estadía',
      edit: 'Editar',
      loading: 'Cargando detalle de la estadía...',
      loadFailed: 'No se pudo cargar la estadía.',
      operationalLoadFailed: 'No se pudieron cargar los datos para editar la estadía.',
      retry: 'Reintentar',
      cancelEdit: 'Cancelar edición',
      start: 'Inicio',
      end: 'Fin',
      nights: 'Noches',
      notes: 'Notas',
      owner: 'Dueño',
      cats: 'Gatos',
      status: 'Estado',
      pricing: 'Precios y pagos',
      movement: {
        scheduledArrival: 'Ingreso previsto',
        scheduledDeparture: 'Salida prevista',
        actualArrival: 'Ingreso real',
        actualDeparture: 'Salida real',
        arrivalDetails: 'Detalle del ingreso',
        departureDetails: 'Detalle de la salida',
        recordedBy: 'Registrado por',
        correctedBy: 'Última corrección por',
      },
    },
  },
  en: {
    emptyValue: '-',
    nights: {
      singular: 'night',
      plural: 'nights',
    },
    status: {
      reserved: 'Reserved',
      'checked-in': 'In progress',
      'checked-out': 'Completed',
      cancelled: 'Cancelled',
    },
    operationalIndicators: {
      transferAssistance: 'Transfer assistance required',
    },
    pricing: {
      title: 'Agreed pricing',
      loading: 'Loading pricing...',
      enterInputs: 'Select valid dates and cats to obtain pricing.',
      nights: 'Nights',
      retainedRate: 'Retained rate',
      accommodation: 'Accommodation',
      transfer: 'Transfer',
      transferAssistance: 'Transfer assistance',
      transferLegs: 'Transfer legs',
      transferRate: 'Retained transfer rate',
      transferUnavailable: 'No transfer rate is available; transfer contributes 0.',
      litter: {
        title: 'CatWorld litter',
        catLabel: (name) => `Litter for ${name}`,
        choices: {
          OWN: 'Supplied by the owner (0 kg/day)',
          HALF: 'CatWorld (½ kg/day)',
          ONE: 'CatWorld (1 kg/day)',
        },
        perKg: (rate) => `Litter rate of ${rate} per kg`,
        totalKg: (weight) => `${weight} kg for the stay`,
        unavailable: 'The quote is incomplete because the CatWorld litter rate is unavailable.',
        change: 'Change',
        unconfirmed: 'To confirm',
      },
      arrivalTransfer: 'Arrival transfer',
      departureTransfer: 'Departure transfer',
      transferWaived: 'No transfer charge',
      suggestion: 'Suggested price',
      agreement: 'Agreed price',
      finalPrice: 'Final price',
      correctedPrice: 'Corrected price',
      currentAgreement: 'Current agreed price',
      reason: 'Reason for the price',
      reasonDifferentPlaceholder: 'Explain the reason when not using the suggested amount',
      reasonSuggestedPlaceholder: 'Optional reason',
      unavailable: 'Unavailable',
      pricePending: 'Price to be determined',
      markPricePending: 'Mark price as pending',
      confirmPendingPrice: 'Confirm price',
      pendingPriceSubmitting: 'Confirming price…',
      pendingPriceNoLongerPending:
        'The price is already set. Return to the stay to see the update.',
      useSuggestedAmount: (amount) => `Use ${amount}`,
      useCurrentRate: 'Use current rate',
      useOriginalRate: 'Use original rate',
      returnWithoutRate: 'Return without rate',
      useCurrentTransferRate: 'Use current transfer rate',
      useCapturedTransferRate: 'Use retained transfer rate',
      confirm: 'Confirm pricing',
      confirmAfterReason: 'Add a reason to confirm',
      confirmed: 'Pricing confirmed',
      stale: 'The pricing basis changed. Review the fresh preview and confirm it again.',
      staleUpdate: 'The pricing basis changed. Review the updated preview before saving.',
      noReconfirmation: 'This change does not require pricing reconfirmation.',
      adminRequired: 'Only an administrator can complete a pricing-affecting change.',
      economics: 'Economics',
      noPaymentInformation: 'No payment information available',
      totalPaid: 'Total paid',
      remaining: 'Remaining',
      correctAgreement: 'Correct agreed price',
      correctionTitle: 'Correct agreed price',
      correctionReason: 'Correction reason',
      correctionSubmitting: 'Saving correction...',
      correct: 'Save correction',
      cancelCorrection: 'Cancel',
      errors: {
        invalidAmount: 'Enter a non-negative whole amount with at most 19 digits.',
        reasonRequired: 'Provide a reason when the agreement differs from the suggestion.',
        confirmationRequired: 'Review and confirm the current pricing before continuing.',
        previewRequired: 'A current pricing preview is required.',
        previewFailed: 'Pricing preview could not be loaded.',
        stale: 'The pricing confirmation is stale. Confirm the fresh preview.',
        adminRequired: 'Only an administrator can confirm this new pricing.',
        correctionReasonRequired: 'Provide a reason for the correction.',
        correctionFailed: 'The agreed amount could not be corrected.',
      },
    },
    pricingPage: {
      title: 'Pricing & Payments',
      breakdown: 'Price breakdown',
      description: "Review the stay's economic agreement and payment history.",
      back: 'Back',
      loading: 'Loading pricing and payments...',
      loadFailed: "The stay's pricing and payments could not be loaded.",
      noEconomics: 'This stay has no recorded economic agreement.',
    },
    payments: {
      title: 'Stay payments',
      description: 'Operational history and current stay finances.',
      empty: 'No payments registered.',
      amount: 'Amount',
      amountHint: 'Enter a whole amount in pesos using digits only.',
      date: 'Payment date',
      note: 'Note',
      state: 'State',
      active: 'Active',
      annulled: 'Voided',
      registeredBy: 'Registered by',
      registeredAt: 'Registered at',
      annulledBy: 'Voided by',
      annulledAt: 'Voided at',
      register: 'Register payment',
      edit: 'Edit',
      annul: 'Void',
      remove: 'Delete permanently',
      save: 'Save',
      cancel: 'Cancel',
      paymentDate: 'Actual payment date',
      reason: 'Required reason',
      removalReason: 'Removal reason',
      removingSubject: 'payment',
      readOnlyStay: "This stay's dates and notes are read-only.",
      dismissError: 'Dismiss error',
      retryRemoval: 'Retry removal',
      submitting: 'Saving...',
      dialogTitles: {
        register: 'Register payment',
        edit: 'Edit payment amount',
        annul: 'Void payment',
      },
      errors: {
        amountRequired: 'Enter the amount received.',
        invalidAmount: 'Enter a positive whole amount with at most 19 digits.',
        amountUnchanged: 'Enter an amount different from the current amount.',
        dateRequired: 'Enter the actual payment date.',
        reasonRequired: 'Provide a reason.',
        validation: 'The payment did not pass server validation.',
        overpayment: 'The payment exceeds the agreed amount.',
        registerOverpayment: 'The amount you entered exceeds the outstanding balance.',
        editOverpayment: 'This change would make the total paid exceed the agreed price.',
        totalLimit: 'The payment total exceeds the supported limit.',
        activeFloor: 'The change would put the agreement below active payments.',
        permission: 'You do not have permission to perform this action.',
        missing: 'The stay or payment no longer exists.',
        conflict: 'The data changed. Review the current state and try again.',
        generic: 'The payment action could not be completed.',
      },
    },
    filters: {
      dateFrom: 'From',
      dateTo: 'To',
      dateMatchMode: 'Date relationship',
      dateModes: {
        OVERLAPS: 'Overlaps the period',
        STAY_WITHIN_RANGE: 'Starts and ends within the period',
        RANGE_WITHIN_STAY: 'Covers the entire period',
      },
      invalidDateRange: 'To must not be earlier than From.',
      invalidDate: 'Enter a complete, valid date.',
      dateOutOfRange: 'Enter a date between 1 January 2000 and 31 December 2200.',
      dateHelp: {
        OVERLAPS: {
          both: (from, to) =>
            `Includes stays present for at least one day between ${from} and ${to}.`,
          sameDay: (date) => `Includes stays present on ${date}.`,
          from: (from) => `Includes stays that end on ${from} or later.`,
          to: (to) => `Includes stays that start on ${to} or earlier.`,
        },
        STAY_WITHIN_RANGE: {
          both: (from, to) =>
            `Includes stays that start on ${from} or later and end on ${to} or earlier.`,
          sameDay: (date) => `Includes stays that start and end on ${date}.`,
          from: (from) => `Includes stays that start on ${from} or later.`,
          to: (to) => `Includes stays that end on ${to} or earlier.`,
        },
        RANGE_WITHIN_STAY: {
          both: (from, to) =>
            `Includes stays that start on ${from} or earlier and end on ${to} or later.`,
          sameDay: (date) => `Includes stays present on ${date}.`,
          from: (from) => `Includes only stays that are present on ${from}.`,
          to: (to) => `Includes only stays that are present on ${to}.`,
        },
      },
      apply: 'Filter',
      clear: 'Clear',
      searchAriaLabel: 'Stay search filters',
      cat: 'Cat',
      searchCat: 'Search cat',
      noCatsMatch: 'No cats match this search.',
      owner: 'Owner',
      searchOwnerOrCats: 'Search owner or one of their cats',
      noOwnersMatch: 'No owners match this search.',
    },
    vaccineConflict: {
      title: 'Vaccine conflicts',
      description:
        'The stored vaccinations do not cover the complete stay. Review every conflict before continuing.',
      vaccine: {
        rabies: 'Rabies',
        tripleFeline: 'Triple feline',
      },
      reason: {
        MISSING: 'Vaccination date is missing',
        EXPIRED_BY_ARRIVAL: 'Vaccination will have expired by arrival',
        EXPIRES_DURING_STAY: 'Vaccination expires during the stay',
      },
      actions: {
        dismiss: 'Dismiss',
        cancel: 'Cancel',
        continue: 'Continue anyway',
      },
    },
    cancellation: {
      action: 'Cancel stay',
      title: 'Cancel stay',
      description: 'Confirm cancellation of this stay.',
      cats: 'Cats',
      period: 'Period',
      consequence:
        'The stay will be marked as cancelled. This is distinct from permanent deletion.',
      dismiss: 'Keep stay',
      confirm: 'Cancel stay',
      cancelling: 'Cancelling...',
      retry: 'Retry cancellation',
      failed: 'The stay could not be cancelled. You can try again.',
      contextLoadFailed: "The stay's cats could not be loaded. Try cancelling again.",
    },
    overview: {
      title: 'Stays',
      description: 'Here you can manage active stays and create new ones.',
      create: 'Create stay',
      statusFiltersAriaLabel: 'Stay status filters',
      openDetailAriaLabel: (cats, owner, start, end) =>
        `Open stay details for ${cats}, owned by ${owner}, from ${start} to ${end}`,
      loading: 'Loading stays...',
      retry: 'Retry',
      empty: 'No stays registered.',
      emptyFiltered: 'No stays match the selected filters.',
      errorLoading: 'Error loading stays',
      errorCancelling: 'Error cancelling stay',
      table: {
        state: 'State',
        start: 'Start',
        end: 'End',
        nights: 'Nights',
        cats: 'Cats',
        owner: 'Owner',
        notes: 'Notes',
        actions: 'Actions',
      },
      edit: 'Edit',
      paymentHistory: 'View payments',
      cancel: 'Cancel',
      cancelling: 'Cancelling...',
      alreadyCancelled: 'Already cancelled',
      alreadyCheckedOut: 'Already checked-out',
      cancelConfirmPrefix: 'Cancel stay for ',
      cancelConfirmSuffix: '?',
      catSingular: 'cat',
      catPlural: 'cats',
    },
    create: {
      title: 'Create stay',
      description: 'Register a new stay.',
      cancel: 'Cancel',
      loading: 'Loading form data...',
      owner: 'Owner',
      selectOwner: 'Select an owner',
      createOwner: 'Create owner',
      selectOwnerForCats: 'Choose the owner to see their cats.',
      catsForOwner: 'Cats of',
      noCatsForOwner: 'No cats found for this owner.',
      createCat: 'Create cat',
      startDateTime: 'Start date/time',
      endDateTime: 'End date/time',
      notes: 'Notes',
      submit: 'Create stay',
      submitting: 'Creating...',
      errors: {
        loadFormDataFailed: 'Error loading form data',
        selectAtLeastOneCat: 'Select at least one cat',
        datesRequired: 'Start and end date are required',
        endAfterStart: 'End date must be after start date',
        createFailed: 'Error creating stay',
        bookingConflict: (catName: string) => catName + ' already has a stay on those dates.',
        notesTooLong: 'Notes must not exceed 10,000 characters',
      },
    },
    edit: {
      title: 'Edit stay',
      description: 'Update stay dates and notes.',
      backToStays: 'Back to stays',
      loading: 'Loading stay...',
      owner: 'Owner',
      cats: 'Cats',
      startDateTime: 'Start date/time',
      endDateTime: 'End date/time',
      notes: 'Notes',
      submit: 'Save changes',
      submitting: 'Saving...',
      errors: {
        stayIdMissing: 'Stay id is missing',
        closedCannotBeModified: 'Closed stays cannot be modified',
        loadFailed: 'Error loading stay',
        dataNotLoaded: 'Stay data is not loaded',
        datesRequired: 'Start and end date are required',
        arrivalDayLocked: 'The scheduled arrival day is fixed while the stay is in progress.',
        endBeforeActualArrival: 'The scheduled departure must be at or after the actual arrival.',
        endAfterStart: 'End date must be after start date',
        updateFailed: 'Error updating stay',
        notesTooLong: 'Notes must not exceed 10,000 characters',
      },
    },
    detail: {
      title: 'Stay details',
      close: 'Close stay details',
      edit: 'Edit',
      loading: 'Loading stay details...',
      loadFailed: 'Stay details could not be loaded.',
      operationalLoadFailed: 'The stay could not be loaded for editing.',
      retry: 'Retry',
      cancelEdit: 'Cancel editing',
      start: 'Start',
      end: 'End',
      nights: 'Nights',
      notes: 'Notes',
      owner: 'Owner',
      cats: 'Cats',
      status: 'Status',
      pricing: 'Pricing & Payments',
      movement: {
        scheduledArrival: 'Scheduled arrival',
        scheduledDeparture: 'Scheduled departure',
        actualArrival: 'Actual arrival',
        actualDeparture: 'Actual departure',
        arrivalDetails: 'Arrival details',
        departureDetails: 'Departure details',
        recordedBy: 'Recorded by',
        correctedBy: 'Last corrected by',
      },
    },
  },
} satisfies Record<AppLanguage, StaysTranslations>;
