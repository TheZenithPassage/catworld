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
      `En «${field}» podés buscar por el nombre del gato o de su dueño. Si escribís ${cat}, vas a ver dos familias. Elegí a ${owner} en la lista.`,
    wrongFamily: (selected: string, cat: string, owner: string) =>
      `Elegiste a ${selected}. Para reservarle un lugar a la misma ${cat} de la primera visita, borrá la selección con la cruz y buscá a ${owner}.`,
    selectCat: (owner: string, cat: string) =>
      `Ya encontraste a ${owner}. Marcá la casilla de ${cat} para incluirla en la reserva.`,
    conflict: (cat: string) => `Otra visita de ${cat}`,
    conflictSetup: (cat: string) =>
      `Esta vez ${cat} se queda dos noches. Elegí las fechas y los horarios de la reserva.`,
    early:
      'Primero vamos a probar con las fechas que coinciden con la reserva anterior. Así vas a ver cómo te avisa CatWorld.',
    correct: '¡Nos equivocamos de mes!',
    correctSetup: (cat: string, owner: string, month: string) =>
      `CatWorld nos avisó antes de guardar dos veces la estadía de ${cat}. ${owner} pidió esas dos noches para ${month}. Cambiá las fechas y conservá los horarios.`,
    save: (label: string) => `Elegí «${label}» para registrar la reserva.`,
    saveCorrected: (label: string) => `Elegí «${label}». El precio quedará por definir.`,
    restore: (owner: string) => `Cargá los datos de ${owner} para retomar la reserva.`,
    unexpectedSave:
      'La reserva de práctica quedó distinta a lo previsto. Salí y volvé a iniciar el tutorial.',
  },
  en: {
    returning: (cat: string) => `${cat} is coming back`,
    find: (cat: string, field: string, owner: string) =>
      `In “${field}”, you can search by the cat’s name or the owner’s. If you type ${cat}, you’ll see two families. Choose ${owner} from the list.`,
    wrongFamily: (selected: string, cat: string, owner: string) =>
      `You chose ${selected}. To book the same ${cat} as last time, use the cross to clear the selection and look for ${owner}.`,
    selectCat: (owner: string, cat: string) =>
      `You found ${owner}. Tick the box next to ${cat} to include her in the booking.`,
    conflict: (cat: string) => `Another stay for ${cat}`,
    conflictSetup: (cat: string) =>
      `${cat} will be staying with you for two nights this time. Choose the dates and times for her stay.`,
    early:
      'First, let’s try the dates that overlap the first stay. You’ll see how CatWorld alerts you.',
    correct: 'We picked the wrong month!',
    correctSetup: (cat: string, owner: string, month: string) =>
      `CatWorld caught the mistake before we booked ${cat} in twice. ${owner} asked for those two nights in ${month}. Change both dates and keep the times as they are.`,
    save: (label: string) => `Choose “${label}” to book the stay.`,
    saveCorrected: (label: string) => `Select “${label}”. You can set the price later.`,
    restore: (owner: string) => `Load ${owner}'s details to resume the booking.`,
    unexpectedSave:
      'The practice booking came out differently than expected. Exit and restart the tutorial.',
  },
} as const;
