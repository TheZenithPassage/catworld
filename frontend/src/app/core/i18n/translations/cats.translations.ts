import { AppLanguage } from '../app-language';

export interface CatsTranslations {
  emptyValue: string;
  draft: {
    unsaved: string;
  };
  detail: {
    title: string;
    loading: string;
    loadFailed: string;
    retry: string;
    edit: string;
    cancel: string;
    close: string;
    openDetails: string;
    photo: string;
    viewPhoto: string;
    identification: string;
    noProfilePhoto: string;
    photoLoading: string;
    photoMissing: string;
    photoLoadFailed: string;
    photoAlt: (catName: string) => string;
  };
  form: {
    name: string;
    birthDate: string;
    birthYear: string;
    birthYearOnly: string;
    birthYearInvalid: string;
    sex: string;
    selectSex: string;
    male: string;
    female: string;
    owner: string;
    selectOwner: string;
    createOwner: string;
    vet: string;
    noVet: string;
    createVet: string;
    breed: string;
    coat: string;
    coatLengths: Record<'Corto' | 'Largo' | 'Sin pelo', string>;
    color: string;
    foodBrand: string;
    foodDetail: string;
    catalogNames: Record<
      | 'breed'
      | 'foodBrand'
      | 'litterDetail'
      | 'lastInternalDewormerName'
      | 'lastExternalDewormerName',
      string
    >;
    varietyCatalog: (brand: string) => string;
    publishOption: (name: string, catalog: string) => string;
    publishOptionError: string;
    catalogSelection: (name: string) => string;
    catalogSelectionUnavailable: string;
    catalogSelectionChanged: string;
    catalogExamples: Record<'breed' | 'foodBrand' | 'foodDetail', string>;
    litterBrand: string;
    sharedLitter: string;
    ownLitter: string;
    unconfirmedLitter: string;
    legacyLitter: string;
    ownLitterDetail: string;
    personality: string;
    notes: string;
    careInstructions: string;
    careInstructionsTooLong: string;
    lastInternalDewormerName: string;
    lastInternalDewormingDate: string;
    lastExternalDewormerName: string;
    lastExternalDewormingDate: string;
    lastTripleFelineDate: string;
    lastRabiesDate: string;
  };
  photo: {
    label: string;
    select: string;
    saved: string;
    replace: string;
    removeSaved: string;
    removeSelection: string;
    pendingRemoval: string;
    undoRemoval: string;
    previewUnavailable: string;
    previewAlt: string;
    framing: [string, string, string];
    errors: {
      localFileTooLarge: string;
      localUnsupportedFormat: string;
      fileTooLarge: string;
      unsupportedFormat: string;
      dimensionsTooLarge: string;
      undecodable: string;
      demoUploadLimitReached: string;
      intentConflict: string;
      requestTooLarge: string;
      tooManyAttachments: string;
    };
  };
  informationalPhotos: {
    title: string;
    photo: string;
    photoAlt: (catName: string) => string;
    add: string;
    view: (number: number) => string;
    remove: string;
    removeNamed: (number: number) => string;
    confirmRemove: string;
    removePrompt: string;
    removalPending: (number: number) => string;
    empty: string;
    loading: string;
    close: string;
    previewUnavailable: string;
    loadFailed: string;
  };
  create: {
    title: string;
    loadingOwners: string;
    cancel: string;
    submit: string;
    submitting: string;
    errors: {
      loadFormDataFailed: string;
      nameRequired: string;
      birthDateRequired: string;
      sexRequired: string;
      ownerRequired: string;
      createFailed: string;
      createUnconfirmed: string;
      checkList: string;
      notesTooLong: string;
    };
  };
  edit: {
    title: string;
    backToCats: string;
    reload: string;
    loading: string;
    submit: string;
    submitting: string;
    errors: {
      catIdMissing: string;
      loadFormDataFailed: string;
      dataNotLoaded: string;
      staleEdit: string;
      staleReloadFailed: string;
      nameRequired: string;
      birthDateRequired: string;
      sexRequired: string;
      ownerRequired: string;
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
      owner: string;
      sex: string;
      birthDate: string;
      appearance: string;
      care: string;
      health: string;
      vet: string;
      actions: string;
    };
    care: {
      food: string;
      litter: string;
      personality: string;
    };
    health: {
      tripleFeline: string;
      rabies: string;
      internalDeworming: string;
      externalDeworming: string;
    };
    edit: string;
  };
}

