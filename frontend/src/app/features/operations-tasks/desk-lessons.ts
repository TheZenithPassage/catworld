import { APP_LANGUAGES } from '../../core/i18n/app-language';
import { ACCOUNTS_TRANSLATIONS } from '../../core/i18n/translations/accounts.translations';
import { CATALOGS_TRANSLATIONS } from '../../core/i18n/translations/catalogs.translations';
import { NIGHTLY_RATES_TRANSLATIONS } from '../../core/i18n/translations/nightly-rates.translations';
import { OPERATIONS_TASKS_TRANSLATIONS } from '../../core/i18n/translations/operations-tasks.translations';
import type { Exercise } from '../../core/practice/lesson';
import { nightlyRatePeriodLabel } from '../nightly-rates/models/nightly-reference-rate.model';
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
          extra: ['task-fields'],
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
          body: es
            ? `La habitación ya está lista. Elegí ${copy.resolve} en el pendiente que acabás de crear.`
            : `The room is ready. Choose ${copy.resolve} on the task you just created.`,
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
          target: () => find('task-row-' + data['createdTaskId']),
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
          target: () => find('task-row-' + taskId),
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
      const effectiveFrom = data['rateChangeDate'];
      const futureDate = nightlyRatePeriodLabel(
        effectiveFrom,
        copy.periods.initial,
        APP_LANGUAGES[language].formattingLocale,
      );
      return [
        {
          target: 'rate-category-ONE_CAT',
          body: es
            ? 'La pantalla abre con las tarifas vigentes hoy. Para una estadía corta de un solo gato, esta categoría muestra la tarifa por noche.'
            : 'The page opens with today’s rates. For a short stay with one cat, this category shows the nightly rate.',
        },
        {
          target: 'rate-period',
          body: es
            ? `Querés consultar las tarifas para una próxima visita. En ${copy.periods.label}, elegí el período que empieza el ${futureDate}.`
            : `You’re checking the rates for a future visit. Under ${copy.periods.label}, choose the period that starts on ${futureDate}.`,
          done: () => find('rate-period')?.dataset['practicePeriod'] === effectiveFrom,
        },
        {
          target: 'rate-category-ONE_CAT',
          body: es
            ? 'Este es el importe por noche en ese período. Si una estadía abarca varios períodos, la cotización sugiere el que cubre más noches. Los precios que ya acordaste se conservan.'
            : 'This is the nightly amount for that period. If a stay spans several periods, the quote suggests the one covering the most nights. Prices you’ve already agreed stay in place.',
        },
        {
          target: 'rate-extras',
          body: es
            ? 'El traslado se calcula por trayecto y las piedritas por kilo. Consultá ambas tarifas por separado cuando armes una cotización con esos extras.'
            : 'Transfers are priced per leg and litter per kilo. Check those rates separately when quoting those extras.',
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
          body: es
            ? `Abrí ${copy.varieties} en ${brand} para ver qué opciones ofrece esa marca.`
            : `Open ${copy.varieties} for ${brand} to see the options for that brand.`,
          done: () => !!find(variety),
        },
        {
          target: variety,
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
          target: 'accounts-list',
          body: es
            ? 'La lista te muestra el nivel de acceso de cada cuenta y si está habilitada para iniciar sesión.'
            : 'The list shows each account’s access level and whether it can sign in.',
        },
        {
          target: 'accounts-role',
          body: es
            ? `Al dar acceso a alguien del equipo, elegí ${copy.roles.staff} para el trabajo diario de la guardería. El nivel ${copy.roles.admin} también permite administrar cuentas.`
            : `When giving someone access, choose ${copy.roles.staff} for day-to-day boarding work. The ${copy.roles.admin} role can also manage accounts.`,
        },
      ];
    },
  },
];
