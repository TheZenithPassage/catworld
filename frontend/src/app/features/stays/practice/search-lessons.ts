import { ENTITY_DETAIL_TRANSLATIONS } from '../../../core/i18n/translations/entity-detail.translations';
import { STAYS_TRANSLATIONS } from '../../../core/i18n/translations/stays.translations';
import type { Exercise, LessonContext } from '../../../core/practice/lesson';
import { STAY_BOOKING_TRANSLATIONS } from '../models/stay-booking.translations';
import type { Stay } from '../models/stay.model';

function dayAfter(date: string): string {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + 1);
  return day.toISOString().slice(0, 10);
}

function displayDate(date: string, es: boolean): string {
  return new Intl.DateTimeFormat(es ? 'es-AR' : 'en', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`));
}

function displayTime(dateTime: string, es: boolean): string {
  return new Intl.DateTimeFormat(es ? 'es-AR' : 'en', {
    hour: 'numeric',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'UTC',
  }).format(new Date(dateTime + 'Z'));
}

function searchParams(ctx: LessonContext): URLSearchParams {
  return new URLSearchParams(ctx.url().split('?')[1]);
}

function validDateInput(ctx: LessonContext, name: string, expected: string): boolean {
  const input = ctx.find(name)?.querySelector('input');
  return !!input?.validity.valid && input.value === expected;
}

export const searchLessons: Exercise[] = [
  {
    id: 'find-stay',
    section: 'stays',
    episode: 'find-stay',
    navigate: true,
    title: { es: 'Encontrá una reserva', en: 'Find a booking' },
    route: () => '/stays',
    steps: (ctx) => {
      const { es, data } = ctx;
      const { catName, catId, ownerName, stayId, cancelledStayId, arrivalDate } = data;
      const { filters, status } = STAYS_TRANSLATIONS[es ? 'es' : 'en'];
      const dateFrom = dayAfter(arrivalDate);
      const dateTo = dayAfter(dateFrom);
      const stayResult = `stay-result-${stayId}`;
      const cancelledResult = `stay-result-${cancelledStayId}`;
      const coversPeriod = 'RANGE_WITHIN_STAY';
      const periodFilters = ['stay-date-from', 'stay-date-to', 'stay-date-match-mode'];
      return [
        {
          target: 'stay-cat-filter',
          body: es
            ? `En Estadías podés buscar una reserva por gato o por dueño. Escribí ${catName} en «${filters.cat}» y elegí la gata de ${ownerName}.`
            : `In Stays, you can find a booking by cat or owner. Type ${catName} in “${filters.cat}” and choose ${ownerName}’s cat.`,
          done: () => ctx.find('stay-cat-filter')?.getAttribute('data-practice-cat-id') === catId,
        },
        {
          target: 'stay-apply-filters',
          context: ['stay-cat-filter'],
          body: es
            ? `Usá «${filters.apply}» para ver las estadías de ${catName}.`
            : `Use “${filters.apply}” to see ${catName}’s stays.`,
          done: () => searchParams(ctx).get('catId') === catId && !!ctx.find(stayResult),
        },
        {
          target: stayResult,
          context: ['stay-cat-filter'],
          body: es
            ? `La búsqueda quedó aplicada a ${catName}, la gata de ${ownerName}. En su reserva podés ver cuándo llega, cuándo se va y en qué estado está.`
            : `The search is now for ${ownerName}’s cat, ${catName}. Her booking shows when she arrives, when she leaves and the booking status.`,
        },
        {
          target: 'stay-status-cancelled',
          context: ['stay-cat-filter'],
          body: es
            ? `También podés consultar reservas pasadas o canceladas. Activá «${status.cancelled}» para mostrar la visita que se canceló. El estado se aplica en el momento.`
            : `You can also look up past or canceled bookings. Turn on “${status.cancelled}” to see the canceled visit. The status filter applies immediately.`,
          done: () => !!ctx.find(cancelledResult),
        },
        {
          target: cancelledResult,
          context: ['stay-status-cancelled', 'stay-cat-filter'],
          body: es
            ? `Acá está la reserva cancelada de ${catName}. La familia puede volver a reservar y cada visita conserva su propio estado.`
            : `Here’s ${catName}’s canceled booking. Her family can book again, and each visit keeps its own status.`,
        },
        {
          target: 'stay-date-from',
          body: es
            ? `Ahora buscá la reserva en la que ${catName} va a estar con nosotros durante dos días seguidos. En «${filters.dateFrom}», ingresá el ${displayDate(dateFrom, es)}.`
            : `Now look for the booking where ${catName} will be with us for two days in a row. In “${filters.dateFrom},” enter ${displayDate(dateFrom, es)}.`,
          done: () => validDateInput(ctx, 'stay-date-from', dateFrom),
        },
        {
          target: 'stay-date-to',
          context: ['stay-date-from'],
          body: es
            ? `En «${filters.dateTo}», ingresá el ${displayDate(dateTo, es)}.`
            : `In “${filters.dateTo},” enter ${displayDate(dateTo, es)}.`,
          done: () => validDateInput(ctx, 'stay-date-to', dateTo),
        },
        {
          target: 'stay-date-match-mode',
          context: ['stay-date-from', 'stay-date-to'],
          body: es
            ? `En «${filters.dateMatchMode}», elegí «${filters.dateModes[coversPeriod]}». Buscamos una estadía que incluya los dos días, aunque empiece antes o termine después.`
            : `Under “${filters.dateMatchMode},” choose “${filters.dateModes[coversPeriod]}.” We’re looking for a stay that includes both days, even if it starts earlier or ends later.`,
          done: () =>
            ctx.find('stay-date-match-mode')?.getAttribute('data-practice-date-mode') ===
            coversPeriod,
        },
        {
          target: 'stay-apply-filters',
          context: periodFilters,
          body: es
            ? `Elegí «${filters.apply}» para buscar con ese período.`
            : `Choose “${filters.apply}” to search using those dates.`,
          done: () => {
            const params = searchParams(ctx);
            return (
              params.get('dateFrom') === dateFrom &&
              params.get('dateTo') === dateTo &&
              params.get('dateMatchMode') === coversPeriod &&
              !!ctx.find(stayResult) &&
              !ctx.find(cancelledResult)
            );
          },
        },
        {
          target: stayResult,
          context: periodFilters,
          body: es
            ? `Compará las fechas de la reserva de ${catName} con el período del ${displayDate(dateFrom, es)} al ${displayDate(dateTo, es)}. La reserva aparece porque abarca todo ese período.`
            : `Compare the dates on ${catName}’s booking with the period from ${displayDate(dateFrom, es)} to ${displayDate(dateTo, es)}. The booking appears because it covers that whole period.`,
        },
      ];
    },
  },
  {
    id: 'extend-stay',
    section: 'stays',
    episode: 'extend-stay',
    drill: 'task:extend-stay',
    navigate: true,
    title: { es: 'Extendé una estadía', en: 'Extend a stay' },
    route: (ctx) => {
      const catId = ctx.data['catId'];
      const url = ctx.url();
      return url.startsWith('/stays?') && searchParams(ctx).get('catId') === catId
        ? url
        : `/stays?catId=${encodeURIComponent(catId)}`;
    },
    steps: (ctx) => {
      const { data, es } = ctx;
      const { catName, ownerName, stayId, departureDate } = data;
      const language = es ? 'es' : 'en';
      const { actions, save } = ENTITY_DETAIL_TRANSLATIONS[language];
      const { detail, edit } = STAYS_TRANSLATIONS[language];
      const { checkNewPrice } = STAY_BOOKING_TRANSLATIONS[language];
      const newDeparture = dayAfter(departureDate);
      const expectedEnd = `${newDeparture}T${data['departureTime']}`;
      const departureTime = displayTime(expectedEnd, es);
      const openDetail = () =>
        document.querySelector<HTMLElement>(`[data-practice-stay-dialog="${CSS.escape(stayId)}"]`);
      const scheduledDeparture = () => {
        const field = ctx.find('stay-scheduled-departure');
        return field?.querySelector('time')?.dateTime.slice(0, 16) === expectedEnd ? field : null;
      };
      const revisedSuggestion = () => {
        const field = ctx.find('stay-revised-suggestion');
        return field?.dataset['practiceAmount'] ? field : null;
      };
      return [
        {
          target: `stay-result-${stayId}`,
          body: es
            ? `${ownerName} necesita que cuidemos a ${catName} una noche más. Abrí su reserva.`
            : `${ownerName} needs us to look after ${catName} for one more night. Open her booking.`,
          done: () => !!openDetail(),
        },
        {
          target: () =>
            ctx.find('stay-edit-header') ?? ctx.find('stay-actions-menu') ?? ctx.find('stay-edit'),
          extra: ['stay-edit', 'stay-edit-menu-item'],
          context: ['stay-scheduled-departure'],
          body: es
            ? `Elegí «${detail.edit}» en el detalle de la estadía. En una pantalla chica también lo encontrás en «${actions}».`
            : `Choose “${detail.edit}” in the stay details. On a small screen, you can also find it under “${actions}.”`,
          done: () => !!ctx.find('stay-edit-departure'),
        },
        {
          target: 'stay-edit-departure',
          context: ['stay-edit-identity'],
          body: es
            ? `En «${edit.endDateTime}», pasá la salida al ${displayDate(newDeparture, es)}. Conservá el horario de las ${departureTime}.`
            : `In “${edit.endDateTime},” move the departure to ${displayDate(newDeparture, es)}. Keep the time at ${departureTime}.`,
          done: () => validDateInput(ctx, 'stay-edit-departure', expectedEnd),
        },
        {
          target: 'stay-check-new-price',
          context: ['stay-edit-departure', 'stay-edit-price-pending'],
          body: es
            ? `Una noche más cambia el precio sugerido. Elegí «${checkNewPrice}» para revisar cuánto costaría la estadía con las nuevas fechas.`
            : `One more night changes the suggested price. Choose “${checkNewPrice}” to see what the stay would cost with the new dates.`,
          done: () => !!revisedSuggestion(),
        },
        {
          target: revisedSuggestion,
          context: ['stay-edit-departure', 'stay-edit-price-pending'],
          body: es
            ? `Este es el precio sugerido con una noche más para ${catName}. El precio sigue pendiente. Podés guardar la nueva fecha y acordar el importe con la familia más adelante.`
            : `This is the suggested price with one more night for ${catName}. The price is still pending. You can save the new date and agree on the amount with the family later.`,
        },
        {
          target: () => ctx.find('stay-save-header') ?? ctx.find('stay-save'),
          extra: ['stay-save', 'stay-edit-error'],
          context: ['stay-edit-departure'],
          body: es
            ? `Elegí «${save}» o «${edit.submit}» para confirmar la nueva fecha de salida.`
            : `Choose “${save}” or “${edit.submit}” to confirm the new departure date.`,
          saved: {
            method: 'PUT',
            path: new RegExp(`^/stays/${stayId}$`),
            accept: (body) => {
              const stay = body as Partial<Stay> | null;
              return stay?.stayId === stayId && stay?.endAt?.slice(0, 16) === expectedEnd;
            },
          },
        },
        {
          target: () =>
            scheduledDeparture() &&
            openDetail()?.querySelector<HTMLElement>('[data-practice-close]'),
          context: [scheduledDeparture, 'stay-nights'],
          body: es
            ? `${catName} se queda una noche más. Revisá que la salida figure el ${displayDate(newDeparture, es)} a las ${departureTime}. Después, cerrá el detalle para volver a la búsqueda.`
            : `${catName} is staying one more night. Check that the departure now shows ${displayDate(newDeparture, es)} at ${departureTime}. Then close the details to return to your search.`,
          done: () => !openDetail(),
        },
      ];
    },
  },
];