export const CATS_TRANSLATIONS = {
  es: {
    emptyValue: '-',
    draft: {
      unsaved: 'Cambios sin guardar',
    },
    detail: {
      title: 'Detalles del gato',
      loading: 'Cargando gato...',
      loadFailed: 'No pudimos cargar la ficha.',
      retry: 'Reintentar',
      edit: 'Editar',
      cancel: 'Cancelar',
      close: 'Cerrar',
      openDetails: 'Ver detalles',
      photo: 'Foto de perfil',
      viewPhoto: 'Ver foto de perfil',
      identification: 'Datos del gato',
      noProfilePhoto: 'Sin foto de perfil',
      photoLoading: 'Cargando foto...',
      photoMissing: 'Este gato no tiene foto.',
      photoLoadFailed: 'No pudimos cargar la foto.',
      photoAlt: (catName) => `Foto de ${catName}`,
    },
    informationalPhotos: {
      title: 'Fotos informativas',
      photo: 'Foto informativa',
      photoAlt: (catName) => `Foto informativa de ${catName}`,
      add: 'Adjuntar foto',
      view: (number) => `Ver foto ${number}`,
      remove: 'Quitar',
      removeNamed: (number) => `Quitar foto ${number}`,
      confirmRemove: 'Quitar foto',
      removalPending: (number) => `La foto informativa ${number} se quitará al guardar.`,
      removePrompt: '¿Querés quitar esta foto?',
      empty: 'Todavía no hay fotos adjuntas.',
      loading: 'Cargando fotos…',
      close: 'Cerrar',
      previewUnavailable: 'La vista previa de esta foto no está disponible.',
      loadFailed: 'No se pudieron cargar las fotos.',
    },
    form: {
      name: 'Nombre',
      birthDate: 'Fecha de nacimiento',
      birthYear: 'Año de nacimiento',
      birthYearOnly: 'Solo sé el año',
      birthYearInvalid: 'Ingresá un año de cuatro cifras, hasta el año actual.',
      sex: 'Sexo',
      selectSex: 'Seleccioná sexo',
      male: 'Macho',
      female: 'Hembra',
      owner: 'Dueño',
      selectOwner: 'Seleccioná un dueño',
      createOwner: 'Crear dueño',
      vet: 'Veterinario',
      noVet: 'Sin veterinario',
      createVet: 'Crear veterinario',
      breed: 'Raza',
      coat: 'Largo del pelo',
      coatLengths: { Corto: 'Corto', Largo: 'Largo', 'Sin pelo': 'Sin pelo' },
      color: 'Color y marcas',
      foodBrand: 'Marca de comida',
      foodDetail: 'Variedad del alimento',
      catalogNames: {
        breed: 'Razas',
        foodBrand: 'Marcas de comida',
        litterDetail: 'Marca o tipo de piedritas',
        lastInternalDewormerName: 'Desparasitantes internos',
        lastExternalDewormerName: 'Pipetas antipulgas',
      },
      varietyCatalog: (brand) => 'Variedades de «' + brand + '»',
      publishOption: (name, catalog) => 'Agregar «' + name + '» a ' + catalog,
      publishOptionError: 'No se pudo agregar al catálogo.',
      catalogSelection: (name) => 'Seleccionado: ' + name,
      catalogSelectionUnavailable:
        'Esta opción ya no está disponible. Elegí otra o guardá el texto.',
      catalogSelectionChanged: 'El catálogo cambió. Revisá este dato antes de guardar.',
      catalogExamples: {
        breed: 'Por ejemplo, Común.',
        foodBrand: 'Por ejemplo, Royal Canin.',
        foodDetail: 'Por ejemplo, Kitten o Senior.',
      },
      litterBrand: 'Piedritas',
      ownLitter: 'Trae sus propias piedritas',
      unconfirmedLitter: 'Por confirmar',
      legacyLitter: 'Dato anterior',
      ownLitterDetail: 'Marca o tipo de piedritas',

      sharedLitter: 'Usa las de CatWorld',
      personality: 'Personalidad',
      notes: 'Notas internas',
      careInstructions: 'Indicaciones extra',

      careInstructionsTooLong: 'Las indicaciones extra no pueden superar los 2.000 caracteres',
      lastInternalDewormerName: 'Último desparasitante interno',
      lastInternalDewormingDate: 'Última desparasitación',
      lastExternalDewormerName: 'Última pipeta antipulgas',
      lastExternalDewormingDate: 'Última pipeta (fecha)',
      lastTripleFelineDate: 'Última triple felina',
      lastRabiesDate: 'Última antirrábica',
    },
    photo: {
      label: 'Foto de perfil',
      select: 'Seleccionar foto',
      saved: 'Este gato tiene una foto guardada.',
      replace: 'Reemplazar foto',
      removeSaved: 'Eliminar foto',
      removeSelection: 'Quitar selección',
      pendingRemoval: 'La foto guardada se eliminará al guardar.',
      undoRemoval: 'Deshacer eliminación',
      previewUnavailable: 'No pudimos mostrar la vista previa. La foto se cargará cuando guardes.',
      previewAlt: 'Encuadre de la foto de perfil',
      framing: ['Posición horizontal', 'Posición vertical', 'Zoom'],
      errors: {
        localFileTooLarge: 'Seleccioná una foto de 32 MiB o menos.',
        localUnsupportedFormat: 'Seleccioná una foto JPEG, PNG, WebP, HEIC o HEIF.',
        fileTooLarge: 'La foto supera el límite de 32 MiB. Seleccioná un archivo más pequeño.',
        requestTooLarge:
          'Podés cargar hasta 33 MiB de fotos por vez. Quitá alguna o elegí archivos más chicos.',
        tooManyAttachments:
          'La cantidad de fotos nuevas supera el límite de un guardado. Guardá algunas y adjuntá las restantes después.',
        unsupportedFormat:
          'El formato no es compatible. Seleccioná una foto JPEG, PNG, WebP, HEIC o HEIF.',
        dimensionsTooLarge:
          'Las dimensiones de la foto son demasiado grandes. Seleccioná una imagen más pequeña.',
        undecodable: 'No se pudo leer la foto. Seleccioná otro archivo de imagen válido.',
        demoUploadLimitReached:
          'La demo alcanzó su límite de fotos. Podés volver a subir fotos cuando se reinicie la demo.',
        intentConflict:
          'No se puede reemplazar y eliminar la foto a la vez. Revisá la selección e intentá de nuevo.',
      },
    },
    create: {
      title: 'Crear gato',
      loadingOwners: 'Cargando dueños...',
      cancel: 'Cancelar',
      submit: 'Crear gato',
      submitting: 'Creando...',
      errors: {
        loadFormDataFailed: 'No pudimos cargar los datos para crear la ficha.',
        nameRequired: 'Ingresá el nombre del gato.',
        birthDateRequired: 'Ingresá la fecha de nacimiento o elegí «Solo sé el año».',
        sexRequired: 'Elegí el sexo.',
        ownerRequired: 'Elegí un dueño de la lista.',
        createFailed: 'No pudimos crear la ficha. Volvé a intentarlo.',
        createUnconfirmed:
          'No pudimos confirmar si se creó la ficha. Revisá los datos en Gatos antes de volver a guardar.',
        checkList: 'Abrir listado en otra pestaña',
        notesTooLong: 'Las notas no pueden superar los 10.000 caracteres',
      },
    },
    edit: {
      title: 'Editar gato',
      backToCats: 'Volver',
      reload: 'Descartar cambios y recargar',
      loading: 'Cargando gato...',
      submit: 'Guardar cambios',
      submitting: 'Guardando...',
      errors: {
        catIdMissing: 'No encontramos el gato que querés editar.',
        loadFormDataFailed: 'No pudimos abrir la ficha para editarla.',
        dataNotLoaded: 'Volvé a abrir la ficha antes de editarla.',
        staleEdit:
          'La ficha cambió mientras la editabas. Si la recargás, se perderán los cambios sin guardar.',
        staleReloadFailed:
          'No pudimos recargar la ficha. Tu borrador sigue acá. Al recargar se perderán los cambios sin guardar.',
        nameRequired: 'Ingresá el nombre del gato.',
        birthDateRequired: 'Ingresá la fecha de nacimiento o elegí «Solo sé el año».',
        sexRequired: 'Elegí el sexo.',
        ownerRequired: 'Elegí un dueño de la lista.',
        updateFailed: 'No pudimos guardar la ficha. Volvé a intentarlo.',
        notesTooLong: 'Las notas no pueden superar los 10.000 caracteres',
      },
    },
    overview: {
      title: 'Gatos',
      create: 'Crear gato',
      loading: 'Cargando gatos...',
      retry: 'Reintentar',
      empty: 'Todavía no hay gatos registrados.',
      searchLabel: 'Buscar',
      searchPlaceholder: 'Buscar por gato o dueño',
      clearSearch: 'Limpiar',
      emptyFiltered: 'No encontramos gatos. Probá con otro nombre de gato o de dueño.',
      errorLoading: 'No pudimos cargar la lista de gatos.',
      table: {
        name: 'Nombre',
        owner: 'Dueño',
        sex: 'Sexo',
        birthDate: 'Fecha de nacimiento',
        appearance: 'Apariencia',
        care: 'Cuidados',
        health: 'Salud',
        vet: 'Veterinario',
        actions: 'Acciones',
      },
      care: {
        food: 'Comida',
        litter: 'Piedritas',
        personality: 'Personalidad',
      },
      health: {
        tripleFeline: 'Triple felina',
        rabies: 'Rabia',
        internalDeworming: 'Desparasitación interna',
        externalDeworming: 'Última pipeta antipulgas',
      },
      edit: 'Editar',
    },
  },
  en: {
    emptyValue: '-',
    draft: {
      unsaved: 'Unsaved changes',
    },
    detail: {
      title: 'Cat details',
      loading: 'Loading cat...',
      loadFailed: 'We couldn’t load the cat’s profile.',
      retry: 'Retry',
      edit: 'Edit',
      cancel: 'Cancel',
      close: 'Close',
      openDetails: 'View details',
      photo: 'Profile photo',
      viewPhoto: 'View profile photo',
      identification: 'Cat details',
      noProfilePhoto: 'No profile photo',
      photoLoading: 'Loading photo...',
      photoMissing: 'This cat has no photo.',
      photoLoadFailed: 'We couldn’t load the photo.',
      photoAlt: (catName) => `Photo of ${catName}`,
    },
    informationalPhotos: {
      title: 'Informational photos',
      photo: 'Informational photo',
      photoAlt: (catName) => `Informational photo of ${catName}`,
      add: 'Attach photo',
      view: (number) => `View photo ${number}`,
      remove: 'Remove',
      removeNamed: (number) => `Remove photo ${number}`,
      confirmRemove: 'Remove photo',
      removalPending: (number) => `Informational photo ${number} will be removed when you save.`,
      removePrompt: 'Remove this photo?',
      empty: 'No photos attached yet.',
      loading: 'Loading photos…',
      close: 'Close',
      previewUnavailable: 'A preview of this photo is unavailable.',
      loadFailed: 'Could not load the photos.',
    },
    form: {
      name: 'Name',
      birthDate: 'Birth date',
      birthYear: 'Birth year',
      birthYearOnly: 'I only know the year',
      birthYearInvalid: 'Enter a four-digit year no later than the current year',
      sex: 'Sex',
      selectSex: 'Select sex',
      male: 'Male',
      female: 'Female',
      owner: 'Owner',
      selectOwner: 'Select an owner',
      createOwner: 'Create owner',
      vet: 'Vet',
      noVet: 'No vet',
      createVet: 'Create vet',
      breed: 'Breed',
      coat: 'Coat length',
      coatLengths: { Corto: 'Short', Largo: 'Long', 'Sin pelo': 'Hairless' },
      color: 'Color and markings',
      foodBrand: 'Food brand',
      foodDetail: 'Food variety',
      catalogNames: {
        breed: 'Breeds',
        foodBrand: 'Food brands',
        litterDetail: 'Litter brand or type',
        lastInternalDewormerName: 'Internal dewormers',
        lastExternalDewormerName: 'Flea treatments',
      },
      varietyCatalog: (brand) => 'varieties for “' + brand + '”',
      publishOption: (name, catalog) => 'Add “' + name + '” to ' + catalog,
      publishOptionError: 'Could not add this option to the catalog.',
      catalogSelection: (name) => 'Selected: ' + name,
      catalogSelectionUnavailable:
        'This option is no longer available. Choose another or save the wording as text.',
      catalogSelectionChanged: 'The catalog changed. Check this field before saving.',
      catalogExamples: {
        breed: 'For example, Domestic.',
        foodBrand: 'For example, Royal Canin.',
        foodDetail: 'For example, Kitten or Senior.',
      },
      litterBrand: 'Litter',
      ownLitter: 'Brings their own litter',
      unconfirmedLitter: 'To be confirmed',
      legacyLitter: 'Previous value',
      ownLitterDetail: 'Litter brand or type',

      sharedLitter: 'Uses CatWorld litter',
      personality: 'Personality',
      notes: 'Internal notes',
      careInstructions: 'Extra instructions',

      careInstructionsTooLong: 'Extra instructions must not exceed 2,000 characters',
      lastInternalDewormerName: 'Last internal dewormer',
      lastInternalDewormingDate: 'Last internal deworming',
      lastExternalDewormerName: 'Last flea spot-on treatment',
      lastExternalDewormingDate: 'Last flea treatment date',
      lastTripleFelineDate: 'Last feline triple vaccine',
      lastRabiesDate: 'Last rabies vaccine',
    },
    photo: {
      label: 'Profile photo',
      select: 'Select photo',
      saved: 'This cat has a saved photo.',
      replace: 'Replace photo',
      removeSaved: 'Remove photo',
      removeSelection: 'Remove selection',
      pendingRemoval: 'The saved photo will be removed when you save.',
      undoRemoval: 'Undo removal',
      previewUnavailable: 'We couldn’t show a preview. The photo will upload when you save.',
      previewAlt: 'Profile photo framing',
      framing: ['Horizontal position', 'Vertical position', 'Zoom'],
      errors: {
        localFileTooLarge: 'Select a photo that is 32 MiB or smaller.',
        localUnsupportedFormat: 'Select a JPEG, PNG, WebP, HEIC, or HEIF photo.',
        fileTooLarge: 'The photo exceeds the 32 MiB limit. Select a smaller file.',
        requestTooLarge:
          'You can upload up to 33 MiB of photos at once. Remove a new photo or choose smaller files.',
        tooManyAttachments:
          'There are too many new photos for one save. Save some now and attach the rest afterward.',
        unsupportedFormat:
          'This format is not supported. Select a JPEG, PNG, WebP, HEIC, or HEIF photo.',
        dimensionsTooLarge: 'The photo dimensions are too large. Select a smaller image.',
        undecodable: 'The photo could not be read. Select another valid image file.',
        demoUploadLimitReached:
          'The demo has reached its photo upload limit. You can upload photos again after the demo resets.',
        intentConflict:
          'The photo cannot be replaced and removed at the same time. Review the selection and try again.',
      },
    },
    create: {
      title: 'Create cat',
      loadingOwners: 'Loading owners...',
      cancel: 'Cancel',
      submit: 'Create cat',
      submitting: 'Creating...',
      errors: {
        loadFormDataFailed: 'We couldn’t load the information for the new profile.',
        nameRequired: 'Enter the cat’s name.',
        birthDateRequired: 'Enter the birth date or choose “I only know the year.”',
        sexRequired: 'Choose the sex.',
        ownerRequired: 'Choose an owner from the list.',
        createFailed: 'We couldn’t create the profile. Try again.',
        createUnconfirmed:
          'We couldn’t confirm whether the profile was created. Check the details in Cats before saving again.',
        checkList: 'Open list in a new tab',
        notesTooLong: 'Notes must not exceed 10,000 characters',
      },
    },
    edit: {
      title: 'Edit cat',
      backToCats: 'Back to cats',
      reload: 'Discard changes and reload',
      loading: 'Loading cat...',
      submit: 'Save changes',
      submitting: 'Saving...',
      errors: {
        catIdMissing: 'We couldn’t find the cat you want to edit.',
        loadFormDataFailed: 'We couldn’t open the profile for editing.',
        dataNotLoaded: 'Reopen the cat’s profile before editing.',
        staleEdit:
          'This profile changed while you were editing. Reloading discards unsaved changes.',
        staleReloadFailed:
          'We couldn’t reload the profile. Your draft is still here. Reloading discards unsaved changes.',
        nameRequired: 'Enter the cat’s name.',
        birthDateRequired: 'Enter the birth date or choose “I only know the year.”',
        sexRequired: 'Choose the sex.',
        ownerRequired: 'Choose an owner from the list.',
        updateFailed: 'We couldn’t save the profile. Try again.',
        notesTooLong: 'Notes must not exceed 10,000 characters',
      },
    },
    overview: {
      title: 'Cats',
      create: 'Create cat',
      loading: 'Loading cats...',
      retry: 'Retry',
      empty: 'No cats have been added yet.',
      searchLabel: 'Search',
      searchPlaceholder: 'Search by cat or owner',
      clearSearch: 'Clear',
      emptyFiltered: 'No cats match. Try another cat or owner name.',
      errorLoading: 'We couldn’t load the cats list.',
      table: {
        name: 'Name',
        owner: 'Owner',
        sex: 'Sex',
        birthDate: 'Birth date',
        appearance: 'Appearance',
        care: 'Care',
        health: 'Health',
        vet: 'Vet',
        actions: 'Actions',
      },
      care: {
        food: 'Food',
        litter: 'Litter',
        personality: 'Personality',
      },
      health: {
        tripleFeline: 'Feline triple vaccination',
        rabies: 'Rabies vaccination',
        internalDeworming: 'Internal deworming',
        externalDeworming: 'Flea treatment',
      },
      edit: 'Edit',
    },
  },
} satisfies Record<AppLanguage, CatsTranslations>;
