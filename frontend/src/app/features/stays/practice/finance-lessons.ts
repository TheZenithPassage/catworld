import { APP_LANGUAGES } from '../../../core/i18n/app-language';
import { MONTHLY_PAYMENTS_TRANSLATIONS } from '../../../core/i18n/translations/monthly-payments.translations';
import { SENSITIVE_ACTIVITY_TRANSLATIONS } from '../../../core/i18n/translations/sensitive-activity.translations';
import { STAYS_TRANSLATIONS } from '../../../core/i18n/translations/stays.translations';
import type { Exercise, Instruction, LessonContext } from '../../../core/practice/lesson';
import { STAY_BOOKING_TRANSLATIONS } from '../models/stay-booking.translations';
import type { Stay } from '../models/stay.model';
import { formatPesos, sameWholeMoney } from '../utils/stay-money.util';

const summary = 'stay-payment-summary';
const pricingRoute = ({ data }: LessonContext) => `/stays/${data['stayId']}/pricing`;
const language = (ctx: LessonContext) => (ctx.es ? 'es' : 'en');
const locale = (ctx: LessonContext) => APP_LANGUAGES[language(ctx)].formattingLocale;
const amount = (ctx: LessonContext, value: string) => formatPesos(value, locale(ctx));

function paymentInstructions(ctx: LessonContext, deposit: boolean): Instruction[] {
  const { data, date, es, find } = ctx;
  const { ownerName, catName } = data;
  const copy = STAYS_TRANSLATIONS[language(ctx)].payments;
  const expectedAmount = data[deposit ? 'depositAmount' : 'remainingAmount'];
  const expectedTotal = data[deposit ? 'depositAmount' : 'agreedAmount'];
  const shownAmount = amount(ctx, expectedAmount);
  const paymentDate = new Intl.DateTimeFormat(locale(ctx), {
    dateStyle: 'long',
    timeZone: 'UTC',
  }).format(new Date(date + 'T00:00:00Z'));
  const recorded = () =>
    sameWholeMoney(find(summary)?.dataset['practicePaid'] ?? '', expectedTotal);

  return [
    {
      title: deposit
        ? es
          ? 'Una seña con el precio pendiente'
          : 'A deposit while the price is pending'
        : es
          ? 'Cobrar lo que queda'
          : 'Collect the remaining balance',
      body: deposit
        ? es
          ? `${ownerName} ya te entregó ${shownAmount} de seña para la estadía de ${catName}. Podés registrar ese cobro mientras definís el precio de la visita.`
          : `${ownerName} has paid you a ${shownAmount} deposit for ${catName}’s stay. You can record the payment while you work out the price of the visit.`
        : es
          ? `${ownerName} acaba de pagar los ${shownAmount} que faltaban. Acá podés ver el precio acordado y el saldo que tenía antes de este cobro.`
          : `${ownerName} has just paid the remaining ${shownAmount}. Here you can see the agreed price and the balance that was due before this payment.`,
      target: summary,
      skipIf: recorded,
    },
    {
      body: es
        ? `Abrí «${copy.register}» para dejar constancia del cobro en la estadía de ${catName}.`
        : `Open “${copy.register}” to record the payment on ${catName}’s stay.`,
      target: 'register-payment',
      done: () => Boolean(find('payment-context')),
      skipIf: recorded,
    },
    {
      body: es
        ? `Comprobá que figuren ${ownerName} y ${catName}. Escribí ${expectedAmount} en «${copy.amount}».`
        : `Check that ${ownerName} and ${catName} are shown. Enter ${expectedAmount} in “${copy.amount}”.`,
      target: 'payment-amount',
      extra: ['payment-context'],
      done: () =>
        sameWholeMoney(find('payment-amount')?.querySelector('input')?.value ?? '', expectedAmount),
      skipIf: recorded,
    },
    {
      body: es
        ? `Elegí el ${paymentDate} en «${copy.paymentDate}». Esta es la fecha en que recibiste el dinero.`
        : `Choose ${paymentDate} in “${copy.paymentDate}”. This is when you received the money.`,
      target: 'payment-date',
      done: () => find('payment-date')?.querySelector('input')?.value === date,
      skipIf: recorded,
    },
    {
      body: es
        ? `Confirmá con «${copy.dialogTitles.register}» para guardar este pago de ${shownAmount}.`
        : `Select “${copy.dialogTitles.register}” to save this ${shownAmount} payment.`,
      target: 'submit-payment',
      extra: ['payment-form-error'],
      saved: {
        method: 'POST',
        path: new RegExp(`^/stays/${data['stayId']}/payments$`),
        accept: (body) => {
          const stay = body as Partial<Stay> | null;
          return (
            sameWholeMoney(stay?.totalPaid ?? '', expectedTotal) &&
            Boolean(
              stay?.payments?.some(
                (payment) =>
                  payment.state === 'ACTIVE' &&
                  sameWholeMoney(payment.amount, expectedAmount) &&
                  payment.paymentDate === date,
              ),
            )
          );
        },
      },
      skipIf: recorded,
    },
    {
      body: deposit
        ? es
          ? 'La seña ya figura en el total pagado. El saldo se podrá calcular cuando se acuerde el precio.'
          : 'The deposit now appears in the total paid. The balance will be available once the price is agreed.'
        : es
          ? `El total pagado coincide con el precio acordado. La visita de ${catName} quedó saldada.`
          : `The total paid now matches the agreed price. ${catName}’s stay is paid in full.`,
      target: () => (recorded() && !find('payment-context') ? find(summary) : null),
    },
  ];
}

