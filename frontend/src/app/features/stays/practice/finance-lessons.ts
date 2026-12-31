import { APP_LANGUAGES } from '../../../core/i18n/app-language';
import { MONTHLY_PAYMENTS_TRANSLATIONS } from '../../../core/i18n/translations/monthly-payments.translations';
import { SENSITIVE_ACTIVITY_TRANSLATIONS } from '../../../core/i18n/translations/sensitive-activity.translations';
import { STAYS_TRANSLATIONS } from '../../../core/i18n/translations/stays.translations';
import type { Exercise, Instruction, LessonContext } from '../../../core/practice/lesson';
import { STAY_QUOTE_TRANSLATIONS } from '../components/stay-quote-pricing/stay-quote.translations';
import { STAY_BOOKING_TRANSLATIONS } from '../models/stay-booking.translations';
import type { Stay } from '../models/stay.model';
import { formatPesos, sameWholeMoney } from '../utils/stay-money.util';

const summary = 'stay-payment-summary';
const pricingIdentity = 'stay-pricing-identity';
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
  let recordedPaymentId: string | undefined;
  const paymentResult = (field: 'amount' | 'date') => () =>
    recordedPaymentId ? find(`stay-payment-${field}-${recordedPaymentId}`) : null;

  return [
    {
      title: deposit
        ? es
          ? 'Una seña con el precio pendiente'
          : 'A deposit while the price is pending'
        : es
          ? 'Registrar el pago final'
          : 'Record the final payment',
      body: deposit
        ? es
          ? `${ownerName} ya te entregó ${shownAmount} de seña para la estadía de ${catName}. Podés registrar ese cobro mientras definís el precio de la visita.`
          : `${ownerName} has paid you a ${shownAmount} deposit for ${catName}’s stay. You can record the payment while you work out the price of the visit.`
        : es
          ? `${ownerName} acaba de pagar los ${shownAmount} que faltaban. Acá podés ver el precio acordado y el saldo que tenía antes de este cobro.`
          : `${ownerName} has just paid the remaining ${shownAmount}. Here you can see the agreed price and the balance that was due before this payment.`,
      target: summary,
      context: [pricingIdentity],
      skipIf: recorded,
    },
    {
      body: es
        ? `Abrí «${copy.register}» para dejar constancia del cobro en la estadía de ${catName}.`
        : `Open “${copy.register}” to record the payment on ${catName}’s stay.`,
      target: 'register-payment',
      context: [pricingIdentity, summary],
      done: () => Boolean(find('payment-context')),
      skipIf: recorded,
    },
    {
      body: es
        ? `Comprobá que figuren ${ownerName} y ${catName}. Escribí ${expectedAmount} en «${copy.amount}».`
        : `Check that ${ownerName} and ${catName} are shown. Enter ${expectedAmount} in “${copy.amount}”.`,
      target: 'payment-amount',
      context: ['payment-family', 'payment-balances'],
      done: () =>
        sameWholeMoney(find('payment-amount')?.querySelector('input')?.value ?? '', expectedAmount),
      skipIf: recorded,
    },
    {
      body: es
        ? `Elegí el ${paymentDate} en «${copy.paymentDate}». Esta es la fecha en que recibiste el dinero.`
        : `Choose ${paymentDate} in “${copy.paymentDate}”. This is when you received the money.`,
      target: 'payment-date',
      context: ['payment-family', 'payment-amount'],
      done: () => find('payment-date')?.querySelector('input')?.value === date,
      skipIf: recorded,
    },
    {
      body: es
        ? `Confirmá con «${copy.dialogTitles.register}» para guardar este pago de ${shownAmount}.`
        : `Select “${copy.dialogTitles.register}” to save this ${shownAmount} payment.`,
      target: 'submit-payment',
      extra: ['payment-form-error'],
      context: ['payment-amount', 'payment-date'],
      saved: {
        method: 'POST',
        path: new RegExp(`^/stays/${data['stayId']}/payments$`),
        accept: (body) => {
          const stay = body as Partial<Stay> | null;
          const payment = stay?.payments?.find(
            (entry) =>
              entry.state === 'ACTIVE' &&
              sameWholeMoney(entry.amount, expectedAmount) &&
              entry.paymentDate === date,
          );
          if (!payment || !sameWholeMoney(stay?.totalPaid ?? '', expectedTotal)) return false;
          recordedPaymentId = payment.paymentId;
          return true;
        },
      },
      skipIf: recorded,
    },
    {
      body: deposit
        ? es
          ? `La seña de ${catName} del ${paymentDate} ya figura en el total pagado. El saldo se podrá calcular cuando se acuerde el precio.`
          : `${catName}’s deposit from ${paymentDate} now appears in the total paid. The balance will be available once the price is agreed.`
        : es
          ? `Después del cobro del ${paymentDate}, el total pagado coincide con el precio acordado. Mirá el saldo de la estadía de ${catName}.`
          : `With the payment from ${paymentDate}, the total paid now matches the agreed price. Check the balance on ${catName}’s stay.`,
      target: () => {
        const totals = find(summary);
        const balanceMatches = deposit
          ? totals?.dataset['practicePrice'] === undefined
          : sameWholeMoney(totals?.dataset['practiceBalance'] ?? '', '0');
        return recorded() && balanceMatches && !find('payment-context') ? totals : null;
      },
      context: [pricingIdentity, paymentResult('amount'), paymentResult('date')],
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
      const { retry } = STAY_QUOTE_TRANSLATIONS[language(ctx)];
      const recovery = {
        target: 'quote-preview-recovery',
        pending: 'quote-preview-pending',
        body: es
          ? `Elegí «${retry}» para retomar el cálculo del primer precio con los mismos datos.`
          : `Select “${retry}” to resume calculating the first price with the same details.`,
      };
      const agreed = () => sameWholeMoney(find(summary)?.dataset['practicePrice'] ?? '', expected);
      return [
        {
          title: es ? 'El primer precio acordado' : 'The first agreed price',
          body: es
            ? `Ya acordaste con ${ownerName} un precio de ${amount(ctx, expected)} por la visita. Abrí «${copy.confirmPendingPrice}» para registrarlo.`
            : `You and ${ownerName} have agreed on ${amount(ctx, expected)} for the visit. Open “${copy.confirmPendingPrice}” to record it.`,
          target: 'confirm-first-price',
          recovery,
          context: [pricingIdentity, summary],
          done: () => Boolean(find('agreement-amount')),
          skipIf: agreed,
        },
        {
          body: es
            ? `CatWorld te muestra un precio sugerido según las noches y la tarifa. Escribí ${expected} en «${copy.finalPrice}» para reflejar lo que acordaron.`
            : `CatWorld suggests a price using the nights and the rate. Enter ${expected} in “${copy.finalPrice}” to record what you agreed.`,
          target: 'agreement-amount',
          recovery,
          context: ['quote-suggestion'],
          done: () =>
            sameWholeMoney(find('agreement-amount')?.querySelector('input')?.value ?? '', expected),
          skipIf: agreed,
        },
        {
          body: es
            ? `El precio final es distinto del sugerido. Elegí «${specialPrice}» en «${copy.reason}» para dejar constancia del acuerdo.`
            : `The final price differs from the suggestion. Choose “${specialPrice}” under “${copy.reason}” to explain the agreement.`,
          target: 'agreement-reason',
          recovery,
          context: ['quote-suggestion', 'agreement-amount'],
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
          recovery,
          extra: ['agreement-form-error'],
          context: ['agreement-amount', 'agreement-reason'],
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
            ? `La seña de ${ownerName} sigue en el total pagado. Compará ese importe con el precio acordado para ver cómo se calcula el saldo que queda.`
            : `${ownerName}’s deposit is still part of the total paid. Compare it with the agreed price to see how the balance is calculated.`,
          target: () => {
            const totals = find(summary);
            return agreed() &&
              !find('agreement-amount') &&
              sameWholeMoney(totals?.dataset['practicePaid'] ?? '', data['depositAmount']) &&
              sameWholeMoney(totals?.dataset['practiceBalance'] ?? '', data['remainingAmount'])
              ? totals
              : null;
          },
          context: [pricingIdentity],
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
    steps: (ctx) => {
      const { data, es, find } = ctx;
      const copy = MONTHLY_PAYMENTS_TRANSLATIONS[es ? 'es' : 'en'];
      const { ownerName, catName, arrivalDate } = data;
      const monthFormat = new Intl.DateTimeFormat(locale(ctx), {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      });
      const selectedMonth = monthFormat.format(new Date(data['month'] + '-01T00:00:00Z'));
      const arrivalMonth = monthFormat.format(new Date(arrivalDate + 'T00:00:00Z'));
      const received = `received-stay-${data['stayId']}`;
      const outstanding = `outstanding-stay-${data['outstandingStayId']}`;
      return [
        {
          title: copy.paymentMonth,
          body: es
            ? `Buscá el pago de ${ownerName}. En «${copy.received}» figura en ${selectedMonth}, cuando recibiste el dinero. ${catName} llega en ${arrivalMonth}.`
            : `Find ${ownerName}’s payment. “${copy.received}” shows it in ${selectedMonth}, when you got the money. ${catName} arrives in ${arrivalMonth}.`,
          target: received,
          context: ['show-received', 'payments-month'],
        },
        {
          body: es
            ? `Cambiá a «${copy.outstanding}» para ver qué queda por cobrar.`
            : `Switch to “${copy.outstanding}” to see what is still due.`,
          target: 'show-outstanding',
          context: ['payments-month'],
          done: () => Boolean(find(outstanding)),
        },
        {
          title: copy.stayStartMonth,
          body: es
            ? `En «${copy.outstanding}» ves las estadías que empiezan en ${selectedMonth}.`
            : `“${copy.outstanding}” shows stays starting in ${selectedMonth}.`,
          target: 'payments-month',
          context: ['show-outstanding'],
        },
        {
          body: es
            ? 'El total solo suma saldos de visitas con precio acordado.'
            : 'Only balances for stays with an agreed price count towards the total.',
          target: 'payments-outstanding-total',
          context: ['payments-month'],
        },
        {
          body: es
            ? `Mirá cuánto queda por cobrar de esta visita de ${selectedMonth}.`
            : `Check the balance for this stay in ${selectedMonth}.`,
          target: outstanding,
          context: ['show-outstanding', 'payments-month'],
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
            ? 'Antes de cerrar, fijate quién cambió el precio, cuándo y por qué.'
            : 'Before closing, check who changed the price, when and why.',
          target: () => find(detail) && find('close-history-event'),
          context: [detail],
          done: () => !find(detail),
        },
      ];
    },
  },
];
