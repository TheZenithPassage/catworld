import { APP_LANGUAGES } from '../../core/i18n/app-language';
import { ACCOUNTS_TRANSLATIONS } from '../../core/i18n/translations/accounts.translations';
import { CATALOGS_TRANSLATIONS } from '../../core/i18n/translations/catalogs.translations';
import { NIGHTLY_RATES_TRANSLATIONS } from '../../core/i18n/translations/nightly-rates.translations';
import { OPERATIONS_TASKS_TRANSLATIONS } from '../../core/i18n/translations/operations-tasks.translations';
import type { Exercise } from '../../core/practice/lesson';
import { nightlyRatePeriodLabel } from '../nightly-rates/models/nightly-reference-rate.model';
import { formatRecordedPesos } from '../stays/utils/stay-money.util';
import type { OperationsTask } from './data-access/operations-task-api.service';

const taskResolution = /^\/operations\/tasks\/[^/]+\/resolution$/;

export const taskLessons: Exercise[] = [
  {
    id: 'create-and-resolve-task',
    section: 'tasks',
    episode: 'internal-tasks',
    route: () => '/operations/tasks',
    navigate: true,
    title: { es: 'Anotá y resolvé un pendiente', en: 'Create and resolve a task' },
    steps: ({ data, es, find }) => {
      const copy = OPERATIONS_TASKS_TRANSLATIONS[es ? 'es' : 'en'];
      const cat = data['catName'];
      return [
        {
          target: 'task-new',
          body: es
            ? `Hay que preparar la habitación antes de que llegue ${cat}. Elegí ${copy.newTask} para que el equipo pueda seguirlo.`
            : `${cat}’s room needs to be ready before arrival. Choose ${copy.newTask} so the team can keep track of it.`,
          done: () => !!find('task-fields'),
        },
        {
          target: 'task-description',
          body: es
            ? `Escribí qué hay que hacer, por ejemplo «Preparar la habitación de ${cat}».`
            : `Enter what needs doing, for example “Prepare ${cat}’s room”.`,
          done: () => !!(find('task-description') as HTMLTextAreaElement | null)?.value.trim(),
        },
        {
          target: 'task-save',
          extra: ['task-description'],
          body: es
            ? `Elegí ${copy.create}. El equipo va a encontrarlo en la lista de pendientes abiertos.`
            : `Choose ${copy.create}. The team will find it in the open task list.`,
          saved: {
            method: 'POST',
            path: /^\/operations\/tasks$/,
            accept: (body) => {
              const task = body as OperationsTask | null;
              if (!task?.id || !task.description) return false;
              data['createdTaskId'] = task.id;
              return true;
            },
          },
        },
        {
          target: () => find('task-resolve-' + data['createdTaskId']),
          context: [() => find('task-copy-' + data['createdTaskId'])],
          body: es
            ? `Leé el pendiente que acabás de anotar. Cuando el trabajo esté listo, elegí «${copy.resolve}» en esa misma fila.`
            : `Read the task you just added. Once the work is done, choose “${copy.resolve}” on the same row.`,
          saved: {
            method: 'PUT',
            path: taskResolution,
            accept: (body) => {
              const task = body as OperationsTask | null;
              return task?.id === data['createdTaskId'] && task?.bucket === 'RESOLVED';
            },
          },
        },
        {
          target: 'task-tab-RESOLVED',
          body: es
            ? `El pendiente salió de la lista de abiertos. Buscalo en ${copy.buckets.RESOLVED}.`
            : `The task has left the open list. Find it under ${copy.buckets.RESOLVED}.`,
          done: () => !!find('task-reopen-' + data['createdTaskId']),
        },
        {
          target: () => find('task-copy-' + data['createdTaskId']),
          context: ['task-tab-RESOLVED'],
          body: es
            ? 'Acá queda registrado quién resolvió el pendiente y cuándo.'
            : 'Here you can see who resolved the task and when.',
        },
      ];
    },
  },
  {
    id: 'reopen-task',
    section: 'tasks',
    episode: 'internal-tasks',
    optional: true,
    drill: 'task:reopen-task',
    route: () => '/operations/tasks',
    title: { es: 'Reabrí un pendiente', en: 'Reopen a task' },
    steps: ({ data, es, find }) => {
      const copy = OPERATIONS_TASKS_TRANSLATIONS[es ? 'es' : 'en'];
      const taskId = data['resolvedTaskId'];
      const taskTitle = data['resolvedTaskTitle'];
      return [
        {
          target: 'task-tab-RESOLVED',
          body: es
            ? `La familia de ${data['catName']} avisó que necesita cambiar el horario. Buscá «${taskTitle}» en ${copy.buckets.RESOLVED}.`
            : `${data['catName']}’s family needs to change the arrival time. Look for “${taskTitle}” under ${copy.buckets.RESOLVED}.`,
          done: () => !!find('task-reopen-' + taskId),
        },
        {
          target: () => find('task-reopen-' + taskId),
          context: [() => find('task-copy-' + taskId), 'task-tab-RESOLVED'],
          body: es
            ? `Elegí ${copy.reopen} para que el equipo vuelva a tener este pendiente a la vista.`
            : `Choose ${copy.reopen} so the team can pick up the task again.`,
          saved: {
            method: 'PUT',
            path: taskResolution,
            accept: (body) => {
              const task = body as OperationsTask | null;
              return task?.id === taskId && !!task?.bucket && task.bucket !== 'RESOLVED';
            },
          },
        },
        {
          target: 'task-tab-ALL',
          body: es
            ? `Volvé a ${copy.all} para encontrar el pendiente abierto.`
            : `Go back to ${copy.all} to find the open task.`,
          done: () => !!find('task-resolve-' + taskId),
        },
        {
          target: () => find('task-copy-' + taskId),
          context: ['task-tab-ALL'],
          body: es
            ? 'La fila muestra quién reabrió el pendiente y cuándo.'
            : 'The task now shows who reopened it and when.',
        },
      ];
    },
  },
];

