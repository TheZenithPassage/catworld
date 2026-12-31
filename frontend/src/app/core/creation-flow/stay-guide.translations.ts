import type { AppLanguage } from '../i18n/app-language';

const es = {
  savingRelated:
    'Los dueños y gatos que guardes quedan registrados aunque después canceles la estadía.',
  real: 'Vas a usar el formulario habitual. Salir de la ayuda conserva lo que escribiste.',
  demo: 'Usá datos ficticios. Otras personas que prueban la demo pueden ver lo que guardes.',
  newOwner:
    'Completá los datos del dueño. Cuando guardes vas a poder seguir con los datos de sus gatos.',
  newCat:
    'Revisá el dueño y completá los datos del gato. Al guardar, volvés a la estadía con el gato seleccionado.',
  save: 'Antes de guardar',
  review:
    'Revisá los gatos, las fechas y los importes. Podés anotar indicaciones para la guardería. Al guardar, la estadía queda registrada.',
  exit: 'Salir de la ayuda',
  saved: 'Guardaste la estadía',
  savedBody:
    '¿Querés ver cómo quedó? Te mostramos el día de entrada con todas las estadías de esa fecha.',
  view: 'Ver en el calendario',
  back: 'Volver',
  day: 'Esta es la estadía que guardaste. Elegí el nombre para ver el detalle. Para volver a este resumen, elegí el día de entrada en el calendario, fuera de los nombres.',
  pricing: 'Para revisar lo acordado, los pagos o el saldo, elegí «{pricing}».',
  menu: 'Abrí «{actions}» y elegí «{pricing}» para revisar lo acordado, los pagos o el saldo.',
};
const en: typeof es = {
  savingRelated: 'Owners and cats you save stay on file even if you cancel the stay later.',
  real: 'This is the regular booking form. Leaving the guide keeps what you entered.',
  demo: 'Use fictional details. Other people trying the demo can see what you save.',
  newOwner: 'Enter the owner’s details. Once you save, you can continue with their cats.',
  newCat:
    'Check the owner and fill in the cat’s details. Saving takes you back to the stay with the cat selected.',
  save: 'Before saving',
  review:
    'Check the cats, dates and amounts. You can add instructions for the team. Saving will register the stay.',
  exit: 'Exit guide',
  saved: 'Stay saved',
  savedBody:
    'Want to see it on the calendar? We’ll open the arrival date with all stays for that day.',
  view: 'View on calendar',
  back: 'Go back',
  day: 'Here is the stay you saved. Select the name to see the details. To return to this summary later, select the arrival day outside the names on the calendar.',
  pricing: 'Choose “{pricing}” to check the agreement, payments or balance.',
  menu: 'Open “{actions}” and choose “{pricing}” to check the agreement, payments or balance.',
};
export const STAY_GUIDE_TEXT: Record<AppLanguage, typeof es> = { es, en };
