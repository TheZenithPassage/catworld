import { CAT_INTAKE_TRANSLATIONS } from '../../core/i18n/translations/cat-intake.translations';
import { OPERATIONS_ARRIVALS_TRANSLATIONS } from '../../core/i18n/translations/operations-arrivals.translations';
import type { Exercise, Instruction, LessonContext } from '../../core/practice/lesson';
import type { Cat } from '../cats/models/cat.model';

const arrivals = '/operations/arrivals';
const reviews = '/cat-intake';
const calendar = '/calendar';

function openPreparations(
  { es, find }: LessonContext,
  body: string,
  ready: () => boolean,
): Instruction {
  const copy = OPERATIONS_ARRIVALS_TRANSLATIONS[es ? 'es' : 'en'];
  return {
    body: `${body} ${es ? `Abrí «${copy.title}».` : `Open “${copy.title}”.`}`,
    target: 'calendar-preparation',
    done: () => !!find('family-preparations-ready') && ready(),
    routes: [arrivals],
  };
}

function reviewCat({ data, es, find }: LessonContext, second: boolean): Instruction[] {
  const id = second ? data['secondReviewId'] : data['reviewId'];
  const name = second ? data['secondCatName'] : data['catName'];
  const copy = CAT_INTAKE_TRANSLATIONS[es ? 'es' : 'en'].review;
  return [
    {
      body: second
        ? es
          ? `La ficha de ${data['catName']} ya quedó aprobada. Abrí la de ${name} para revisar sus datos por separado.`
          : `${data['catName']}’s form has been approved. Open ${name}’s form to review that cat’s details separately.`
        : es
          ? `${data['ownerName']} respondió al pedido de práctica. Abrí la ficha de ${name} para revisar qué envió.`
          : `${data['ownerName']} has sent a practice reply. Open ${name}’s form to see what she submitted.`,
      target: `family-proposal:${id}`,
      done: () => !!find(`family-review:${id}`),
    },
    {
      body: es
        ? `Acá podés comparar la fecha registrada para ${name} con la que envió su familia. La fecha nueva se incorpora cuando aprobás el cambio.`
        : `Here you can compare the date on file for ${name} with the date the family submitted. Approving the change saves the new date.`,
      target: 'family-review-field:lastRabiesDate',
    },
    {
      body: es
        ? `Abrí el comprobante que acompaña la fecha de ${name}.`
        : `Open the vaccination record submitted with ${name}’s date.`,
      target: `family-review-proof:${id}`,
      done: () => !!find('family-review-proof-close'),
    },
    {
      body: es
        ? 'Buscá en el comprobante el nombre del gato, la vacuna y la fecha de aplicación. Podés compararlos con lo que envió la familia.'
        : 'Look for the cat’s name, the vaccine and the date it was given. You can compare them with the details the family entered.',
      target: 'family-review-proof-image',
    },
    {
      body: es
        ? `Elegí «${copy.close}» para volver a la ficha.`
        : `Choose “${copy.close}” to return to the form.`,
      target: 'family-review-proof-close',
      done: () => !find('family-review-proof-close'),
    },
    {
      body: es
        ? `Elegí «${copy.approve}» para guardar la fecha y el comprobante de ${name} en su ficha.`
        : `Choose “${copy.approve}” to save the date and vaccination record to ${name}’s profile.`,
      target: `family-approve:${id}`,
      saved: { method: 'POST', path: new RegExp(`^/cat-intake/review/${id}/approve$`) },
    },
  ];
}

