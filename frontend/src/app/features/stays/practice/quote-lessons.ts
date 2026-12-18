import type { Exercise, Instruction, LessonContext } from '../../../core/practice/lesson';
import { CATS_TRANSLATIONS } from '../../../core/i18n/translations/cats.translations';
import { OWNERS_TRANSLATIONS } from '../../../core/i18n/translations/owners.translations';
import { STAYS_TRANSLATIONS } from '../../../core/i18n/translations/stays.translations';
import type { Cat } from '../../cats/models/cat.model';
import type { Owner } from '../../owners/models/owner.model';
import { STAY_QUOTE_TRANSLATIONS } from '../components/stay-quote-pricing/stay-quote.translations';
import type { Stay } from '../models/stay.model';

const OWNER = 'Eva Sosa';
const PHONE = '1100000063';
const CATS = [
  { name: 'Tilo', sex: 'MALE' },
  { name: 'Oliva', sex: 'FEMALE' },
] as const;

const quotePath = '/stays/quote';
const bookingPath = '/stays/new';
const ownerPath = '/owners/new';
const catPath = '/cats/new';

function dateOffset(date: string, days: number): string {
  const utc = new Date(date + 'T12:00:00Z');
  utc.setUTCDate(utc.getUTCDate() + days);
  return utc.toISOString().slice(0, 10);
}

function quoteRoute(ctx: LessonContext, arrival: number, departure: number): string {
  const starts = dateOffset(ctx.date, arrival);
  const ends = dateOffset(ctx.date, departure);
  const month = dateOffset(ctx.date, 2).slice(0, 7);
  const params = new URLSearchParams({
    startAt: starts + 'T10:00',
    endAt: ends + 'T10:00',
    returnUrl: '/calendar?month=' + month,
  });
  return quotePath + '?' + params;
}

function control(ctx: LessonContext, target: string, selector = 'input, select') {
  const element = ctx.find(target);
  return element?.matches(selector)
    ? (element as HTMLInputElement | HTMLSelectElement)
    : (element?.querySelector<HTMLInputElement | HTMLSelectElement>(selector) ?? null);
}

