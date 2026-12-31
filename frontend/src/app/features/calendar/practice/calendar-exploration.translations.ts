import type { I18nService } from '../../../core/i18n/i18n.service';
import type { CalendarPracticeScenario } from './calendar-practice-scenario';
import type { CalendarDisplayMode } from '../pages/calendar-page/calendar-display-mode';

import type { BusinessTimeService } from '../../../core/time/business-time.service';

export function explorationCopy(
  i18n: I18nService,
  scenario: CalendarPracticeScenario,
  businessTime: BusinessTimeService,
  sharedCats?: readonly { name: string }[],
) {
  const es = i18n.language() === 'es';
  const { calendar, stays } = i18n.text();
  const { ana, siblings, nube, tomas } = scenario.families;
  const luna = ana.cats[0].name,
    name = ana.owner.fullName.split(' ')[0],
    family = ana.owner.fullName;
  const names = (sharedCats ?? siblings.cats).map((cat) => cat.name);
  const pair = new Intl.ListFormat(i18n.dateLocale()).format(names);
  const guest = nube.cats[0].name,
    cancelled = tomas.cats[0].name;
  const { startAt, endAt } = scenario.returnVisit.booking;
  const date = (value: string) =>
    new Intl.DateTimeFormat(i18n.dateLocale(), {
      day: 'numeric',
      month: 'long',
      timeZone: 'UTC',
    }).format(new Date(value.slice(0, 10)));
  const clock = (value: string) => businessTime.formatLocalTime(value, i18n.dateLocale());
  const first = date(startAt),
    last = date(endAt);
  const arrival = clock(startAt),
    departure = clock(scenario.supportingVisits.sharedDeparture.booking.endAt);
  const transferDay = date(scenario.supportingVisits.withTransfer.booking.endAt);
  const view = (mode: CalendarDisplayMode) => calendar.displayModes.options[mode].label;
  const filters = calendar.filters.title,
    { cat, owner, apply, clear } = stays.filters;
  const state = stays.status.cancelled;
  return {
    next: es ? 'Continuar' : 'Continue',
    finish: es ? 'Finalizar el tutorial' : 'Finish tutorial',
    check: es
      ? {
          title: `¿Cómo quedó la reserva de ${luna}?`,
          body: `${name} pidió que cuidemos a ${luna} durante dos noches. ¿Por qué aparece su nombre en tres días? Elegí a ${luna} el ${first} para revisar la reserva.`,
        }
      : {
          title: `Let’s check ${luna}’s booking`,
          body: `${name} booked two nights for ${luna}. Why does her name appear on three days? Select ${luna} on ${first} to check her booking.`,
        },
    nights: es
      ? `${luna} llega el ${first} y se va el ${last}. Pasa dos noches con nosotros. En el calendario también aparece el día en que vienen a buscarla.`
      : `${luna} arrives on ${first} and leaves on ${last}. She stays for two nights. The calendar also shows the day her family picks her up.`,
    closeVisit: es
      ? 'Cerrá la estadía para volver al calendario.'
      : 'Close the stay to return to the calendar.',
    openDay: es
      ? {
          title: '¿Qué más tenemos previsto para ese día?',
          body: `Para ver todo lo previsto para el ${first}, elegí el número del día o cualquier espacio vacío dentro del recuadro destacado.`,
        }
      : {
          title: 'What else is happening that day?',
          body: `To see everything planned for ${first}, select the day number or any empty space inside the highlighted day.`,
        },
    detour: es
      ? 'Abriste una estadía. Cerrala para volver al día y consultar todas las reservas juntas.'
      : 'You opened a stay. Close it to go back and see all the bookings for that day together.',
    groups: {
      arrival: es
        ? `${name} va a traer a ${luna} a las ${arrival}. Junto al nombre de la gata podés consultar quién es su dueña y a qué hora la esperamos.`
        : `${name} is bringing ${luna} at ${arrival}. The entry shows her owner and when to expect her.`,
      departure: es
        ? `A las ${departure} vienen a buscar a ${pair}. Son de la misma familia y comparten una reserva.`
        : `${pair} are due to leave at ${departure}. They belong to the same family and share a booking.`,
      continuing: es
        ? `${guest} ya está en la guardería y se queda a dormir. Por eso ese día no hay un horario de entrada ni de salida para ella.`
        : `${guest} is already here and is staying overnight. There’s no arrival or departure time for her on this day.`,
    },
    shared: es
      ? `¿Cuántas noches se quedan ${pair}? Elegí sus nombres para averiguarlo.`
      : `How many nights are ${pair} staying? Select their names to find out.`,
    sharedLength: (nights: number) =>
      es
        ? `${pair} se quedan ${nights} noches. Los dos tienen las mismas fechas de ingreso y salida.`
        : `${pair} are staying for ${nights} nights. They have the same arrival and departure dates.`,
    backDay: es
      ? 'Cerrá la estadía para volver al resumen del mismo día.'
      : 'Close the stay to return to the same day’s summary.',
    closeDay: es
      ? 'Cerrá el resumen para volver al mes.'
      : 'Close the summary to return to the month.',
    standard: es
      ? `En «${view('daily-labels')}» podés seguir cada estadía por el nombre y el color que se repiten a lo largo de los días. Pero a veces necesitamos consultar otra información.`
      : `In “${view('daily-labels')}”, follow a stay by its name and color across the days. Sometimes you need a different view.`,
    chooseTotals: es
      ? `Cuando hay muchas reservas, contar los gatos uno por uno lleva tiempo. Elegí «${view('daily-counts')}».`
      : `Counting cats one by one takes time on busy days. Choose “${view('daily-counts')}”.`,
    totals: (bookings: number, count: number, arrivals: number, departures: number) =>
      es
        ? {
            title: `${bookings} reservas, ${count} gatos`,
            body: `En «${view('daily-counts')}» contamos a todos los gatos que pasan por la guardería ese día, aunque no coincidan. Las flechas muestran cuántos llegan (↓ ${arrivals}) y cuántos se van (↑ ${departures}).`,
          }
        : {
            title: `${bookings} bookings, ${count} cats`,
            body: `“${view('daily-counts')}” counts each cat here that day, even if they visit at different times. The arrows show how many arrive (↓ ${arrivals}) and leave (↑ ${departures}).`,
          },
    total: es
      ? `Elegí el total del ${first} para ver quiénes son.`
      : `Select the total for ${first} to see who they are.`,
    readTotal: es
      ? `Buscá a ${pair}. Comparten una reserva y cada uno cuenta en el total. Cuando termines, cerrá el resumen.`
      : `Find ${pair}. They share a booking and each counts towards the total. Close the summary when you’re ready.`,
    chooseMoves: es
      ? `Para coordinar horarios con las familias, elegí «${view('entry-exit-markers')}».`
      : `To coordinate times with families, choose “${view('entry-exit-markers')}”.`,
    moves: (compact: boolean) =>
      es
        ? `El azul a la izquierda indica que llega ${luna}. El naranja tostado a la derecha indica que se van ${pair}. ${compact ? `El «+1» junto a ${names[0]} representa a ${names[1]}. ` : ''}¿Y ${guest}? Sigue con nosotros. Como ese día no llega ni se va, su nombre no aparece en esta vista.`
        : `Blue on the left marks ${luna}’s arrival. Burnt orange on the right marks the departure of ${pair}. ${compact ? `The “+1” next to ${names[0]} stands for ${names[1]}. ` : ''}Where’s ${guest}? She’s staying with us, so she has no arrival or departure to show that day.`,
    transfer: es
      ? `El ${transferDay}, la familia de ${guest} nos pidió que la llevemos a casa. El auto junto a su nombre nos recuerda que hay un traslado previsto. Abrí su estadía.`
      : `On ${transferDay}, ${guest}’s family asked us to take her home. The car by her name marks a planned transfer. Open her stay.`,
    leg: es
      ? `El traslado de ${guest} está previsto para la salida. En otras estadías puede hacer falta ir a buscar al gato, llevarlo de vuelta o encargarnos de los dos viajes.`
      : `${guest} needs a ride home at the end of her stay. Other bookings may need pickup, a ride home or both.`,
    standardAgain: es
      ? `Volvé a «${view('daily-labels')}» para ver todas las estadías.`
      : `Return to “${view('daily-labels')}” to see all the stays.`,

    search: es
      ? {
          title: `Busquemos a ${luna}`,
          body: `Cuando el calendario se llena de nombres, encontrar una reserva puede llevarte un buen rato. Abrí «${filters}».`,
        }
      : {
          title: `Let’s find ${luna}`,
          body: `A busy calendar can make a booking hard to spot. Open “${filters}”.`,
        },
    cat: es
      ? `Escribí ${luna} en «${cat}» y elegí la de ${family}. También podés buscar por «${owner}» o por un período.`
      : `Type ${luna} in “${cat}” and choose the one who belongs to ${family}. You can also search by “${owner}” or date range.`,
    wrong: es
      ? `Esa es otra ${luna}. Volvé a escribir su nombre y elegí a la que pertenece a ${family}.`
      : `That’s another ${luna}. Type her name again and choose the one who belongs to ${family}.`,
    apply: es
      ? `La búsqueda está lista. Elegí «${apply}» para ver las reservas de ${luna}.`
      : `Your search is ready. Choose “${apply}” to see ${luna}’s bookings.`,
    filtered: es
      ? `Ahora ves solo las reservas de ${luna}. Las demás siguen guardadas. Podés volver a verlas cuando quieras.`
      : `You’re looking at ${luna}’s bookings. The others are still saved. You can show them again at any time.`,
    previous: es
      ? 'Retrocedé un mes para buscar su primera visita.'
      : 'Go back one month to find her first visit.',
    earlier: es
      ? 'Acá está la primera reserva que registraste. Podés recorrer los meses sin tener que repetir la búsqueda.'
      : 'Here’s the first stay you booked. You can browse other months without repeating the search.',
    following: es
      ? 'Avanzá un mes para volver a la segunda reserva.'
      : 'Go forward one month to return to the second booking.',
    criteria: es
      ? `Aunque «${filters}» esté cerrado, acá podés ver qué búsqueda está aplicada.`
      : `Even with “${filters}” closed, you can still see the active search here.`,
    open: es ? `Volvé a abrir «${filters}».` : `Open “${filters}” again.`,
    clear: es
      ? `Elegí «${clear}» para volver a ver las demás reservas. Los estados que elegiste se mantienen.`
      : `Choose “${clear}” to show the other bookings again. Your status choices will stay the same.`,
    all: es
      ? 'Volvés a ver las reservas de todas las familias.'
      : 'You can see bookings for all the families again.',
    showCancelled: es
      ? `La familia de ${cancelled} tuvo que cancelar su estadía. Para consultar la reserva que habían hecho, abrí «${filters}».`
      : `${cancelled}’s family had to cancel his stay. Open “${filters}” to find the original booking.`,
    enable: es
      ? `Marcá «${state}». Los estados cambian lo que ves en el momento, sin tener que elegir «${apply}».`
      : `Select “${state}”. Status changes take effect immediately without choosing “${apply}”.`,
    cancelled: es
      ? `¿Ves el nombre de ${cancelled} tachado? Abrí su estadía para consultar los datos de la reserva.`
      : `See the line through ${cancelled}’s name? Open his stay to check the booking.`,
    cancelledStatus: es
      ? `La reserva quedó guardada como cancelada. Ya no esperamos a ${cancelled} para esas fechas.`
      : `We’ve kept the canceled booking. ${cancelled} is no longer expected on those dates.`,
    hide: es
      ? `Desmarcá «${state}» para volver a ocultar las reservas canceladas.`
      : `Clear “${state}” to hide canceled bookings again.`,
    hidden: es
      ? `La reserva de ${cancelled} quedó oculta en el calendario.`
      : `${cancelled}’s booking is now hidden on the calendar.`,
    today: es
      ? `Para volver a la fecha actual desde cualquier mes, elegí «${calendar.navigation.today}».`
      : `Choose “${calendar.navigation.today}” to return to today from any month.`,
    here: es
      ? 'Este es el día de hoy. Así podés volver a ubicarte después de consultar otras fechas.'
      : 'Here’s today, so you can get your bearings after looking at other dates.',
    closing: es
      ? {
          title: '¡Ya conocés tu calendario!',
          body: 'Empezamos con un calendario vacío y, paso a paso, aprendiste a registrar una familia, preparar una reserva, corregir fechas y organizar el día a día de la guardería.\n\nCuando quieras repasar algo, vas a encontrar el tutorial en el menú de Ayuda. Ahora podés empezar a utilizar CatWorld por tu cuenta.',
        }
      : {
          title: 'You’re ready to use your calendar!',
          body: 'You started with an empty calendar. Now you’ve added a family, booked a stay, corrected dates and planned a day at the boarding facility.\n\nYou can take the tutorial again from Help whenever you like. You’re ready to start using CatWorld on your own.',
        },
  };
}
