import type { CalendarPracticeScenario } from './calendar-practice-scenario';
import type { AppLanguage } from '../../../core/i18n/app-language';

export function practiceCopy(
  language: AppLanguage,
  scenario: CalendarPracticeScenario,
  createStay: string,
  locale: string,
) {
  const today = new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(scenario.referenceDate + 'T00:00:00Z'));
  const cat = scenario.families.ana.cats[0].name;
  const owner = scenario.families.ana.owner.fullName.split(' ')[0];
  const dateRange = (booking: typeof scenario.returnVisit.booking) =>
    new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).formatRange(
      new Date(booking.startAt + 'Z'),
      new Date(booking.endAt + 'Z'),
    );
  const firstDates = dateRange(scenario.firstVisit.booking);
  const returnDates = dateRange(scenario.returnVisit.booking);
  return language === 'es'
    ? {
        next: 'Continuar',
        intro: {
          title: 'El calendario de tu guardería',
          body: 'Cuando una familia te pregunta si tenés lugar para cuidar a su gato, acá podés ver qué otros gatos van a estar con vos esos días.\n\nCada estadía aparece en el calendario con el nombre del gato, desde el día que llega hasta el día que se va.\n\nVamos a verlo con un ejemplo.',
        },
        today: {
          title: `Hoy es ${today}`,
          body: 'El día de hoy aparece resaltado en el calendario. Así podés ubicarte fácilmente entre las estadías que ya comenzaron y las que están por empezar.',
        },
        start: {
          title: 'Creá tu primera estadía',
          body: `Vamos a practicar con una familia inventada. ${scenario.families.ana.owner.fullName} se va de vacaciones y te pidió que cuides a ${cat}, su gata, durante una semana.\n\nPara que aparezca en el calendario, primero vas a registrar a la familia y a ${cat}, y después las fechas de su visita. Elegí «${createStay}» para empezar.`,
        },
        first: {
          title: '¡Tu primera reserva!',
          body: `${cat} ya tiene su lugar en el calendario. Cada vez que ${owner} vuelva a necesitar que cuides de ella, vas a poder recuperar los datos de ambas sin tener que registrarlas nuevamente.`,
        },
        more: {
          title: 'Un mes con más movimiento',
          body: `En la guardería hay gatos que llegan por primera vez y otros que ya conocen hasta su rincón favorito. Por ahora, en nuestro calendario de práctica solo tenemos la reserva de ${cat}. Vamos a incorporar algunas más para que puedas ver cómo se organiza un mes con mayor actividad.`,
        },
        month: {
          body: 'Mirá qué días hay más gatos en la guardería y cuáles están más tranquilos.',
        },
        again: {
          title: `${cat} vuelve a visitarnos`,
          body: `${owner} ya tiene pensado su próximo viaje y quiere aprovechar para dejar reservadas dos noches para ${cat}. Como ya tenemos los datos de ambas, esta vez vas a poder preparar su reserva mucho más rápido. Elegí «${createStay}».`,
        },
        booked: {
          title: `Ya reservaste las dos visitas de ${cat}`,
          body: `La primera reserva sigue guardada (${firstDates}). En el calendario de este mes podés ver su nueva visita (${returnDates}).`,
        },

        problem: 'No pudimos guardar los datos. Revisalos y volvé a intentar.',
      }
    : {
        next: 'Continue',
        intro: {
          title: 'Your cattery’s calendar',
          body: 'When someone asks if you can look after their cat, you can check here to see which other cats will be with you then.\n\nEach stay appears on the calendar with the cat’s name, from the day they arrive to the day they leave.\n\nLet’s try it together.',
        },
        today: {
          title: `Today is ${today}`,
          body: 'Today is highlighted on the calendar. It helps you see which cats are already with you and who’s arriving soon.',
        },
        start: {
          title: 'Create your first stay',
          body: `We’ll use a fictional family for practice. ${scenario.families.ana.owner.fullName} is going on holiday and has asked you to look after her cat, ${cat}, for a week.\n\nFirst you’ll add the family and ${cat}, then enter the dates so the stay appears on the calendar. Choose “${createStay}” to begin.`,
        },
        first: {
          title: 'Your first booking!',
          body: `${cat} has a place on your calendar. Next time ${owner} needs you to look after her, you can find both of their records without entering their details again.`,
        },
        more: {
          title: 'A busier month',
          body: `Some cats are first-time visitors. Others already have a favorite spot. Right now, ${cat} has the only booking on your practice calendar. Let’s add a few more to see how to organize a busier month.`,
        },
        month: {
          body: 'Take a moment to see which days are busy and which are quieter.',
        },
        again: {
          title: `${cat} is coming back`,
          body: `${owner} is planning another trip and wants to book two nights for ${cat}. You already have their details, so this booking will be much quicker. Choose “${createStay}”.`,
        },
        booked: {
          title: `Both visits are booked for ${cat}`,
          body: `The first booking is still saved (${firstDates}). Look for her new visit (${returnDates}) on this month’s calendar.`,
        },

        problem: 'We couldn’t save these details. Check them and try again.',
      };
}
