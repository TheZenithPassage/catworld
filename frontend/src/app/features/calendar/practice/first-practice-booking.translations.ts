import type { AppLanguage } from '../../../core/i18n/app-language';

const es = {
  title: 'Primera reserva',
  cat: 'Gato',
  dates: 'Fechas de la estadía',
  ownerExample: (owner: string) => `Usá ${owner} como nombre de ejemplo.`,
  afterOwner: (owner: string, cat: string) =>
    `Cuando se guarden los datos de ${owner}, vas a poder registrar a ${cat}.`,
  afterCat: (cat: string) =>
    `Cuando se guarden los datos de ${cat}, vas a poder indicar las fechas de la estadía.`,
  afterBooking: (cat: string) =>
    `Cuando se guarde la reserva de ${cat}, vas a verla en el calendario.`,
  ownerInstruction: (owner: string, action: string) =>
    `Empezá por registrar a ${owner}. Escribí su nombre completo y elegí «${action}».`,
  catInstruction: (cat: string, sex: string, action: string) =>
    `Ahora registrá a ${cat}. Escribí su nombre, elegí «${sex}» y seleccioná «${action}».`,
  arrival: (owner: string, cat: string, date: string) =>
    `${owner} va a traer a ${cat} el ${date}. Indicá esa fecha y hora en el ingreso.`,
  departure: (owner: string, cat: string, date: string) =>
    `${owner} vuelve a buscar a ${cat} el ${date}. Indicá esa fecha y hora en la salida.`,
  arrivalHint: (cat: string, date: string) => `${cat} llega el ${date}.`,
  departureHint: (cat: string, date: string) => `${cat} se va el ${date}.`,
  saveInstruction: (cat: string, action: string) =>
    `Elegí «${action}» para guardar la reserva de ${cat} y verla en el calendario.`,
  dateAndTime: (date: string, time: string) => `${date} a las ${time}`,
  nameError: (name: string, label: string) => `Escribí ${name} en «${label}».`,
  sexError: (sex: string) => `Elegí «${sex}».`,
  arrivalError: (cat: string, dateAndTime: string) =>
    `${cat} llega el ${dateAndTime}. Revisá el ingreso.`,
  departureError: (owner: string, cat: string, dateAndTime: string) =>
    `${owner} viene a buscar a ${cat} el ${dateAndTime}. Revisá la salida.`,
};

const en: typeof es = {
  title: 'First reservation',
  cat: 'Cat',
  dates: 'Stay dates',
  ownerExample: (owner) => `Use ${owner} as the example name.`,
  afterOwner: (owner, cat) => `Once ${owner}’s details are saved, you can add ${cat}.`,
  afterCat: (cat) => `Once ${cat}’s details are saved, you can enter the dates for the stay.`,
  afterBooking: (cat) => `Once ${cat}’s booking is saved, you’ll see it on the calendar.`,
  ownerInstruction: (owner, action) =>
    `Start by adding ${owner}. Enter her full name and select “${action}”.`,
  catInstruction: (cat, sex, action) =>
    `Now add ${cat}. Enter her name, choose “${sex}” and select “${action}”.`,
  arrival: (owner, cat, date) =>
    `${owner} will drop ${cat} off on ${date}. Enter the arrival date and time.`,
  departure: (owner, cat, date) =>
    `${owner} will pick ${cat} up on ${date}. Enter the departure date and time.`,
  arrivalHint: (cat, date) => `${cat} arrives on ${date}.`,
  departureHint: (cat, date) => `${cat} leaves on ${date}.`,
  saveInstruction: (cat, action) =>
    `Select “${action}” to save ${cat}’s reservation and see it on the calendar.`,
  dateAndTime: (date, time) => `${date} at ${time}`,
  nameError: (name, label) => `Enter ${name} in “${label}”.`,
  sexError: (sex) => `Choose “${sex}”.`,
  arrivalError: (cat, dateAndTime) =>
    `${cat} arrives on ${dateAndTime}. Check the arrival date and time.`,
  departureError: (owner, cat, dateAndTime) =>
    `${owner} picks ${cat} up on ${dateAndTime}. Check the departure date and time.`,
};

export const FIRST_PRACTICE_BOOKING_TEXT: Record<AppLanguage, typeof es> = { es, en };
