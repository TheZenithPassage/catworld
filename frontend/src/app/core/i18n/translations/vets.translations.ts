import { AppLanguage } from '../app-language';

export interface VetsTranslations {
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
  };
  form: {
    name: string;
    address: string;
    phoneNumber: string;
    registrationNumber: string;
    notes: string;
  };
  create: {
    title: string;
    cancel: string;
    submit: string;
    submitting: string;
    errors: {
      nameRequired: string;
      registrationNumberTooLong: string;
      createFailed: string;
      createUnconfirmed: string;
      checkList: string;
      notesTooLong: string;
    };
  };
  edit: {
    title: string;
    backToVets: string;
    loading: string;
    submit: string;
    submitting: string;
    errors: {
      vetIdMissing: string;
      loadFailed: string;
      dataNotLoaded: string;
      nameRequired: string;
      registrationNumberTooLong: string;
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
    errorLoading: string;
    searchLabel: string;
    searchPlaceholder: string;
    clearSearch: string;
    emptyFiltered: string;
    table: {
      name: string;
      phoneNumber: string;
      address: string;
      actions: string;
    };
    edit: string;
  };
}

export const VETS_TRANSLATIONS = {
  es: {
    emptyValue: '-',
    detail: {
      title: 'Detalles del veterinario',
      loading: 'Cargando veterinario...',
      loadFailed: 'No pudimos cargar los datos del veterinario.',
      retry: 'Reintentar',
      edit: 'Editar',
      cancel: 'Cancelar',
      close: 'Cerrar',
      openDetails: 'Ver detalles',
    },
    form: {
      name: 'Nombre',
      address: 'Dirección',
      phoneNumber: 'Teléfono',
      registrationNumber: 'Matrícula',
      notes: 'Notas',
    },
    create: {
      title: 'Crear veterinario',
      cancel: 'Cancelar',
      submit: 'Crear veterinario',
      submitting: 'Creando...',
      errors: {
        nameRequired: 'Ingresá el nombre.',
        registrationNumberTooLong: 'El número de matrícula no puede superar los 100 caracteres',
        createFailed: 'No pudimos crear el veterinario. Volvé a intentarlo.',
        createUnconfirmed:
          'No pudimos confirmar si se creó la ficha. Revisá los datos en Veterinarios antes de volver a guardar.',
        checkList: 'Abrir listado en otra pestaña',
        notesTooLong: 'Las notas no pueden superar los 10.000 caracteres',
      },
    },
    edit: {
      title: 'Editar veterinario',
      backToVets: 'Volver',
      loading: 'Cargando veterinario...',
      submit: 'Guardar cambios',
      submitting: 'Guardando...',
      errors: {
        vetIdMissing: 'No encontramos el veterinario que querés editar.',
        loadFailed: 'No pudimos cargar los datos del veterinario.',
        dataNotLoaded: 'Volvé a abrir el veterinario antes de editar sus datos.',
        nameRequired: 'Ingresá el nombre.',
        registrationNumberTooLong: 'El número de matrícula no puede superar los 100 caracteres',
        updateFailed: 'No pudimos guardar los cambios. Volvé a intentarlo.',
        notesTooLong: 'Las notas no pueden superar los 10.000 caracteres',
      },
    },
    overview: {
      title: 'Veterinarios',
      create: 'Crear veterinario',
      loading: 'Cargando veterinarios...',
      retry: 'Reintentar',
      empty: 'Todavía no hay veterinarios registrados.',
      searchLabel: 'Buscar',
      searchPlaceholder: 'Buscar veterinario',
      clearSearch: 'Limpiar',
      emptyFiltered: 'No encontramos veterinarios con ese nombre. Probá otra búsqueda.',
      errorLoading: 'No pudimos cargar la lista de veterinarios.',
      table: {
        name: 'Nombre',
        phoneNumber: 'Número de teléfono',
        address: 'Dirección',
        actions: 'Acciones',
      },
      edit: 'Editar',
    },
  },
  en: {
    emptyValue: '-',
    detail: {
      title: 'Vet details',
      loading: 'Loading vet...',
      loadFailed: 'We couldn’t load the vet’s details.',
      retry: 'Retry',
      edit: 'Edit',
      cancel: 'Cancel',
      close: 'Close',
      openDetails: 'View details',
    },
    form: {
      name: 'Name',
      address: 'Address',
      phoneNumber: 'Phone number',
      registrationNumber: 'Registration no.',
      notes: 'Notes',
    },
    create: {
      title: 'Create vet',
      cancel: 'Cancel',
      submit: 'Create vet',
      submitting: 'Creating...',
      errors: {
        nameRequired: 'Enter the name.',
        registrationNumberTooLong: 'Registration number must not exceed 100 characters',
        createFailed: 'We couldn’t add the vet. Try again.',
        createUnconfirmed:
          'We couldn’t confirm whether the profile was created. Check the details in Vets before saving again.',
        checkList: 'Open list in a new tab',
        notesTooLong: 'Notes must not exceed 10,000 characters',
      },
    },
    edit: {
      title: 'Edit vet',
      backToVets: 'Back to vets',
      loading: 'Loading vet...',
      submit: 'Save changes',
      submitting: 'Saving...',
      errors: {
        vetIdMissing: 'We couldn’t find the vet you want to edit.',
        loadFailed: 'We couldn’t load the vet’s details.',
        dataNotLoaded: 'Reopen the vet’s details before editing.',
        nameRequired: 'Enter the name.',
        registrationNumberTooLong: 'Registration number must not exceed 100 characters',
        updateFailed: 'We couldn’t save your changes. Try again.',
        notesTooLong: 'Notes must not exceed 10,000 characters',
      },
    },
    overview: {
      title: 'Vets',
      create: 'Create vet',
      loading: 'Loading vets...',
      retry: 'Retry',
      empty: 'No vets have been added yet.',
      searchLabel: 'Search',
      searchPlaceholder: 'Search vet',
      clearSearch: 'Clear',
      emptyFiltered: 'No vets match that name. Try another search.',
      errorLoading: 'We couldn’t load the vets list.',
      table: {
        name: 'Name',
        phoneNumber: 'Phone number',
        address: 'Address',
        actions: 'Actions',
      },
      edit: 'Edit',
    },
  },
} satisfies Record<AppLanguage, VetsTranslations>;
