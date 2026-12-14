import type { AppTranslations } from '../../core/i18n/app-translations';
import type { AppLanguage } from '../../core/i18n/app-language';

function tip(title: string, body: string) {
  return { title, body };
}

function es({ calendar, monthlyPayments: payments, stays }: AppTranslations) {
  const modes = calendar.displayModes.options;
  return {
    choose: 'Tocá',
    click: 'Hacé clic en',
    help: 'Ayuda',
    intro: 'Conocer esta pantalla',
    points: 'Mostrar ayudas',
    hide: 'Ocultar ayudas',
    enable: 'Volver a mostrar presentaciones automáticas',
    disable: 'No mostrar más presentaciones automáticas',
    next: 'Siguiente',
    back: 'Anterior',
    exit: 'Salir',
    done: 'Listo',
    close: 'Cerrar',
    of: 'de',
    create: 'Crear una estadía con ayuda',
    accompany: 'Acompañame paso a paso',
    topics: {
      day: tip(
        '¿Quiénes van a estar el {example}?',
        '{choose} este número del calendario. Vas a ver qué gatos llegan, cuáles se van y cuáles se quedan. También podés elegir ese día en el recuadro, fuera de los nombres.',
      ),
      booking: tip(
        'La estadía de {example}',
        '{choose} el nombre para ver las fechas, el dueño y los traslados. En esa misma ficha podés consultar el precio y los pagos cuando estén disponibles.',
      ),
      count: tip(
        '¿Cuántos gatos hay ese día?',
        'El total cuenta una vez a cada gato que pasa por la guardería, aunque llegue y se vaya el mismo día. {choose} el total para ver los nombres y horarios.',
      ),
      movement: tip(
        'Entradas y salidas de {example}',
        'La flecha azul ↓ indica una entrada prevista y la naranja ↑ una salida. {choose} el nombre para consultar la estadía.',
      ),
      views: tip(
        'Tres formas de mirar el mes',
        `En «${modes['daily-labels'].label}» ves los nombres. «${modes['daily-counts'].label}» te dice cuántos gatos hay. En «${modes['entry-exit-markers'].label}» buscá ↓ para las entradas y ↑ para las salidas previstas.`,
      ),
      prep: tip(
        'Antes de que lleguen',
        'Abrí esta lista para saber qué falta preparar para los próximos ingresos. La fecha te indica hasta qué día estás mirando.',
      ),
      quote: tip(
        '¿Te preguntaron cuánto sale?',
        'Podés calcular un precio sin reservar. Si la familia confirma, usá esa cotización para crear la estadía con los datos que ya ingresaste.',
      ),
      filters: tip(
        'Encontrá una estadía',
        'Abrí los filtros para ver solo las estadías de una familia, de un gato o de un período. Si te falta un nombre, revisá también qué estados están marcados.',
      ),
      states: tip(
        '¿Falta una estadía?',
        `Solo ves los estados marcados. Para buscar una visita que ya terminó, marcá «${stays.status['checked-out']}». Los resultados cambian en el momento.`,
      ),
      period: tip(
        '¿Qué fechas querés incluir?',
        'Ingresá al menos una fecha para elegir cómo buscar. Por ejemplo, una estadía del 8 al 12 coincide con el día 10 aunque no empiece ni termine ese día.',
      ),
      events: tip(
        '¿Cuándo se hizo el cambio?',
        'Estas fechas corresponden al momento en que alguien realizó la acción. Por ejemplo, si ayer corrigieron una estadía de enero, buscá el cambio con la fecha de ayer.',
      ),
      visit: tip(
        '¿Cuándo estuvo el gato?',
        'Acá buscás por las fechas de la estadía. Podés combinar este período con la fecha en que alguien hizo un cambio.',
      ),
      payments: tip(
        'Lo que entró y lo que falta cobrar',
        `En ${payments.received} ves los pagos que recibiste. En ${payments.outstanding} encontrás las estadías con saldo y las que todavía no tienen precio.`,
      ),
      paymentMonth: tip(
        '¿En qué mes lo busco?',
        `Si recibiste una seña en marzo para una estadía de abril, la seña aparece en marzo en ${payments.received}. Si queda un saldo, buscalo en abril en ${payments.outstanding}.`,
      ),
      arrivalRange: tip(
        'Prepará los próximos ingresos',
        'Abrí esta opción para elegir cuántos días querés anticiparte. Con cero, revisás solo lo que queda de hoy.',
      ),
      estimate: tip(
        'Armá un presupuesto',
        'Elegí las fechas, los horarios y cuántos gatos vienen. Con esos datos podés calcular el precio antes de pedirle a la familia el resto de la información.',
      ),
      proposal: tip(
        'Revisá lo que envió la familia',
        'Abrí la ficha de cada gato para comparar los datos. Solo se guardan en su perfil cuando aprobás los cambios.',
      ),
      owner: tip(
        '¿Ya vino esta familia?',
        'Buscá al dueño por su nombre y elegilo en la lista para ver sus gatos. Si es la primera vez, podés registrarlo acá mismo.',
      ),
      cats: tip(
        '¿Qué gatos vienen juntos?',
        'Marcá todos los que comparten fechas y dueño. Si falta uno, podés agregarlo sin perder lo que ya completaste.',
      ),
      dates: tip(
        '¿Cuándo llegan y cuándo se van?',
        'Revisá la fecha y la hora de entrada y salida con la familia. Si los gatos llegan o se van en momentos distintos, usá estadías separadas.',
      ),
      transfer: tip(
        '¿Los llevás o los traés?',
        'Activá el traslado si te ocupás del viaje. Se marcan los dos trayectos al principio. Dejá marcados solo los que vas a hacer.',
      ),
      price: tip(
        '¿Ya hablaron del precio?',
        'Podés guardar la estadía sin precio y definirlo después. Si ya lo acordaron, revisá el precio final antes de guardar.',
      ),
      agreement: tip(
        'El importe que acordaste',
        'El precio sugerido te sirve de referencia. El precio final es el que se va a guardar. Revisá también los extras antes de confirmar.',
      ),
      deposit: tip(
        '¿Recibiste una seña?',
        'Anotá solo el dinero que ya recibiste y la fecha del pago. Si todavía no te pagaron, dejá este campo vacío.',
      ),
    },
  };
}
function en({
  calendar,
  monthlyPayments: payments,
  stays,
}: AppTranslations): ReturnType<typeof es> {
  const modes = calendar.displayModes.options;
  return {
    choose: 'Select',
    click: 'Click',
    help: 'Help',
    intro: 'Take a quick tour',
    points: 'Show tips',
    hide: 'Hide tips',
    enable: 'Turn automatic tours back on',
    disable: 'Stop showing automatic tours',
    next: 'Next',
    back: 'Back',
    exit: 'Exit',
    done: 'Done',
    close: 'Close',
    of: 'of',
    create: 'Create a stay with guidance',
    accompany: 'Guide me step by step',
    topics: {
      day: tip(
        'Who will be here on {example}?',
        'Select this number on the calendar to see who arrives, leaves or stays that day. Selecting the background of that date opens the same summary.',
      ),
      booking: tip(
        'A stay for {example}',
        'Select the name to see dates, the owner and transfers. You can also check pricing and payments there when available.',
      ),
      count: tip(
        'How many cats will be here?',
        'The total counts each cat once, even if they arrive and leave on the same day. Select it to see names and times.',
      ),
      movement: tip(
        'Arrivals and departures for {example}',
        'Blue ↓ marks a scheduled arrival and orange ↑ a departure. Select the name for stay details.',
      ),
      views: tip(
        'Three views of the month',
        `Use “${modes['daily-labels'].label}” to see names and “${modes['daily-counts'].label}” to count the cats. In “${modes['entry-exit-markers'].label}”, look for ↓ on scheduled arrivals and ↑ on departures.`,
      ),
      prep: tip(
        'Before the cats arrive',
        'Open this list to check what needs doing before upcoming arrivals. The date tells you the last day included.',
      ),
      quote: tip(
        'Someone asked for a price?',
        'Work out a price without booking. If the family confirms, use the quote to create the stay with the details you already entered.',
      ),
      filters: tip(
        'Find a stay',
        'Open filters to focus on one family, cat or period. If a name is missing, check which statuses are selected.',
      ),
      states: tip(
        'Missing a stay?',
        `Only selected statuses appear. To find a past visit, select “${stays.status['checked-out']}”. Results change immediately.`,
      ),
      period: tip(
        'Which dates count?',
        'Enter at least one date to choose how to match stays. For example, a stay from the 8th to the 12th overlaps the 10th even though it starts and ends on other dates.',
      ),
      events: tip(
        'When did the change happen?',
        'These dates refer to the action itself. If someone corrected a January stay yesterday, look for the change under yesterday’s date.',
      ),
      visit: tip(
        'When was the cat here?',
        'These dates refer to the stay itself. You can combine them with the date someone made a change.',
      ),
      payments: tip(
        'Payments and balances',
        `${payments.received} lists the payments you took. ${payments.outstanding} shows stays with a balance and stays still waiting for a price.`,
      ),
      paymentMonth: tip(
        'Which month should I check?',
        `A deposit received in March for an April stay appears in March under ${payments.received}. Look under April in ${payments.outstanding} for any remaining balance.`,
      ),
      arrivalRange: tip(
        'Plan for upcoming arrivals',
        'Open this setting to choose how far ahead to look. Zero covers the rest of today.',
      ),
      estimate: tip(
        'Prepare a quote',
        'Enter the dates, times and number of cats. You can estimate the price before asking the family for more details.',
      ),
      proposal: tip(
        'Check what the family sent',
        'Open each cat’s form to compare the details. Changes reach the profile only after you approve them.',
      ),
      owner: tip(
        'Has this family stayed before?',
        'Search for the owner by name and select them to see their cats. You can add a new owner here too.',
      ),
      cats: tip(
        'Which cats are coming together?',
        'Select all cats sharing the owner and dates. You can add a missing cat without losing your work.',
      ),
      dates: tip(
        'When do they arrive and leave?',
        'Confirm dates and times with the family. Use separate stays for cats arriving or leaving at different times.',
      ),
      transfer: tip(
        'Are you providing transport?',
        'Enable transfers if you handle transport. Both journeys start selected. Keep only the ones you will make.',
      ),
      price: tip(
        'Already agreed a price?',
        'You can save the stay and set a price later. If you have agreed a price, check the final amount before saving.',
      ),
      agreement: tip(
        'The agreed amount',
        'Use the suggestion as a reference. The final price is what gets saved. Check any extras before confirming.',
      ),
      deposit: tip(
        'Received a deposit?',
        'Enter only money already received, along with the payment date. Leave this blank if there has been no payment.',
      ),
    },
  };
}
export type HelpTopic = keyof ReturnType<typeof es>['topics'];
export const GUIDE_TEXT: Record<AppLanguage, typeof es> = { es, en };
