export const CATALOGS_TRANSLATIONS = {
  es: {
    title: 'Catálogos',
    category: 'Catálogo',
    varieties: 'Variedades del alimento',
    varietyName: 'Variedad',
    addVariety: 'Agregar variedad',
    varietySubject: (name: string, brand: string) => name + ' de ' + brand,
    saveText: {
      title: 'Guardar valores como texto',
      description: 'Los datos de esta lista se guardarán solo en la ficha del gato.',
      review: 'Volver a revisar',
      save: 'Guardar como texto',
    },
    publish: {
      confirm: 'Agregar al catálogo',
      description: (name: string, catalog: string) =>
        '«' + name + '» se agregará a ' + catalog + ' y estará disponible para futuras fichas.',
      publishing: 'Agregando…',
    },
    remove: 'Eliminar',
    deleteOption:
      'Solo podés eliminar esta opción si ninguna ficha ni envío pendiente la usa. Si está en uso, podés ocultarla.',
    inUse: (name: string) => '«' + name + '» está vinculada a fichas o propuestas pendientes.',
    brandInUse: (name: string) =>
      '«' + name + '» o alguna de sus variedades está vinculada a fichas o propuestas pendientes.',
    deleteBrand:
      'Podés eliminar la marca y sus variedades si ninguna se usa en fichas o envíos pendientes.',
    deleteError: 'No se pudo eliminar la opción. Volvé a intentar.',
    optionUnavailable: (name: string) => '«' + name + '» ya no está disponible.',
    brandHidden: (brand: string, variety: string) =>
      '«' + brand + '» está oculta. Restaurá la marca para volver a editar «' + variety + '».',
    brandRemoved: (brand: string, variety: string) =>
      'Se eliminó «' + brand + '». Podés copiar el nombre de la variedad «' + variety + '».',
    fields: {
      breed: 'Razas',
      foodBrand: 'Marcas de comida',
      litterDetail: 'Marca o tipo de piedritas',
      lastInternalDewormerName: 'Desparasitantes internos',
      lastExternalDewormerName: 'Tratamientos contra pulgas',
    },
    name: 'Nombre',
    add: 'Agregar',
    edit: 'Renombrar',
    save: 'Guardar',
    cancel: 'Cancelar',
    hide: 'Ocultar',
    restore: 'Restaurar',
    visible: 'Visible',
    hidden: 'Oculta',
    hiddenBrand: 'Marca oculta',
    hiddenBrandHelp:
      'Restaurá la marca para que sus variedades vuelvan a aparecer al completar una ficha y puedas agregar nuevas.',
    empty: 'Todavía no hay opciones en este catálogo.',
    loading: 'Cargando opciones…',
    retry: 'Reintentar',
    loadError: 'No se pudo cargar el catálogo.',
    saveError: 'No se pudo guardar el cambio. Volvé a intentar.',
    duplicate: 'Este nombre ya existe. Si la opción está oculta, podés restaurarla.',
    saved: 'Catálogo actualizado.',
  },
  en: {
    title: 'Catalogs',
    category: 'Catalog',
    varieties: 'Food varieties',
    varietyName: 'Variety',
    addVariety: 'Add variety',
    varietySubject: (name: string, brand: string) => name + ' from ' + brand,
    saveText: {
      title: 'Save values as text',
      description: 'These details will be saved only on this cat’s profile.',
      review: 'Go back and review',
      save: 'Save as text',
    },
    publish: {
      confirm: 'Add to catalog',
      description: (name: string, catalog: string) =>
        '“' + name + '” will be added to ' + catalog + ' and available for future profiles.',
      publishing: 'Adding…',
    },
    remove: 'Delete',
    deleteOption:
      'You can delete this option if no profile or pending submission uses it. You can hide it if it’s in use.',
    inUse: (name: string) => '“' + name + '” is linked to profiles or pending proposals.',
    brandInUse: (name: string) =>
      '“' + name + '” or one of its varieties is linked to profiles or pending proposals.',
    deleteBrand:
      'Deleting the brand also deletes its varieties, as long as no profile or pending submission uses any of them.',
    deleteError: 'The option could not be deleted. Try again.',
    optionUnavailable: (name: string) => '“' + name + '” is no longer available.',
    brandHidden: (brand: string, variety: string) =>
      '“' + brand + '” is hidden. Restore the brand to continue editing “' + variety + '”.',
    brandRemoved: (brand: string, variety: string) =>
      '“' + brand + '” was removed. You can copy the variety name “' + variety + '”.',
    fields: {
      breed: 'Breeds',
      foodBrand: 'Food brands',
      litterDetail: 'Litter brand or type',
      lastInternalDewormerName: 'Internal dewormers',
      lastExternalDewormerName: 'Flea treatments',
    },
    name: 'Name',
    add: 'Add',
    edit: 'Rename',
    save: 'Save',
    cancel: 'Cancel',
    hide: 'Hide',
    restore: 'Restore',
    visible: 'Visible',
    hidden: 'Hidden',
    hiddenBrand: 'Brand hidden',
    hiddenBrandHelp:
      'Restore the brand to make its varieties available in profiles and add new ones.',
    empty: 'There are no options in this catalog yet.',
    loading: 'Loading options…',
    retry: 'Retry',
    loadError: 'The catalog could not be loaded.',
    saveError: 'The change could not be saved. Try again.',
    duplicate: 'This name is already in use. You can restore the option if it is hidden.',
    saved: 'Catalog updated.',
  },
};
