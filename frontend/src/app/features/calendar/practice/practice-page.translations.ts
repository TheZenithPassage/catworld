import type { CalendarPracticeScenario } from './calendar-practice-scenario';
import type { AppLanguage } from '../../../core/i18n/app-language';

export function practiceCopy(
  language: AppLanguage,
  scenario: CalendarPracticeScenario,
  createStay: string,
) {
  const cat = scenario.families.ana.cats[0].name;
  const owner = scenario.families.ana.owner.fullName.split(' ')[0];
  return language === 'es'
    ? {
        next: 'Continuar',
        intro: {
          title: 'El calendario de la guardería',
          body: 'Desde acá podés consultar qué gatos vamos a recibir, cuáles se quedan con nosotros y cuándo vienen a buscarlos.',
        },
        stay: {
          title: 'Tu guardería, de un vistazo',
          body: 'Cuando una familia te pide que cuides a su gato, podés registrar su visita en CatWorld. A esa visita la llamamos estadía.\n\nEn el calendario vas a encontrar el nombre de cada gato durante los días que se queda con vos.',
        },
        today: {
          title: '¿Dónde estamos hoy?',
          body: 'Fijate en el día que aparece resaltado. Es la fecha de hoy. Te va a servir de referencia para reconocer las próximas llegadas y las estadías que ya están en curso.',
        },
        start: {
          title: 'Una guardería que empieza a cobrar vida',
          body: `${owner} se va de vacaciones y necesita que cuides a ${cat}, su gata, durante una semana. Para reservarle un lugar, elegí «${createStay}».`,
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
          body: `La primera reserva sigue intacta. Esta vez recuperaste los datos de ${owner} y de ${cat}, y corregiste el mes sin tener que empezar de nuevo.`,
        },

        problem: 'No pudimos guardar los datos. Revisalos y volvé a intentar.',
      }
    : {
        next: 'Continue',
        intro: {
          title: 'Your boarding calendar',
          body: 'See which cats are arriving, who is staying with you and when each family is coming to pick them up.',
        },
        stay: {
          title: 'Your cattery at a glance',
          body: 'When a family asks you to look after their cat, you can record the visit in CatWorld. We call each visit a stay.\n\nYou’ll see the cat’s name on the calendar for each day they spend with you.',
        },
        today: {
          title: 'Where are we today?',
          body: 'The highlighted date is today. Use it as a reference to see which cats are already with you and who’s arriving soon.',
        },
        start: {
          title: 'Your first guest',
          body: `${owner} is going on vacation and needs you to look after her cat, ${cat}, for a week. Choose “${createStay}” to reserve a place for her.`,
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
          body: `The first booking is still intact. You found ${owner} and ${cat} and corrected the month without starting over.`,
        },

        problem: 'We couldn’t save these details. Check them and try again.',
      };
}