function recordRabiesDate({ data, es, find }: LessonContext, second: boolean): Instruction[] {
  const id = second ? data['secondCatId'] : data['catId'];
  const name = second ? data['secondCatName'] : data['catName'];
  const vaccineDate = data['vaccineDate'];
  const date = new Intl.DateTimeFormat(es ? 'es-AR' : 'en-GB', {
    dateStyle: 'long',
    timeZone: 'UTC',
  }).format(new Date(vaccineDate + 'T00:00:00Z'));
  const field = () => find('cat-rabies-date')?.querySelector('input');
  const detail = `family-cat-detail:${id}`;
  return [
    {
      body: es
        ? `La familia acercó el comprobante de ${name} a la guardería. Abrí la ficha desde su nombre para registrar la vacuna.`
        : `The family brought in ${name}’s vaccination record. Select the cat’s name to open the profile and record the dose.`,
      target: `family-cat:${id}`,
      done: () => !!find(detail),
    },
    {
      body: es
        ? `Elegí «Editar» para actualizar la ficha de ${name}.`
        : `Choose “Edit” to update ${name}’s profile.`,
      target: () => find('family-cat-edit') ?? find('cat-edit-footer'),
      extra: [() => (find('family-cat-edit') ? find('cat-edit-footer') : null)],
      done: () => !!field(),
    },
    {
      body: es
        ? `Ingresá el ${date}, la fecha de aplicación que figura en el comprobante.`
        : `Enter ${date}, the date the dose was given according to the vaccination record.`,
      target: 'cat-rabies-date',
      done: () => field()?.value === vaccineDate,
    },
    {
      body: es ? `Guardá la fecha de la vacuna de ${name}.` : `Save ${name}’s vaccination date.`,
      target: () => find('cat-editor-header-save') ?? find('cat-editor-save'),
      extra: [() => (find('cat-editor-header-save') ? find('cat-editor-save') : null)],
      saved: {
        method: 'PUT',
        path: new RegExp(`^/cats/${id}$`),
        accept: (body) => (body as Cat | null)?.lastRabiesDate === vaccineDate,
      },
    },
    {
      body: es
        ? `La fecha ya está guardada. Cerrá la ficha de ${name} para volver a los ingresos.`
        : `The date is saved. Close ${name}’s profile to return to arrivals.`,
      target: 'entity-close',
      done: () => !find('entity-close'),
    },
  ];
}