export const settingsLessons: Exercise[] = [
  {
    id: 'compare-rate-periods',
    section: 'rates',
    episode: 'nightly-rates',
    route: () => '/nightly-rates',
    navigate: true,
    title: { es: 'Consultá la tarifa que corresponde', en: 'Find the applicable rate' },
    steps: ({ data, es, find }) => {
      const language = es ? 'es' : 'en';
      const copy = NIGHTLY_RATES_TRANSLATIONS[language];
      const locale = APP_LANGUAGES[language].formattingLocale;
      const effectiveFrom = data['rateChangeDate'];
      const futureDate = nightlyRatePeriodLabel(effectiveFrom, copy.periods.initial, locale);
      const currentRate = formatRecordedPesos(data['nightlyRate'], locale);
      const category = 'rate-title-ONE_CAT';
      const amount = 'rate-amount-ONE_CAT';
      return [
        {
          target: amount,
          context: [category, 'rate-period-label'],
          body: es
            ? 'Para una estadía corta de un solo gato, fijate cuánto cuesta una noche con la tarifa vigente.'
            : 'For a short stay with one cat, check how much one night costs at the current rate.',
        },
        {
          target: 'rate-period',
          context: [category, amount],
          body: es
            ? `Para comparar con una visita futura, elegí en «${copy.periods.label}» el período que empieza el ${futureDate}.`
            : `To compare with a future visit, choose the period starting on ${futureDate} under “${copy.periods.label}”.`,
          done: () =>
            find('rate-period')?.dataset['practicePeriod'] === effectiveFrom &&
            find(amount)?.dataset['practiceRate'] === data['futureNightlyRate'],
        },
        {
          target: amount,
          context: [category, 'rate-period-label'],
          body: es
            ? `Compará el importe de esta misma categoría desde el ${futureDate} con los ${currentRate} de hoy. Si la estadía abarca varios períodos, la cotización sugiere la tarifa que cubre más noches. Los precios ya acordados se conservan.`
            : `Compare the amount for this same category from ${futureDate} with today’s ${currentRate}. If the stay spans several periods, the quote suggests the rate covering the most nights. Agreed prices stay in place.`,
        },
        {
          target: 'rate-transfer-amount',
          context: ['rate-transfer-title', 'rate-litter-amount', 'rate-litter-title'],
          body: es
            ? 'El importe del traslado es por trayecto. Si nos encargamos de buscar y llevar al gato, son dos trayectos.'
            : 'The transfer rate is per leg. If we pick up the cat and take them home again, that’s two legs.',
        },
        {
          target: 'rate-litter-amount',
          context: ['rate-litter-title', 'rate-transfer-amount', 'rate-transfer-title'],
          body: es
            ? 'Para incluir las piedritas en la cotización, consultá el importe por kilo.'
            : 'To include litter in a quote, check the rate per kilo.',
        },
      ];
    },
  },
  {
    id: 'inspect-food-catalog',
    section: 'catalogs',
    episode: 'food-catalog',
    adminOnly: true,
    route: () => '/catalogs',
    navigate: true,
    title: { es: 'Encontrá una variedad de comida', en: 'Find a food variety' },
    steps: ({ data, es, find }) => {
      const copy = CATALOGS_TRANSLATIONS[es ? 'es' : 'en'];
      const brand = data['foodBrandName'];
      const brandLabel = 'catalog-option-label-' + data['foodBrandId'];
      const varieties = 'catalog-varieties-' + data['foodBrandId'];
      const variety = 'catalog-variety-' + data['foodVarietyId'];
      return [
        {
          target: 'catalog-category',
          body: es
            ? `Los catálogos reúnen opciones para usar en distintas fichas. Elegí ${copy.fields.foodBrand} para consultar el alimento de ${data['catName']}.`
            : `Catalogs keep options available across profiles. Choose ${copy.fields.foodBrand} to look up ${data['catName']}’s food.`,
          done: () => !!find(varieties),
        },
        {
          target: varieties,
          context: [brandLabel],
          body: es
            ? `Abrí ${copy.varieties} en ${brand} para ver qué opciones ofrece esa marca.`
            : `Open ${copy.varieties} for ${brand} to see the options for that brand.`,
          done: () => !!find(variety),
        },
        {
          target: 'catalog-option-label-' + data['foodVarietyId'],
          context: [brandLabel],
          body: es
            ? `«${data['foodVarietyName']}» es una opción de ${brand}. Cuando una opción deja de ofrecerse, podés ocultarla para futuras fichas y conservarla en las que ya la usan.`
            : `“${data['foodVarietyName']}” is an option for ${brand}. When an option is discontinued, you can hide it from new profiles and keep it on profiles that already use it.`,
        },
      ];
    },
  },
  {
    id: 'inspect-account-access',
    section: 'accounts',
    episode: 'access-levels',
    adminOnly: true,
    route: () => '/accounts',
    navigate: true,
    title: { es: 'Revisá los niveles de acceso', en: 'Review access levels' },
    steps: ({ es }) => {
      const copy = ACCOUNTS_TRANSLATIONS[es ? 'es' : 'en'];
      return [
        {
          target: 'account-role-STAFF',
          body: es
            ? `En esta cuenta de práctica podés ver su nivel de acceso y si está habilitada. El nivel ${copy.roles.staff} sirve para el trabajo diario de la guardería.`
            : `This practice account shows its access level and whether it can sign in. The ${copy.roles.staff} role is for day-to-day boarding work.`,
        },
        {
          target: 'account-role-ADMIN',
          context: ['account-role-STAFF'],
          body: es
            ? `Esta otra cuenta tiene nivel ${copy.roles.admin}, que también permite administrar cuentas. La columna de estado te indica si puede iniciar sesión.`
            : `This account has the ${copy.roles.admin} role, which can also manage accounts. The status shows whether the account can sign in.`,
        },
      ];
    },
  },
];
