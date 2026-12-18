import type { CalendarPracticeRun } from '../../../calendar/practice/calendar-practice-progress';

export interface StayReturnPractice {
  run: CalendarPracticeRun;
  ownerId: string;
  catId: string;
}

export function matchesPracticeDateTime(value: string, expected: string): boolean {
  // The lesson uses minutes. A native editor can also emit seconds or fractions.
  return (
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::[0-5]\d(?:\.\d+)?)?$/.test(value) &&
    value.slice(0, 16) === expected.slice(0, 16)
  );
}

export const STAY_RETURN_PRACTICE_TEXT = {
  es: {
    returning: (cat: string) => `${cat} vuelve a visitarnos`,
    find: (cat: string, field: string, owner: string) =>
      `Escribí ${cat} en «${field}». Vas a encontrar dos familias con una gata que se llama igual. Elegí a ${owner}.`,
    wrongOwner: (selected: string, cat: string, owner: string) =>
      `Elegiste a ${selected}. Volvé a escribir ${cat} y buscá a ${owner}, que vino la primera vez.`,
    searchByCat: (cat: string, field: string, owner: string) =>
      `Escribí ${cat} en ${field} y elegí a ${owner} entre las familias que aparecen.`,
    selectCat: (owner: string, cat: string) =>
      `Ya encontraste a ${owner}. Marcá la casilla de ${cat} para incluirla en la reserva.`,
    conflict: '¿Qué pasa si nos equivocamos de fecha?',
    conflictSetup: (owner: string, arrival: string, departure: string) =>
      `${owner} nos pidió una reserva del ${arrival} al ${departure}. Vamos a probar qué pasa si elegimos esas fechas un mes antes.`,
    correct: (cat: string) => `${cat} ya tiene una reserva`,
    correctSetup:
      'Esas fechas coinciden con la primera reserva, que sigue intacta. Vamos a corregir el mes.',
    dates: (startField: string, arrival: string, endField: string, departure: string) =>
      `Elegí ${arrival} en ${startField} y ${departure} en ${endField}.`,
    save: (label: string) => `Elegí «${label}» para probar esas fechas.`,
    saveCorrected: (label: string) => `Elegí «${label}». El precio quedará por definir.`,
    restore: (owner: string) => `Cargá los datos de ${owner} para retomar la reserva.`,
    unexpectedSave:
      'La reserva de práctica quedó distinta a lo previsto. Salí y volvé a iniciar el recorrido.',
  },
  en: {
    returning: (cat: string) => `${cat} is coming back`,
    find: (cat: string, field: string, owner: string) =>
      `Type ${cat} in “${field}”. Two families have a cat with that name. Choose ${owner}.`,
    wrongOwner: (selected: string, cat: string, owner: string) =>
      `You chose ${selected}. Type ${cat} again and look for ${owner}, who booked the first visit.`,
    searchByCat: (cat: string, field: string, owner: string) =>
      `Type ${cat} in ${field}, then choose ${owner} from the families listed.`,
    selectCat: (owner: string, cat: string) =>
      `You found ${owner}. Tick the box next to ${cat} to include her in the booking.`,
    conflict: 'What if we pick the wrong dates?',
    conflictSetup: (owner: string, arrival: string, departure: string) =>
      `${owner} asked us to book from ${arrival} to ${departure}. Let's see what happens if we pick those dates a month earlier.`,
    correct: (cat: string) => `${cat} already has a booking`,
    correctSetup:
      'These dates overlap the first booking, which is still in place. Let’s correct the month.',
    dates: (startField: string, arrival: string, endField: string, departure: string) =>
      `Choose ${arrival} for ${startField} and ${departure} for ${endField}.`,
    save: (label: string) => `Select “${label}” to try those dates.`,
    saveCorrected: (label: string) => `Select “${label}”. You can set the price later.`,
    restore: (owner: string) => `Load ${owner}'s details to resume the booking.`,
    unexpectedSave:
      'The practice booking came out differently than expected. Exit and restart the tour.',
  },
} as const;
