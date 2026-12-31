import { AppLanguage } from '../app-language';

export interface OwnersTranslations {
  emptyValue: string;
  detail: {
    title: string;
    loading: string;
    loadFailed: string;
    retry: string;
    edit: string;
    cancel: string;
    close: string;
    openDetails: string;
    unsupportedStay: string;
    requestIntake: string;
    intakeLoadFailed: string;
  };
  form: {
    fullName: string;
    primaryPhone: string;
    address: string;
    secondaryPhone: string;
    secondaryPhoneName: string;
    instagram: string;
    facebook: string;
    notes: string;
  };
  create: {
    title: string;
    cancel: string;
    submit: string;
    submitting: string;
    errors: {
      fullNameRequired: string;
      primaryPhoneRequired: string;
      createFailed: string;
      createUnconfirmed: string;
      checkList: string;
      notesTooLong: string;
    };
  };
  edit: {
    title: string;
    backToOwners: string;
    loading: string;
    submit: string;
    submitting: string;
    errors: {
      ownerIdMissing: string;
      loadFailed: string;
      fullNameRequired: string;
      primaryPhoneRequired: string;
      updateFailed: string;
      notesTooLong: string;
    };
  };
  overview: {
    title: string;
    create: string;
    loading: string;
    retry: string;
    empty: string;
    searchLabel: string;
    searchPlaceholder: string;
    clearSearch: string;
    emptyFiltered: string;
    errorLoading: string;
    table: {
      name: string;
      primaryPhone: string;
      secondaryPhone: string;
      address: string;
      social: string;
      actions: string;
    };
    social: {
      instagram: string;
      facebook: string;
    };
    edit: string;
  };
}

export const OWNERS_TRANSLATIONS = {
  es: {
    emptyValue: '-',
    detail: {
      title: 'Detalles del dueño',
      loading: 'Cargando dueño...',
      loadFailed: 'No pudimos cargar los datos del dueño.',
      retry: 'Reintentar',
      edit: 'Editar',
      cancel: 'Cancelar',
      close: 'Cerrar',
      openDetails: 'Ver detalles',
      unsupportedStay: 'Los detalles de la estadía aún no están disponibles.',
      requestIntake: 'Compartir ficha',
      intakeLoadFailed: 'No pudimos abrir la opción para compartir la ficha.',
    },
    form: {
      fullName: 'Nombre completo',
      primaryPhone: 'Teléfono',
      address: 'Dirección',
      secondaryPhone: 'Otro teléfono',
      secondaryPhoneName: 'Otro contacto',
      instagram: 'Instagram',
      facebook: 'Facebook',
      notes: 'Notas',
    },
    create: {
      title: 'Crear dueño',
      cancel: 'Cancelar',
      submit: 'Crear dueño',
      submitting: 'Creando...',
      errors: {
        fullNameRequired: 'Ingresá el nombre completo.',
        primaryPhoneRequired: 'Ingresá el teléfono principal.',
        createFailed: 'No pudimos crear el dueño. Volvé a intentarlo.',
        createUnconfirmed:
          'No pudimos confirmar si se creó la ficha. Revisá los datos en Dueños antes de volver a guardar.',
        checkList: 'Abrir listado en otra pestaña',
        notesTooLong: 'Las notas no pueden superar los 10.000 caracteres',
      },
    },
    edit: {
      title: 'Editar dueño',
      backToOwners: 'Volver',
      loading: 'Cargando dueño...',
      submit: 'Guardar cambios',
      submitting: 'Guardando...',
      errors: {
        ownerIdMissing: 'No encontramos el dueño que querés editar.',
        loadFailed: 'No pudimos cargar los datos del dueño.',
        fullNameRequired: 'Ingresá el nombre completo.',
        primaryPhoneRequired: 'Ingresá el teléfono principal.',
        updateFailed: 'No pudimos guardar los cambios. Volvé a intentarlo.',
        notesTooLong: 'Las notas no pueden superar los 10.000 caracteres',
      },
    },
    overview: {
      title: 'Dueños',
      create: 'Crear dueño',
      loading: 'Cargando dueños...',
      retry: 'Reintentar',
      empty: 'Todavía no hay dueños registrados.',
      searchLabel: 'Buscar',
      searchPlaceholder: 'Buscar dueño',
      clearSearch: 'Limpiar',
      emptyFiltered: 'No encontramos dueños con ese nombre. Probá otra búsqueda.',
      errorLoading: 'No pudimos cargar la lista de dueños.',
      table: {
        name: 'Nombre',
        primaryPhone: 'Teléfono principal',
        secondaryPhone: 'Teléfono de respaldo',
        address: 'Dirección',
        social: 'Social',
        actions: 'Acciones',
      },
      social: {
        instagram: 'Instagram',
        facebook: 'Facebook',
      },
      edit: 'Editar',
    },
  },
  en: {
    emptyValue: '-',
    detail: {
      title: 'Owner details',
      loading: 'Loading owner...',
      loadFailed: 'We couldn’t load the owner’s details.',
      retry: 'Retry',
      edit: 'Edit',
      cancel: 'Cancel',
      close: 'Close',
      openDetails: 'View details',
      unsupportedStay: 'Stay details are not available yet.',
      requestIntake: 'Share cat form',
      intakeLoadFailed: 'We couldn’t open the profile sharing form.',
    },
    form: {
      fullName: 'Full name',
      primaryPhone: 'Primary phone',
      address: 'Address',
      secondaryPhone: 'Backup phone',
      secondaryPhoneName: 'Backup contact',
      instagram: 'Instagram',
      facebook: 'Facebook',
      notes: 'Notes',
    },
    create: {
      title: 'Create owner',
      cancel: 'Cancel',
      submit: 'Create owner',
      submitting: 'Creating...',
      errors: {
        fullNameRequired: 'Enter the full name.',
        primaryPhoneRequired: 'Enter the primary phone number.',
        createFailed: 'We couldn’t create the owner. Try again.',
        createUnconfirmed:
          'We couldn’t confirm whether the profile was created. Check the details in Owners before saving again.',
        checkList: 'Open list in a new tab',
        notesTooLong: 'Notes must not exceed 10,000 characters',
      },
    },
    edit: {
      title: 'Edit owner',
      backToOwners: 'Back to owners',
      loading: 'Loading owner...',
      submit: 'Save changes',
      submitting: 'Saving...',
      errors: {
        ownerIdMissing: 'We couldn’t find the owner you want to edit.',
        loadFailed: 'We couldn’t load the owner’s details.',
        fullNameRequired: 'Enter the full name.',
        primaryPhoneRequired: 'Enter the primary phone number.',
        updateFailed: 'We couldn’t save your changes. Try again.',
        notesTooLong: 'Notes must not exceed 10,000 characters',
      },
    },
    overview: {
      title: 'Owners',
      create: 'Create owner',
      loading: 'Loading owners...',
      retry: 'Retry',
      empty: 'No owners have been added yet.',
      searchLabel: 'Search',
      searchPlaceholder: 'Search owner',
      clearSearch: 'Clear',
      emptyFiltered: 'No owners match that name. Try another search.',
      errorLoading: 'We couldn’t load the owners list.',
      table: {
        name: 'Name',
        primaryPhone: 'Primary phone',
        secondaryPhone: 'Backup phone',
        address: 'Address',
        social: 'Social',
        actions: 'Actions',
      },
      social: {
        instagram: 'Instagram',
        facebook: 'Facebook',
      },
      edit: 'Edit',
    },
  },
} satisfies Record<AppLanguage, OwnersTranslations>;
