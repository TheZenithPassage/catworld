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
    selectTransferLeg: string;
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
    originalBreakdown: string;
    scheduledTransfer: string;
    back: string;
    loading: string;
    loadFailed: string;
    refreshing: string;
    refreshFailed: string;
    amountsChanged: string;
    reviewAmounts: string;
    agreementContextChanged: string;
    noEconomics: string;
  };
  payments: {
    title: string;
    annulConsequence: string;
    empty: string;
    amount: string;
    currentAmount: string;
    newAmount: string;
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
    targetChanged: string;
    dismissError: string;
    registrationSaved: (balance: string) => string;
    registrationSavedWithoutBalance: string;
    registrationOutcomeUnknown: string;
    verifyRegistration: string;
    findUnconfirmedRegistration: (amount: string, date: string, note: string | null) => string;
    leaveUnconfirmedRegistration: string;
    leaveWithoutChecking: string;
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
    appliedSearch: string;
    noAppliedSearch: string;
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
    cats: string;
    period: string;
    consequence: string;
    dismiss: string;
    confirm: string;
    cancelling: string;
    retry: string;
    failed: string;
    noLongerReserved: string;
    reviewStatus: string;
    contextLoadFailed: string;
  };
  overview: {
    title: string;
    create: string;
    statusFiltersAriaLabel: string;
    openDetailAriaLabel: string;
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
      depositOutcomeUnknown: string;
      stayOutcomeUnknown: string;
      findUnconfirmedStay: string;
      bookingConflict: (catName: string) => string;
      notesTooLong: string;
    };
  };
  edit: {
    title: string;
    backToStays: string;
    loading: string;
    owner: string;
    cats: string;
    startDateTime: string;
    endDateTime: string;
    notes: string;
    noTransfer: string;
    transferNotWaived: string;
    closedReview: string;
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
    balance: string;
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
      transferAssistance: 'Con traslado',
    },
    pricing: {
      title: 'Precio acordado',
      loading: 'Calculando el precio sugerido…',
      enterInputs: 'Elegí los gatos y completá las fechas para calcular el precio sugerido.',
      nights: 'Noches',
      retainedRate: 'Tarifa aplicada',
      accommodation: 'Alojamiento',
      transfer: 'Traslado',
      transferAssistance: 'Traslados',
      transferLegs: 'Trayectos',
      selectTransferLeg: 'Marcá al menos un trayecto o desactivá Traslados.',
      transferRate: 'Tarifa de traslado aplicada',
      transferUnavailable:
        'No hay tarifa de traslado configurada. El precio sugerido no lo incluye.',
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
        unavailable: 'Falta la tarifa de piedritas de CatWorld para completar la cotización.',
        change: 'Cambiar',
        unconfirmed: 'Por confirmar',
      },
      arrivalTransfer: 'Traslado de llegada',
      departureTransfer: 'Traslado de salida',
      transferWaived: 'Traslados sin cargo',
      suggestion: 'Precio sugerido',
      agreement: 'Precio acordado',
      finalPrice: 'Precio final',
      correctedPrice: 'Precio corregido',
      currentAgreement: 'Precio acordado actual',
      reason: 'Motivo del precio',
      reasonDifferentPlaceholder: '¿Por qué elegiste otro precio?',
      reasonSuggestedPlaceholder: 'Motivo opcional',
      unavailable: 'No disponible',
      pricePending: 'Precio por definir',
      markPricePending: 'Dejar el precio por definir',
      confirmPendingPrice: 'Confirmar precio',
      pendingPriceSubmitting: 'Confirmando precio…',
      pendingPriceNoLongerPending:
        'El precio ya no está pendiente. Volvé al detalle para actualizarlo.',
      useSuggestedAmount: (amount) => `Usar ${amount}`,
      useCurrentRate: 'Usar tarifa actual',
      useOriginalRate: 'Usar tarifa inicial',
      returnWithoutRate: 'Volver sin tarifa',
      useCurrentTransferRate: 'Usar tarifa de traslado actual',
      useCapturedTransferRate: 'Usar tarifa de traslado aplicada',
      confirm: 'Confirmar precio',
      confirmAfterReason: 'Agregá un motivo para confirmar',
      confirmed: 'Precio confirmado',
      stale: 'Cambió el cálculo del precio sugerido. Revisalo y confirmá el precio de nuevo.',
      staleUpdate: 'Cambió el cálculo del precio sugerido. Revisalo antes de guardar.',
      noReconfirmation: 'Se conserva el precio acordado.',
      adminRequired:
        'Pedile a una persona administradora que guarde este cambio porque modifica el precio.',
      economics: 'Precio y saldo',
      noPaymentInformation: 'Todavía no hay datos de pago',
      totalPaid: 'Total pagado',
      remaining: 'Pendiente',
      correctAgreement: 'Corregir precio acordado',
      correctionTitle: 'Corregir precio acordado',
      correctionReason: 'Motivo de la corrección',
      correctionSubmitting: 'Guardando corrección...',
      correct: 'Guardar corrección',
      cancelCorrection: 'Cancelar',
      errors: {
        invalidAmount: 'Ingresá un monto en pesos enteros, desde $0 y con hasta 19 dígitos.',
        reasonRequired: 'Indicá por qué elegiste un precio distinto al sugerido.',
        previewRequired: 'Esperá a que se calcule el precio sugerido antes de confirmar.',
        previewFailed: 'No pudimos calcular el precio sugerido.',
        stale:
          'El cálculo cambió después de la confirmación. Revisá y confirmá el precio de nuevo.',
        adminRequired: 'Pedile a una persona administradora que confirme este precio.',
        correctionReasonRequired: 'Indicá el motivo de la corrección.',
        correctionFailed: 'No pudimos guardar la corrección del precio. Volvé a intentarlo.',
      },
    },
    pricingPage: {
      title: 'Precio y pagos de la estadía',
      breakdown: 'Desglose del precio',
      originalBreakdown: 'Desglose del acuerdo original',
      scheduledTransfer: 'Traslado programado',
      back: 'Volver',
      loading: 'Cargando el precio y los pagos...',
      loadFailed: 'No se pudieron cargar el precio y los pagos de la estadía.',
      refreshing:
        'Actualizando el precio y los pagos. Seguís viendo los datos de la última consulta.',
      refreshFailed:
        'No pudimos actualizar el precio y los pagos. Los importes y el estado son de la última consulta. Reintentá para recuperar las acciones disponibles.',
      amountsChanged: 'Los importes cambiaron. Revisá los valores actualizados antes de guardar.',
      reviewAmounts: 'Revisé los importes',
      agreementContextChanged:
        'La estadía o su precio cambió. Cerrá este formulario y abrí la acción que corresponda.',
      noEconomics: 'No hay un precio acordado registrado para esta estadía.',
    },
    payments: {
      title: 'Pagos de la estadía',
      annulConsequence:
        'El pago seguirá en el historial como anulado y dejará de descontarse del saldo.',
      empty: 'No hay pagos registrados.',
      amount: 'Monto',
      currentAmount: 'Monto registrado',
      newAmount: 'Nuevo monto',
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
      paymentDate: 'Fecha de cobro',
      reason: 'Motivo',
      removalReason: 'Motivo de la eliminación',
      removingSubject: 'pago',
      readOnlyStay: 'Las fechas y notas de esta estadía son de solo lectura.',
      targetChanged: 'Este pago cambió o ya no está disponible. Revisá el historial.',
      dismissError: 'Cerrar error',
      registrationSaved: (balance) => `Pago registrado. Saldo pendiente al registrar: ${balance}.`,
      registrationSavedWithoutBalance: 'Pago registrado. El saldo todavía no está disponible.',
      registrationOutcomeUnknown:
        'No pudimos confirmar si el pago quedó registrado. Revisá el historial antes de volver a registrarlo.',
      verifyRegistration: 'Ver pagos registrados',
      findUnconfirmedRegistration: (amount, date, note) =>
        `Buscá el pago de ${amount} del ${date}${note ? ` con la nota «${note}»` : ''} en el historial actualizado antes de volver a registrarlo.`,
      leaveUnconfirmedRegistration: '¿Salir sin comprobar el pago?',
      leaveWithoutChecking: 'Salir sin comprobar',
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
        dateRequired: 'Indicá cuándo recibiste el pago.',
        reasonRequired: 'Indicá un motivo.',
        validation: 'Revisá los datos del pago y volvé a intentar.',
        overpayment: 'El pago supera el monto acordado.',
        registerOverpayment: 'El monto que ingresaste supera el saldo pendiente.',
        editOverpayment: 'Con este cambio, el total pagado superaría el precio acordado.',
        totalLimit: 'El total de pagos supera el límite admitido.',
        activeFloor: 'El precio acordado quedaría por debajo del total pagado.',
        permission: 'No tenés permiso para realizar esta acción.',
        missing: 'La estadía o el pago ya no existe.',
        conflict:
          'Los datos del pago cambiaron. Volvé a abrir el pago para ver los valores actuales.',
        generic: 'No pudimos guardar el cambio en el pago. Volvé a intentarlo.',
      },
    },
    filters: {
      dateFrom: 'Desde',
      dateTo: 'Hasta',
      dateMatchMode: 'Incluir estadías',
      dateModes: {
        OVERLAPS: 'Al menos un día del período',
        STAY_WITHIN_RANGE: 'Empieza y termina dentro del período',
        RANGE_WITHIN_STAY: 'Cubre todo el período',
      },
      invalidDateRange: 'La fecha «Hasta» tiene que ser igual o posterior a «Desde».',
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
      apply: 'Aplicar filtros',
      clear: 'Limpiar filtros',
      searchAriaLabel: 'Filtros de búsqueda de estadías',
      appliedSearch: 'Búsqueda aplicada',
      noAppliedSearch: 'Sin filtro por gato, dueño ni fecha',
      cat: 'Gato',
      searchCat: 'Buscar gato',
      noCatsMatch: 'Ningún gato coincide con esta búsqueda.',
      owner: 'Dueño',
      searchOwnerOrCats: 'Buscar dueño o uno de sus gatos',
      noOwnersMatch: 'Ningún dueño coincide con esta búsqueda.',
    },
    vaccineConflict: {
      title: 'Vacunas para revisar',
      description:
        'Las vacunas registradas no cubren toda la estadía. Revisá qué falta o vence antes de continuar.',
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
      cats: 'Gatos',
      period: 'Periodo',
      consequence: 'La estadía quedará cancelada y vas a poder consultarla en el historial.',
      dismiss: 'Conservar estadía',
      confirm: 'Cancelar estadía',
      cancelling: 'Cancelando...',
      retry: 'Reintentar cancelación',
      failed: 'No pudimos cancelar la estadía. Volvé a intentarlo.',
      noLongerReserved: 'La estadía ya no se puede cancelar desde acá. Revisá su estado actual.',
      reviewStatus: 'Revisar estado',
      contextLoadFailed:
        'No se pudieron cargar los gatos de la estadía. Intentá cancelar de nuevo.',
    },
    overview: {
      title: 'Estadías',
      create: 'Crear estadía',
      statusFiltersAriaLabel: 'Filtros de estado de estadías',
      openDetailAriaLabel: 'Abrir detalle de la estadía',
      loading: 'Cargando estadías...',
      retry: 'Reintentar',
      empty: 'Todavía no hay estadías registradas.',
      emptyFiltered: 'No hay estadías con estos filtros. Probá cambiarlos o limpiarlos.',
      errorLoading: 'No pudimos cargar las estadías.',
      errorCancelling: 'No pudimos cancelar la estadía.',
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
      cancel: 'Cancelar',
      loading: 'Cargando datos del formulario...',
      owner: 'Dueño',
      selectOwner: 'Seleccioná un dueño',
      createOwner: 'Crear dueño',
      selectOwnerForCats: 'Buscá al dueño por nombre y elegilo de la lista para ver sus gatos.',
      catsForOwner: 'Gatos de',
      noCatsForOwner:
        'No hay gatos disponibles para este dueño. Usá «Crear gato» para agregar uno.',
      createCat: 'Crear gato',
      startDateTime: 'Fecha y hora de ingreso',
      endDateTime: 'Fecha y hora de salida',
      notes: 'Notas',
      submit: 'Crear estadía',
      submitting: 'Creando...',
      errors: {
        loadFormDataFailed: 'No pudimos cargar los datos para crear la estadía.',
        selectAtLeastOneCat: 'Elegí al menos un gato.',
        datesRequired: 'Completá la fecha y hora de ingreso y salida.',
        endAfterStart: 'La salida tiene que ser posterior al ingreso.',
        createFailed: 'No pudimos crear la estadía. Volvé a intentarlo.',
        depositOutcomeUnknown:
          'No pudimos confirmar si se guardaron la estadía y la seña. Buscá la estadía en todos los estados y revisá sus pagos antes de volver a crearla.',
        stayOutcomeUnknown:
          'No pudimos confirmar si se guardó la estadía. Buscala en todos los estados antes de volver a crearla.',
        findUnconfirmedStay: 'Buscar estadía (otra pestaña)',
        bookingConflict: (catName: string) => catName + ' ya tiene una estadía en esas fechas.',
        notesTooLong: 'Las notas no pueden superar los 10.000 caracteres',
      },
    },
    edit: {
      title: 'Editar estadía',
      backToStays: 'Volver',
      loading: 'Cargando estadía...',
      owner: 'Dueño',
      cats: 'Gatos',
      startDateTime: 'Fecha y hora de ingreso',
      endDateTime: 'Fecha y hora de salida',
      notes: 'Notas',
      submit: 'Guardar cambios',
      noTransfer: 'Sin traslado',
      transferNotWaived: 'Sin exención',
      closedReview: 'La estadía cerró. Podés consultar tu borrador antes de salir de la edición.',
      submitting: 'Guardando...',
      errors: {
        stayIdMissing: 'No encontramos la estadía que querés editar.',
        closedCannotBeModified: 'Las estadías cerradas no se pueden modificar',
        loadFailed: 'No pudimos cargar la estadía.',
        dataNotLoaded: 'Volvé a abrir la estadía antes de editarla.',
        datesRequired: 'Completá la fecha y hora de ingreso y salida.',
        arrivalDayLocked: 'El día previsto de ingreso queda fijo cuando la estadía está en curso.',
        endBeforeActualArrival:
          'La salida prevista debe ser en el momento del ingreso real o después.',
        endAfterStart: 'La salida tiene que ser posterior al ingreso.',
        updateFailed: 'No pudimos guardar los cambios. Volvé a intentarlo.',
        notesTooLong: 'Las notas no pueden superar los 10.000 caracteres',
      },
    },
    detail: {
      title: 'Detalle de la estadía',
      balance: 'Saldo pendiente',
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
      pricing: 'Precio y pagos',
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
      transferAssistance: 'Transfer requested',
    },
    pricing: {
      title: 'Agreed pricing',
      loading: 'Calculating the suggested price…',
      enterInputs: 'Choose the cats and enter the stay dates to calculate a suggested price.',
      nights: 'Nights',
      retainedRate: 'Retained rate',
      accommodation: 'Accommodation',
      transfer: 'Transfer',
      transferAssistance: 'Transfers',
      transferLegs: 'Transfer trips',
      selectTransferLeg: 'Select at least one trip or turn off Transfers.',
      transferRate: 'Applied transfer rate',
      transferUnavailable: 'No transfer rate is set. The suggested price excludes transfers.',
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
        unavailable: 'Set the CatWorld litter rate to complete the quote.',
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
      reasonDifferentPlaceholder: 'Why did you choose a different price?',
      reasonSuggestedPlaceholder: 'Optional reason',
      unavailable: 'Unavailable',
      pricePending: 'Price to be determined',
      markPricePending: 'Leave price pending',
      confirmPendingPrice: 'Confirm price',
      pendingPriceSubmitting: 'Confirming price…',
      pendingPriceNoLongerPending:
        'The price is already set. Return to the stay to see the update.',
      useSuggestedAmount: (amount) => `Use ${amount}`,
      useCurrentRate: 'Use current rate',
      useOriginalRate: 'Use initial rate',
      returnWithoutRate: 'Return without rate',
      useCurrentTransferRate: 'Use current transfer rate',
      useCapturedTransferRate: 'Use the previously applied transfer rate',
      confirm: 'Confirm price',
      confirmAfterReason: 'Add a reason to confirm',
      confirmed: 'Price confirmed',
      stale: 'The suggested price was recalculated. Review it and confirm the price again.',
      staleUpdate: 'The suggested price was recalculated. Review it before saving.',
      noReconfirmation: 'The agreed price stays the same.',
      adminRequired: 'Ask an administrator to save this change because it affects the price.',
      economics: 'Price and balance',
      noPaymentInformation: 'No payment information yet',
      totalPaid: 'Total paid',
      remaining: 'Remaining',
      correctAgreement: 'Correct agreed price',
      correctionTitle: 'Correct agreed price',
      correctionReason: 'Correction reason',
      correctionSubmitting: 'Saving correction...',
      correct: 'Save correction',
      cancelCorrection: 'Cancel',
      errors: {
        invalidAmount: 'Enter a whole peso amount of zero or more, up to 19 digits.',
        reasonRequired: 'Enter a reason for using a different price.',
        previewRequired: 'Wait for the suggested price to be calculated before confirming.',
        previewFailed: 'We couldn’t calculate the suggested price.',
        stale:
          'The calculation changed after you confirmed. Review the price and confirm it again.',
        adminRequired: 'Ask an administrator to confirm this price.',
        correctionReasonRequired: 'Provide a reason for the correction.',
        correctionFailed: 'We couldn’t save the price correction. Try again.',
      },
    },
    pricingPage: {
      title: 'Stay price and payments',
      breakdown: 'Price breakdown',
      originalBreakdown: 'Original agreement breakdown',
      scheduledTransfer: 'Scheduled transfer',
      back: 'Back',
      loading: 'Loading pricing and payments...',
      loadFailed: "The stay's pricing and payments could not be loaded.",
      refreshing: 'Updating the price and payments. The last available details are still shown.',
      refreshFailed:
        'We couldn’t update the price and payments. The amounts and status are from the last successful check. Try again to see which actions are available.',
      amountsChanged: 'The amounts have changed. Review the updated figures before saving.',
      reviewAmounts: 'I reviewed the amounts',
      agreementContextChanged:
        'The stay or its price has changed. Close this form and open the action that now applies.',
      noEconomics: 'This stay has no recorded agreed price.',
    },
    payments: {
      title: 'Stay payments',
      annulConsequence:
        'The payment will stay in the history as voided and no longer reduce the balance.',
      empty: 'No payments have been recorded yet.',
      amount: 'Amount',
      currentAmount: 'Recorded amount',
      newAmount: 'New amount',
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
      paymentDate: 'Date received',
      reason: 'Reason',
      removalReason: 'Removal reason',
      removingSubject: 'payment',
      readOnlyStay: "This stay's dates and notes are read-only.",
      targetChanged: 'This payment has changed or is no longer available. Review the history.',
      dismissError: 'Dismiss error',
      registrationSaved: (balance) =>
        `Payment recorded. Balance remaining when recorded: ${balance}.`,
      registrationSavedWithoutBalance: 'Payment recorded. The balance is not yet available.',
      registrationOutcomeUnknown:
        'We couldn’t confirm whether the payment was recorded. Review the payment history before recording it again.',
      verifyRegistration: 'View recorded payments',
      findUnconfirmedRegistration: (amount, date, note) =>
        `Check the updated history for the ${amount} payment dated ${date}${note ? ` with the note “${note}”` : ''} before recording it again.`,
      leaveUnconfirmedRegistration: 'Leave without checking the payment?',
      leaveWithoutChecking: 'Leave without checking',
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
        dateRequired: 'Enter the date you received the payment.',
        reasonRequired: 'Provide a reason.',
        validation: 'Check the payment details and try again.',
        overpayment: 'The payment exceeds the agreed amount.',
        registerOverpayment: 'The amount you entered exceeds the outstanding balance.',
        editOverpayment: 'This change would make the total paid exceed the agreed price.',
        totalLimit: 'The payment total exceeds the supported limit.',
        activeFloor: 'The agreed price would be lower than the amount already paid.',
        permission: 'You do not have permission to perform this action.',
        missing: 'The stay or payment no longer exists.',
        conflict: 'The payment details changed. Reopen the payment to see the current values.',
        generic: 'We couldn’t save the change to the payment. Try again.',
      },
    },
    filters: {
      dateFrom: 'From',
      dateTo: 'To',
      dateMatchMode: 'Include stays',
      dateModes: {
        OVERLAPS: 'At least one day in the period',
        STAY_WITHIN_RANGE: 'Starts and ends within the period',
        RANGE_WITHIN_STAY: 'Covers the entire period',
      },
      invalidDateRange: 'The “To” date must be on or after “From.”',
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
      apply: 'Apply filters',
      clear: 'Clear filters',
      searchAriaLabel: 'Stay search filters',
      appliedSearch: 'Applied search',
      noAppliedSearch: 'No cat, owner, or date filter',
      cat: 'Cat',
      searchCat: 'Search cat',
      noCatsMatch: 'No cats match this search.',
      owner: 'Owner',
      searchOwnerOrCats: 'Search owner or one of their cats',
      noOwnersMatch: 'No owners match this search.',
    },
    vaccineConflict: {
      title: 'Vaccinations to check',
      description:
        'The vaccinations on record don’t cover the whole stay. Check what’s missing or will expire before continuing.',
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
      cats: 'Cats',
      period: 'Period',
      consequence: 'The stay will be marked as cancelled and will remain in the history.',
      dismiss: 'Keep stay',
      confirm: 'Cancel stay',
      cancelling: 'Cancelling...',
      retry: 'Retry cancellation',
      failed: 'We couldn’t cancel the stay. Try again.',
      noLongerReserved: 'This stay can no longer be cancelled here. Check its current status.',
      reviewStatus: 'Check status',
      contextLoadFailed: "The stay's cats could not be loaded. Try cancelling again.",
    },
    overview: {
      title: 'Stays',
      create: 'Create stay',
      statusFiltersAriaLabel: 'Stay status filters',
      openDetailAriaLabel: 'Open stay details',
      loading: 'Loading stays...',
      retry: 'Retry',
      empty: 'No stays have been recorded yet.',
      emptyFiltered: 'No stays match these filters. Try changing or clearing them.',
      errorLoading: 'We couldn’t load the stays.',
      errorCancelling: 'We couldn’t cancel the stay.',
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
      cancel: 'Cancel',
      loading: 'Loading form data...',
      owner: 'Owner',
      selectOwner: 'Select an owner',
      createOwner: 'Create owner',
      selectOwnerForCats: 'Search by name, then select the owner from the list to see their cats.',
      catsForOwner: 'Cats of',
      noCatsForOwner: 'No cats are available for this owner. Select “Create cat” to add one.',
      createCat: 'Create cat',
      startDateTime: 'Arrival date and time',
      endDateTime: 'Departure date and time',
      notes: 'Notes',
      submit: 'Create stay',
      submitting: 'Creating...',
      errors: {
        loadFormDataFailed: 'We couldn’t load the information for the new stay.',
        selectAtLeastOneCat: 'Choose at least one cat.',
        datesRequired: 'Enter the arrival and departure dates and times.',
        endAfterStart: 'Departure must be after arrival.',
        createFailed: 'We couldn’t create the stay. Try again.',
        depositOutcomeUnknown:
          'We couldn’t confirm whether the stay and deposit were saved. Look for the stay across all statuses and check its payments before creating it again.',
        stayOutcomeUnknown:
          'We couldn’t confirm whether the stay was saved. Look for it across all statuses before creating it again.',
        findUnconfirmedStay: 'Find the stay (new tab)',
        bookingConflict: (catName: string) => catName + ' already has a stay on those dates.',
        notesTooLong: 'Notes must not exceed 10,000 characters',
      },
    },
    edit: {
      title: 'Edit stay',
      backToStays: 'Back to stays',
      loading: 'Loading stay...',
      owner: 'Owner',
      cats: 'Cats',
      startDateTime: 'Arrival date and time',
      endDateTime: 'Departure date and time',
      notes: 'Notes',
      submit: 'Save changes',
      noTransfer: 'No transfer',
      transferNotWaived: 'No waiver',
      closedReview: 'This stay has closed. You can review your draft before leaving the editor.',
      submitting: 'Saving...',
      errors: {
        stayIdMissing: 'We couldn’t find the stay you want to edit.',
        closedCannotBeModified: 'Closed stays cannot be modified',
        loadFailed: 'We couldn’t load the stay.',
        dataNotLoaded: 'Reopen the stay before editing.',
        datesRequired: 'Enter the arrival and departure dates and times.',
        arrivalDayLocked: 'The scheduled arrival day is fixed while the stay is in progress.',
        endBeforeActualArrival: 'The scheduled departure must be at or after the actual arrival.',
        endAfterStart: 'Departure must be after arrival.',
        updateFailed: 'We couldn’t save your changes. Try again.',
        notesTooLong: 'Notes must not exceed 10,000 characters',
      },
    },
    detail: {
      title: 'Stay details',
      balance: 'Outstanding balance',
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
      pricing: 'Price and payments',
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