export const financeLessons: Exercise[] = [
  {
    id: 'record-deposit',
    section: 'pricing',
    episode: 'deposit-with-price-pending',
    scenario: 'finance',
    route: pricingRoute,
    title: { es: 'Registrar una seña', en: 'Record a deposit' },
    steps: (ctx) => paymentInstructions(ctx, true),
  },
  {
    id: 'confirm-first-agreement',
    section: 'pricing',
    episode: 'first-price-agreement',
    scenario: 'deposit',
    adminOnly: true,
    route: pricingRoute,
    title: { es: 'Acordar el primer precio', en: 'Agree the first price' },
    steps: (ctx) => {
      const { data, es, find } = ctx;
      const { ownerName } = data;
      const copy = STAYS_TRANSLATIONS[language(ctx)].pricing;
      const expected = data['agreedAmount'];
      const specialPrice = STAY_BOOKING_TRANSLATIONS[language(ctx)].SPECIAL_PRICE;
      const agreed = () => sameWholeMoney(find(summary)?.dataset['practicePrice'] ?? '', expected);
      return [
        {
          title: es ? 'El primer precio acordado' : 'The first agreed price',
          body: es
            ? `Ya acordaste con ${ownerName} un precio de ${amount(ctx, expected)} por la visita. Abrí «${copy.confirmPendingPrice}» para registrarlo.`
            : `You and ${ownerName} have agreed on ${amount(ctx, expected)} for the visit. Open “${copy.confirmPendingPrice}” to record it.`,
          target: 'confirm-first-price',
          done: () => Boolean(find('agreement-amount')),
          skipIf: agreed,
        },
        {
          body: es
            ? `CatWorld te muestra un precio sugerido según las noches y la tarifa. Escribí ${expected} en «${copy.finalPrice}» para reflejar lo que acordaron.`
            : `CatWorld suggests a price using the nights and the rate. Enter ${expected} in “${copy.finalPrice}” to record what you agreed.`,
          target: 'agreement-amount',
          done: () =>
            sameWholeMoney(find('agreement-amount')?.querySelector('input')?.value ?? '', expected),
          skipIf: agreed,
        },
        {
          body: es
            ? `El precio final es distinto del sugerido. Elegí «${specialPrice}» en «${copy.reason}» para dejar constancia del acuerdo.`
            : `The final price differs from the suggestion. Choose “${specialPrice}” under “${copy.reason}” to explain the agreement.`,
          target: 'agreement-reason',
          done: () =>
            find('agreement-reason')
              ?.querySelector('mat-select')
              ?.getAttribute('data-practice-value') === 'SPECIAL_PRICE',
          skipIf: agreed,
        },
        {
          body: es
            ? `Usá «${copy.confirmPendingPrice}» para guardar el precio acordado.`
            : `Select “${copy.confirmPendingPrice}” to save the agreed price.`,
          target: 'submit-first-price',
          extra: ['agreement-form-error'],
          saved: {
            method: 'PATCH',
            path: new RegExp(`^/stays/${data['stayId']}/first-price$`),
            accept: (body) => {
              const stay = body as Partial<Stay> | null;
              return (
                stay?.pricePending === false &&
                sameWholeMoney(stay.agreedAmount ?? '', expected) &&
                sameWholeMoney(stay.totalPaid ?? '', data['depositAmount'])
              );
            },
          },
          skipIf: agreed,
        },
        {
          body: es
            ? `CatWorld descontó la seña del precio acordado. Ahora quedan ${amount(ctx, data['remainingAmount'])} por cobrar.`
            : `CatWorld deducted the deposit from the agreed price. There is ${amount(ctx, data['remainingAmount'])} left to collect.`,
          target: () => (agreed() && !find('agreement-amount') ? find(summary) : null),
        },
      ];
    },
  },
  {
    id: 'collect-balance',
    section: 'pricing',
    episode: 'balance-payment',
    scenario: 'agreed',
    adminOnly: true,
    route: pricingRoute,
    title: { es: 'Registrar el saldo', en: 'Record the final payment' },
    steps: (ctx) => paymentInstructions(ctx, false),
  },
  {
    id: 'compare-monthly-payments',
    section: 'payments',
    episode: 'monthly-payments',
    scenario: 'settled',
    adminOnly: true,
    route: ({ data }) => `/payments?month=${data['month']}`,
    navigate: true,
    title: { es: 'Consultar lo cobrado y lo que falta', en: 'Review receipts and balances' },
    steps: ({ data, es, find }) => {
      const copy = MONTHLY_PAYMENTS_TRANSLATIONS[es ? 'es' : 'en'];
      const { ownerName, catName } = data;
      const outstanding = `outstanding-stay-${data['outstandingStayId']}`;
      return [
        {
          title: copy.paymentMonth,
          body: es
            ? `«${copy.received}» reúne los pagos por la fecha en que recibiste el dinero. Los cobros de ${ownerName} aparecen en este mes aunque ${catName} se quede más adelante.`
            : `“${copy.received}” groups payments by the date you received the money. The payments from ${ownerName} appear in this month even though ${catName}’s stay is later.`,
          target: `received-stay-${data['stayId']}`,
          extra: ['payments-month'],
        },
        {
          body: es
            ? `Cambiá a «${copy.outstanding}» para ver qué queda por cobrar.`
            : `Switch to “${copy.outstanding}” to see what is still due.`,
          target: 'show-outstanding',
          done: () => Boolean(find(outstanding)),
        },
        {
          title: copy.stayStartMonth,
          body: es
            ? `Fijate que cambió el criterio del mes. «${copy.outstanding}» toma la fecha de llegada de cada estadía. En el total suma los saldos de visitas con precio acordado.`
            : `Notice what the month now refers to. “${copy.outstanding}” uses each stay’s arrival date. Its total includes balances for stays with an agreed price.`,
          target: 'payments-month',
        },
        {
          body: es
            ? 'Esta estadía empieza en el mes que elegiste. Acá podés comparar el precio acordado con lo que ya pagó la familia y el saldo que queda.'
            : 'This stay starts in the selected month. Compare the agreed price with what the family has already paid and the balance still due.',
          target: outstanding,
        },
      ];
    },
  },
  {
    id: 'read-agreement-history',
    section: 'history',
    episode: 'economic-history',
    scenario: 'settled',
    adminOnly: true,
    route: ({ data }) => `/sensitive-activity?stayId=${data['historyStayId']}`,
    navigate: true,
    title: { es: 'Leer el historial de un cambio', en: 'Trace a change in the history' },
    steps: ({ data, es, find }) => {
      const copy = SENSITIVE_ACTIVITY_TRANSLATIONS[es ? 'es' : 'en'];
      const detail = 'history-event-detail';
      return [
        {
          title: copy.title,
          body: es
            ? `La familia ya tenía un precio para esta visita y después hizo falta corregirlo. Abrí «${copy.events.AGREED_AMOUNT_CORRECTED}» para ver qué pasó.`
            : `The family had already agreed on a price for this visit, and it later needed a correction. Open “${copy.events.AGREED_AMOUNT_CORRECTED}” to see what changed.`,
          target: `history-event-AGREED_AMOUNT_CORRECTED-${data['historyStayId']}`,
          done: () => Boolean(find(detail)),
        },
        {
          body: es
            ? 'El historial conserva el precio anterior, el nuevo y el motivo. También podés ver quién registró la corrección y cuándo.'
            : 'The history keeps the previous price, the new price and the reason. You can also see who recorded the correction and when.',
          target: detail,
        },
        {
          body: es
            ? `Usá «${copy.close}» para volver al historial de la estadía.`
            : `Select “${copy.close}” to return to the stay’s history.`,
          target: 'close-history-event',
          done: () => !find(detail),
        },
      ];
    },
  },
];
