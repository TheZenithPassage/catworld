export const VALIDATION_TRANSLATIONS = {
  es: {
    invalidDate: 'Ingresá una fecha válida y completa.',
    checkField: (label: string) => 'Revisá el campo «' + label + '».',
    maxLength: (label: string, limit: number) =>
      'El campo «' + label + '» admite hasta ' + limit + ' caracteres.',
  },
  en: {
    invalidDate: 'Enter a complete, valid date.',
    checkField: (label: string) => 'Check the “' + label + '” field.',
    maxLength: (label: string, limit: number) =>
      'Enter up to ' + limit + ' characters in “' + label + '”.',
  },
};