export const familyLessons: Exercise[] = [
  {
    id: 'notice-vaccine-shortfall',
    section: 'arrivals',
    episode: 'prepare-arrivals',
    scenario: 'family',
    route: () => calendar,
    title: { es: 'Prepará los próximos ingresos', en: 'Prepare for upcoming arrivals' },
    steps: (ctx) => {
      const { data, es, find } = ctx;
      const firstWarning = `family-warning:${data['catId']}:RABIES`;
      return [
        openPreparations(
          ctx,
          es
            ? 'Antes de que lleguen las familias, conviene ver si hay algo que resolver.'
            : 'Before families arrive, check whether there’s anything that needs attention.',
          () => !!find(firstWarning),
        ),
        {
          body: es
            ? `${data['catName']} llega con ${data['secondCatName']} y todavía falta registrar su vacuna antirrábica. El aviso aparece junto a su nombre para que sepas qué dato buscar.`
            : `${data['catName']} is arriving with ${data['secondCatName']} and needs a rabies vaccination date on file. The alert alongside the cat’s name tells you what to look for.`,
          target: firstWarning,
        },
        {
          body: es
            ? `A ${data['secondCatName']} también le falta registrar la fecha de esa vacuna. El calendario cuenta la estadía una sola vez, aunque haya algo pendiente para los dos gatos.`
            : `${data['secondCatName']} is missing that vaccination date too. The calendar counts the stay once, even when both cats need attention.`,
          target: `family-warning:${data['secondCatId']}:RABIES`,
        },
      ];
    },
  },
  {
    id: 'preview-household-request',
    section: 'arrivals',
    episode: 'request-vaccination-records',
    adminOnly: true,
    scenario: 'family',
    route: () => arrivals,
    title: {
      es: 'Pedí los comprobantes a la familia',
      en: 'Ask the family for vaccination records',
    },
    steps: ({ data, es, find }) => {
      const copy = CAT_INTAKE_TRANSLATIONS[es ? 'es' : 'en'].invite;
      const request = `family-request:${data['catId']}`;
      return [
        {
          body: es
            ? `Abrí «${copy.title}» para ver qué podés pedirle a ${data['ownerName']} antes del ingreso.`
            : `Open “${copy.title}” to see what you can ask ${data['ownerName']} for before arrival.`,
          target: `family-share:${data['stayId']}`,
          done: () => !!find(request),
        },
        {
          body: es
            ? `Podés pedirle a la familia las fechas y los comprobantes de ambos gatos con un solo enlace privado. Acá está la vacuna antirrábica entre los datos que podés pedir para ${data['catName']}.`
            : `One private link can ask the family for both cats’ dates and vaccination records. The rabies vaccination date is one of the details you can request for ${data['catName']} here.`,
          target: request,
        },
        {
          body: es
            ? `En el trabajo diario, «${copy.issue}» prepara el enlace para que se lo compartas a la familia. En la práctica vamos a simular la respuesta. Elegí «${copy.close}» para seguir.`
            : `In everyday use, “${copy.issue}” gets the link ready for you to share with the family. We’ll simulate their reply here. Choose “${copy.close}” to carry on.`,
          target: 'family-request-close',
          done: () => !find('family-request-close'),
        },
      ];
    },
  },
  {
    id: 'review-first-cat',
    section: 'intake',
    episode: 'review-vaccination-records',
    adminOnly: true,
    drill: 'task:review-cats',
    scenario: 'reply',
    route: () => reviews,
    title: { es: 'Revisá la respuesta de la familia', en: 'Review the family’s reply' },
    steps: (ctx) => reviewCat(ctx, false),
  },
  {
    id: 'review-second-cat',
    section: 'intake',
    episode: 'review-vaccination-records',
    adminOnly: true,
    drill: 'task:review-cats',
    scenario: 'review-second',
    route: () => reviews,
    title: { es: 'Revisá la respuesta de la familia', en: 'Review the family’s reply' },
    steps: (ctx) => reviewCat(ctx, true),
  },
  {
    id: 'record-first-vaccine',
    section: 'arrivals',
    episode: 'record-vaccination-dates',
    staffOnly: true,
    scenario: 'family',
    route: () => arrivals,
    title: { es: 'Registrá las fechas de vacunación', en: 'Record vaccination dates' },
    steps: (ctx) => recordRabiesDate(ctx, false),
  },
  {
    id: 'record-second-vaccine',
    section: 'arrivals',
    episode: 'record-vaccination-dates',
    staffOnly: true,
    scenario: 'family-second',
    route: () => arrivals,
    title: { es: 'Registrá las fechas de vacunación', en: 'Record vaccination dates' },
    steps: (ctx) => recordRabiesDate(ctx, true),
  },
  {
    id: 'check-arrival-is-ready',
    section: 'arrivals',
    episode: 'confirm-preparation',
    scenario: 'family-complete',
    route: () => calendar,
    title: { es: 'Comprobá que la estadía ya está preparada', en: 'Check the stay is ready' },
    steps: (ctx) => {
      const { es, data, find } = ctx;
      const copy = OPERATIONS_ARRIVALS_TRANSLATIONS[es ? 'es' : 'en'];
      return [
        openPreparations(
          ctx,
          es
            ? 'Ya quedaron las dos vacunas registradas. Volvé a consultar los próximos ingresos.'
            : 'Both vaccinations are now on file. Check upcoming arrivals again.',
          () => !find(`family-arrival:${data['stayId']}`),
        ),
        {
          body: es
            ? `La estadía de ${data['catName']} y ${data['secondCatName']} ya no aparece entre los ingresos para preparar. Sus vacunas cubren la visita completa. Elegí «${copy.backToCalendar}» para volver a tu agenda.`
            : `${data['catName']} and ${data['secondCatName']} are off the preparation list. Their vaccinations cover the whole visit. Choose “${copy.backToCalendar}” to return to your calendar.`,
          target: 'family-return-calendar',
          done: () => !!find('calendar-preparation'),
          routes: [calendar],
        },
      ];
    },
  },
];