function onRoute(ctx: LessonContext, path: string): boolean {
  return ctx.url().split(/[?#]/, 1)[0] === path;
}

function matchesName(value: string | null | undefined, expected: string): boolean {
  return value?.trim().replace(/\s+/g, ' ').toLowerCase() === expected.toLowerCase();
}

/** The sample records already have a birth date and a recent vaccine history. */
function prefillCatHistory(ctx: LessonContext): boolean {
  const birth = control(ctx, 'cat-create-birth', 'input[type=date]');
  const triple = control(ctx, 'cat-create-triple-feline');
  const rabies = control(ctx, 'cat-create-rabies');
  if (!birth || !triple || !rabies) return false;

  const birthDate = dateOffset(ctx.date, -1100);
  const vaccination = dateOffset(ctx.date, -30);
  for (const [field, value] of [
    [birth, birthDate],
    [triple, vaccination],
    [rabies, vaccination],
  ] as const) {
    if (field.value === value) continue;
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
  }
  return true;
}

function quoteSteps(ctx: LessonContext): Instruction[] {
  const language = ctx.es ? 'es' : 'en';
  const say = (es: string, en: string) => (ctx.es ? es : en);
  const quote = STAY_QUOTE_TRANSLATIONS[language];
  const stay = STAYS_TRANSLATIONS[language];
  const owner = OWNERS_TRANSLATIONS[language];
  const cat = CATS_TRANSLATIONS[language];
  const arrival = dateOffset(ctx.date, 2);
  const firstDeparture = dateOffset(ctx.date, 6);
  const departure = dateOffset(ctx.date, 7);
  const localDate = (date: string) =>
    new Intl.DateTimeFormat(ctx.es ? 'es-AR' : 'en-GB', {
      dateStyle: 'medium',
      timeZone: 'UTC',
    }).format(new Date(date + 'T12:00:00Z'));
  const suggestion = () => ctx.find('quote-suggestion');
  const nights = () => suggestion()?.dataset['practiceNights'];
  const subtotal = () => suggestion()?.dataset['practiceAmount'];
  const quoteTotal = () => ctx.find('quote-final-total')?.dataset['practiceAmount'];

  function createCat({ name, sex }: (typeof CATS)[number]): Instruction[] {
    const sexLabel = sex === 'MALE' ? cat.form.male : cat.form.female;
    const selected = sex === 'MALE' ? 'seleccionado' : 'seleccionada';
    return [
      {
        body: say(
          `Elegí «${stay.create.createCat}» para registrar a ${name} desde la reserva.`,
          `Select “${stay.create.createCat}” to add ${name} from the booking.`,
        ),
        target: 'stay-create-cat',
        routes: [bookingPath, catPath],
        done: () => onRoute(ctx, catPath) && control(ctx, 'cat-create-name')?.value === '',
      },
      {
        body: say(
          `Escribí ${name} en «${cat.form.name}». La familia ya figura en el formulario. Para este ejemplo ya completamos las fechas de nacimiento y de vacunación.`,
          `Enter ${name} in “${cat.form.name}”. The family is already on the form. Birth and vaccination dates are filled in for this example.`,
        ),
        target: 'cat-create-name',
        routes: [bookingPath, catPath],
        setup: () => prefillCatHistory(ctx),
        done: () => matchesName(control(ctx, 'cat-create-name')?.value, name),
      },
      {
        body: say(
          `Elegí «${sexLabel}» en «${cat.form.sex}».`,
          `Choose “${sexLabel}” in “${cat.form.sex}”.`,
        ),
        target: 'cat-create-sex',
        done: () =>
          control(ctx, 'cat-create-sex')?.value === sex &&
          ctx.find('cat-create-owner')?.dataset['practiceValue'] === ctx.data['quoteOwner'],
      },
      {
        body: say(
          `Elegí «${cat.create.submit}». Al volver a la reserva, ${name} ya va a estar ${selected}.`,
          `Select “${cat.create.submit}”. When you return to the booking, ${name} will already be selected.`,
        ),
        target: 'cat-create-save-header',
        extra: ['cat-create-save-footer', 'cat-create-error'],
        routes: [catPath, bookingPath],
        saved: {
          method: 'POST',
          path: /^\/cats$/,
          accept: (body) => {
            const created = body as Partial<Cat> | null;
            if (
              !created?.id ||
              !matchesName(created.name, name) ||
              created.sex !== sex ||
              created.ownerId !== ctx.data['quoteOwner']
            )
              return false;
            ctx.data['quoteCat' + name] = created.id;
            return true;
          },
        },
      },
    ];
  }

  return [
    {
      title: say('¿Cuánto saldría la estadía?', 'How much would the stay cost?'),
      body: say(
        'Eva Sosa está planeando un viaje y quiere averiguar cuánto saldría alojar a sus gatos. Podés cotizar con fechas y cantidad de gatos aunque la familia todavía no esté registrada.',
        'Eva Sosa is planning a trip and would like a price for boarding her cats. You can use the dates and number of cats to prepare a quote before registering the family.',
      ),
    },
    {
      body: say(
        `Eva viajaría el ${localDate(arrival)}. Elegí ese día en «${quote.startDate}» y conservá las 10:00.`,
        `Eva would leave on ${localDate(arrival)}. Choose that day in “${quote.startDate}” and keep 10:00.`,
      ),
      target: 'quote-arrival',
      done: () =>
        control(ctx, 'quote-arrival', 'input[type=date]')?.value === arrival &&
        control(ctx, 'quote-arrival', 'input[type=time]')?.value === '10:00' &&
        nights() === '3',
    },
    {
      body: say(
        `Elegí el ${localDate(firstDeparture)} en «${quote.endDate}», a las 10:00. Primero veamos cuánto costarían cuatro noches para un gato.`,
        `Set “${quote.endDate}” to ${localDate(firstDeparture)} at 10:00. Let’s see what four nights would cost for one cat.`,
      ),
      target: 'quote-departure',
      done: () => {
        const amount = subtotal();
        if (
          control(ctx, 'quote-departure', 'input[type=date]')?.value !== firstDeparture ||
          control(ctx, 'quote-departure', 'input[type=time]')?.value !== '10:00' ||
          nights() !== '4' ||
          !amount
        )
          return false;
        ctx.data['quoteOneCat'] = amount;
        return true;
      },
    },
    {
      body: say(
        `El «${quote.suggestion}» se calcula con las noches y la tarifa del período. Todavía podés comparar fechas y cambiar la cantidad de gatos.`,
        `“${quote.suggestion}” uses the number of nights and the rate for that period. You can still compare dates and change the number of cats.`,
      ),
      target: 'quote-suggestion',
    },
    {
      body: say(
        `Eva viene con Tilo y Oliva. Cambiá «${quote.catCount}» a 2.`,
        `Eva is bringing Tilo and Oliva. Set “${quote.catCount}” to 2.`,
      ),
      target: 'quote-cat-count',
      done: () =>
        Number(control(ctx, 'quote-cat-count')?.value) === 2 &&
        !!subtotal() &&
        subtotal() !== ctx.data['quoteOneCat'],
    },
    {
      body: say(
        `Eva podría volver un día más tarde. Probá el ${localDate(departure)} en «${quote.endDate}» para ver cuánto costarían cinco noches.`,
        `Eva might be away one more day. Try ${localDate(departure)} in “${quote.endDate}” to see what five nights would cost.`,
      ),
      target: 'quote-departure',
      done: () =>
        control(ctx, 'quote-departure', 'input[type=date]')?.value === departure &&
        control(ctx, 'quote-departure', 'input[type=time]')?.value === '10:00' &&
        nights() === '5',
    },
    {
      title: say('Traslado y piedritas', 'Transfer and litter'),
      body: say(
        'Eva prefiere las cinco noches. Nos pide que busquemos a los gatos y quiere usar las piedritas de la guardería. El alojamiento y cada servicio aparecen por separado en la cotización.',
        'Eva prefers five nights. She wants us to pick up her cats and supply their litter. The quote shows accommodation and each extra separately.',
      ),
      target: 'quote-suggestion',
    },
    {
      body: say(
        `Marcá «${stay.pricing.arrivalTransfer}» para sumar el viaje hacia la guardería.`,
        `Tick “${stay.pricing.arrivalTransfer}” to add the trip to the boarding facility.`,
      ),
      target: 'quote-arrival-transfer',
      done: () =>
        !!ctx.find('quote-arrival-transfer')?.querySelector<HTMLInputElement>('input')?.checked,
    },
    {
      body: say(
        `En «${quote.litter}», elegí «${quote.litterEstimate}».`,
        `Under “${quote.litter}”, select “${quote.litterEstimate}”.`,
      ),
      target: 'quote-litter',
      done: () =>
        control(ctx, 'quote-litter')?.value === 'ESTIMATE_PENDING' &&
        !!ctx.find('quote-include-estimate'),
    },
    {
      body: say(
        `Ingresá 4 en «${quote.litterQuantity}». CatWorld calcula el importe con el precio por kilo.`,
        `Enter 4 in “${quote.litterQuantity}”. CatWorld uses the price per kilogram to estimate the cost.`,
      ),
      target: 'quote-litter-quantity',
      done: () => ctx.find('quote-include-estimate')?.dataset['practiceQuantity'] === '4',
    },
    {
      body: say(
        `Elegí «${quote.litterAcceptEstimate}» para sumar ese importe al presupuesto.`,
        `Select “${quote.litterAcceptEstimate}” to add the estimate to the quote.`,
      ),
      target: 'quote-include-estimate',
      done: () => !!ctx.find('quote-included-estimate') && !!quoteTotal(),
    },
    {
      body: say(
        `Abrí «${quote.breakdown}» para ver las cinco noches, el traslado y las piedritas.`,
        `Open “${quote.breakdown}” to see the five nights, transfer and litter.`,
      ),
      target: 'quote-show-breakdown',
      done: () => !!ctx.find('quote-breakdown'),
    },
    {
      title: say('Qué incluye el presupuesto', 'What’s included in the quote'),
      body: say(
        'Acá podés ver cuánto cuesta cada parte y explicárselo a Eva. Las cinco noches se calculan con la tarifa para dos gatos.',
        'Here you can see the cost of each part so you can explain it to Eva. The five nights use the rate for two cats.',
      ),
      target: 'quote-breakdown',
    },
    {
      body: say(
        `Elegí «${quote.rounding}» para ver los importes que podés ofrecerle a Eva.`,
        `Select “${quote.rounding}” to see the amounts you can offer Eva.`,
      ),
      target: 'quote-open-rounding',
      done: () => !!ctx.find('quote-rounding-options'),
    },
    {
      body: say(
        `Podés ofrecerle uno de los importes redondeados o elegir «${quote.exactTotal}». El precio final refleja tu decisión.`,
        `Offer one of the rounded totals or select “${quote.exactTotal}”. The final price reflects your choice.`,
      ),
      target: 'quote-rounding-options',
      done: () => {
        const total = quoteTotal();
        if (!total || ctx.find('quote-rounding-options')) return false;
        ctx.data['quoteFinalAmount'] = total;
        return true;
      },
    },
    {
      title: say('Del presupuesto a la reserva', 'From quote to booking'),
      body: say(
        'Eva aceptó el precio final. Ahora podemos usar los datos del presupuesto para hacer la reserva.',
        'Eva accepted the final price. We can now use the quote details to book her cats in.',
      ),
      target: 'quote-final-total',
    },
    {
      body: say(
        `Elegí «${quote.book}». Vas a encontrar las fechas, el precio y los servicios que preparaste.`,
        `Select “${quote.book}”. The dates, price and extras will carry across.`,
      ),
      target: 'quote-book',
      routes: [quotePath, bookingPath],
      done: () =>
        onRoute(ctx, bookingPath) &&
        !!ctx.find('quote-carried-cat-count') &&
        control(ctx, 'stay-create-dates', 'input[name=startAt]')?.value === arrival + 'T10:00' &&
        control(ctx, 'stay-create-dates', 'input[name=endAt]')?.value === departure + 'T10:00' &&
        control(ctx, 'agreement-amount')?.value === ctx.data['quoteFinalAmount'],
    },
    {
      body: say(
        `Como es su primera visita, elegí «${stay.create.createOwner}» para registrar a Eva desde acá.`,
        `It’s her first visit. Select “${stay.create.createOwner}” to register Eva from here.`,
      ),
      target: 'stay-create-owner',
      routes: [bookingPath, ownerPath],
      done: () => onRoute(ctx, ownerPath) && !!ctx.find('owner-create-name'),
    },
    {
      body: say(
        `Escribí ${OWNER} en «${owner.form.fullName}».`,
        `Enter ${OWNER} in “${owner.form.fullName}”.`,
      ),
      target: 'owner-create-name',
      routes: [bookingPath, ownerPath],
      done: () => matchesName(control(ctx, 'owner-create-name')?.value, OWNER),
    },
    {
      body: say(
        `Para esta práctica, usá ${PHONE} en «${owner.form.primaryPhone}».`,
        `For this practice booking, use ${PHONE} in “${owner.form.primaryPhone}”.`,
      ),
      target: 'owner-create-phone',
      done: () => control(ctx, 'owner-create-phone')?.value.trim() === PHONE,
    },
    {
      body: say(
        `Elegí «${owner.create.submit}» para guardar a Eva y volver al borrador de la reserva.`,
        `Select “${owner.create.submit}” to save Eva’s details and return to the booking draft.`,
      ),
      target: 'owner-create-save-header',
      extra: ['owner-create-save-footer', 'owner-create-error'],
      routes: [ownerPath, bookingPath],
      saved: {
        method: 'POST',
        path: /^\/owners$/,
        accept: (body) => {
          const created = body as Partial<Owner> | null;
          if (!created?.id || !matchesName(created.fullName, OWNER)) return false;
          ctx.data['quoteOwner'] = created.id;
          return true;
        },
      },
    },
    ...CATS.flatMap(createCat),
    {
      title: say('La reserva conserva el precio acordado', 'The booking keeps the agreed price'),
      body: say(
        'Los dos gatos ya están incluidos. Al volver de sus fichas, las fechas y el precio final siguen listos para guardar.',
        'Both cats are included. When you return from their profiles, the dates and the final price are still ready to save.',
      ),
      target: 'agreement-amount',
      routes: [catPath, bookingPath],
      setup: () =>
        onRoute(ctx, bookingPath) &&
        control(ctx, 'agreement-amount')?.value === ctx.data['quoteFinalAmount'] &&
        CATS.every(({ name }) => !!ctx.find('stay-cat-selected-' + ctx.data['quoteCat' + name])),
    },
    {
      body: say(
        `Elegí «${stay.create.submit}» para registrar la reserva con el precio acordado.`,
        `Select “${stay.create.submit}” to save the booking with the agreed price.`,
      ),
      target: 'stay-create-save-header',
      extra: ['stay-create-save-footer', 'stay-create-error'],
      routes: [bookingPath, '/calendar'],
      saved: {
        method: 'POST',
        path: /^\/stays$/,
        accept: (body) => {
          const saved = body as Partial<Stay> | null;
          return Boolean(
            saved?.stayId &&
            saved.ownerId === ctx.data['quoteOwner'] &&
            saved.catIds?.length === CATS.length &&
            CATS.every(({ name }) => saved.catIds?.includes(ctx.data['quoteCat' + name])) &&
            saved.startAt?.slice(0, 16) === arrival + 'T10:00' &&
            saved.endAt?.slice(0, 16) === departure + 'T10:00' &&
            saved.agreedAmount === ctx.data['quoteFinalAmount'] &&
            saved.quotePricing?.arrivalTransferRequired &&
            saved.quotePricing.litterMode === 'ESTIMATE_ACCEPTED',
          );
        },
      },
    },
    {
      title: say('Tilo y Oliva ya tienen su reserva', 'Tilo and Oliva are booked in'),
      body: say(
        'Ahora podés volver a consultar el precio, los extras y las fechas desde el detalle de la estadía.',
        'You can come back to the stay details to see the price, extras and dates.',
      ),
      routes: [bookingPath, '/calendar'],
      setup: () => onRoute(ctx, '/calendar'),
      animation: 'success',
    },
  ];
}

const quoteAndBook: Exercise = {
  id: 'quote-and-book',
  section: 'quote',
  episode: 'quote-and-book',
  route: (ctx) => quoteRoute(ctx, 1, 5),
  title: { es: 'Cotizar y convertir en reserva', en: 'Quote and book a stay' },
  steps: quoteSteps,
};

const adjustQuote: Exercise = {
  id: 'adjust-price',
  section: 'quote',
  episode: 'adjust-price',
  drill: 'task:adjust-price',
  optional: true,
  route: (ctx) => quoteRoute(ctx, 2, 6),
  title: { es: 'Ajustar un presupuesto', en: 'Adjust a quote' },
  steps: (ctx) => {
    const quote = STAY_QUOTE_TRANSLATIONS[ctx.es ? 'es' : 'en'];
    const price = new Intl.NumberFormat(ctx.es ? 'es-AR' : 'en-GB').format(78000);
    const total = () => ctx.find('quote-final-total');
    return [
      {
        title: adjustQuote.title[ctx.es ? 'es' : 'en'],
        body: ctx.es
          ? `Una familia consulta por cuatro noches y le ofrecés un descuento. Elegí «${quote.customTotal}» para revisar el precio final.`
          : `A family asks about a four-night stay and you offer a discount. Select “${quote.customTotal}” to revise the final price.`,
        target: 'quote-custom-total',
        done: () => !!ctx.find('quote-manual-total'),
      },
      {
        body: ctx.es
          ? `Escribí ${price} en «${quote.manualTotal}» en pesos enteros. Podés ingresarlo sin separadores (78000).`
          : `Enter ${price} in “${quote.manualTotal}” in whole pesos. You can type it without separators (78000).`,
        target: 'quote-manual-total',
        done: () => total()?.dataset['practiceAmount'] === '78000' && !!ctx.find('quote-reason'),
      },
      {
        body: ctx.es
          ? `Elegí «${quote.reasons.discount}» en «${quote.adjustmentReason}» para dejar claro por qué cambió el precio.`
          : `Choose “${quote.reasons.discount}” in “${quote.adjustmentReason}” to show why the price changed.`,
        target: 'quote-reason',
        done: () =>
          control(ctx, 'quote-reason')?.value === 'discount' &&
          total()?.dataset['practiceAmount'] === '78000',
      },
      {
        body: ctx.es
          ? 'El presupuesto muestra el ajuste y el precio final. Si la familia acepta, podés llevarlo a una reserva.'
          : 'The quote shows the adjustment and the final price. If the family accepts it, you can carry it into a booking.',
        target: 'quote-final-total',
      },
    ];
  },
};

export const quoteLessons: Exercise[] = [quoteAndBook, adjustQuote];
