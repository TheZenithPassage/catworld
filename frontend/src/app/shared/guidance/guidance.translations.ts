import type { AppTranslations } from '../../core/i18n/app-translations';
import type { AppLanguage } from '../../core/i18n/app-language';
import { STAY_QUOTE_TRANSLATIONS } from '../../features/stays/components/stay-quote-pricing/stay-quote.translations';

function tip(title: string, body: string, groupBody?: string) {
  return { title, body, groupBody };
}

function es({ calendar, monthlyPayments: payments, stays, owners }: AppTranslations) {
  const modes = calendar.displayModes.options;
  const dayAroundStay =
    'Si elegís el recuadro del día fuera de los nombres, se abre el resumen. Ahí ves qué gatos llegan, cuáles se quedan y cuáles se van, con los horarios previstos.';
  return {
    welcome: {
      menu: 'Volver a la bienvenida',
      title: 'Te damos la bienvenida a CatWorld',
      body: 'En este calendario podés ver qué gatos vienen cada día y anotar nuevas reservas.',
      question: '¿Qué es una estadía?',
      definition:
        'Es el tiempo que un gato pasa en la guardería, desde que llega hasta que se va. Los gatos de una misma familia pueden compartirla si vienen juntos.',
      start: 'Conocer el calendario',
      skip: 'Explorar por mi cuenta',
    },
    amounts: 'Entender los importes',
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
    collapse: 'Reducir ayuda',
    expand: 'Ampliar ayuda',
    topics: {
      catLookup: tip(
        'Encontrá la ficha correcta',
        'Si dos gatos se llaman igual, compará el nombre del dueño antes de abrir la ficha. Desde ahí podés revisar su salud y los cuidados que necesita.',
      ),
      vetLookup: tip(
        'Actualizá el contacto veterinario',
        'Buscá por nombre y abrí la ficha para editar el contacto. Si varios gatos tienen el mismo veterinario, todos consultan esta ficha.',
      ),
      ownerLookup: tip(
        'Encontrá los datos de una familia',
        'Buscá al dueño por nombre y abrí su ficha. Desde ahí podés consultar sus datos de contacto y los gatos de la familia.',
      ),
      ownerContact: tip(
        '¿Cómo contactás a la familia?',
        'Anotá en el teléfono principal el número que usás para coordinar la estadía. Si te dejan otro número, guardá también el nombre de quien atendería.',
      ),
      catProfile: tip(
        'Prepará la ficha para cada visita',
        'Vinculá al gato con su dueño para encontrarlo al reservar. Anotá sus cuidados habituales en la ficha y dejá los detalles de una visita en su estadía.',
      ),
      vetProfile: tip(
        'Dejá a mano los datos del veterinario',
        'Anotá el teléfono y la dirección que usarías si un gato necesita atención durante su estadía. Podés vincular esta ficha a varios gatos.',
      ),
      privatePhotos: tip(
        'Guardá comprobantes en la ficha',
        'Usá esta galería privada para fotos de vacunas u otros comprobantes. Si agregás o quitás una imagen, el cambio se aplica cuando guardás la ficha.',
      ),
      deceasedRecord: tip(
        'Registrar el fallecimiento',
        'Marcá el fallecimiento al actualizar la ficha. El estado se muestra junto al nombre y la ficha queda disponible para consultar su historial.',
      ),
      taskBuckets: tip(
        'Retomá un pendiente resuelto',
        'Buscá la tarea en «Resueltos» y reabrila si todavía queda algo por hacer. Vuelve al grupo que corresponde según su fecha límite.',
      ),
      ratePeriods: tip(
        '¿Desde cuándo rige una tarifa?',
        'Para sugerir un precio de alojamiento, CatWorld toma la tarifa del período que cubre más noches. Si dos períodos cubren la misma cantidad, podés elegir. Agregá un período cuando cambien las tarifas.',
      ),
      clearRates: tip(
        '¿Qué pasa si quitás una tarifa?',
        'Quitala si dejás de ofrecer ese precio. CatWorld ya no puede sugerir ese importe para la categoría y el período elegidos. Los acuerdos guardados conservan su importe.',
      ),
      catalogOptions: tip(
        'Mantené las opciones de la ficha',
        'Usá el catálogo para ofrecer el mismo nombre al cargar una raza, un alimento o un antiparasitario. Las variedades de alimento se organizan dentro de su marca.',
      ),
      catalogRemoval: tip(
        '¿Cuándo conviene ocultar una opción?',
        'Ocultala para que deje de ofrecerse en nuevas cargas y siga figurando en las fichas que ya la usan. Podés volver a mostrarla. Eliminarla es definitivo y solo se permite si no está en uso.',
      ),
      accountRole: tip(
        'Elegí el acceso de la cuenta',
        'Usá el rol de personal para el trabajo diario y reservá el rol de administrador para quien necesite gestionar cuentas u otras funciones restringidas.',
      ),
      accountAccess: tip(
        '¿Necesitás retirar el acceso?',
        'Deshabilitá la cuenta para impedir que se use y conservar la posibilidad de habilitarla de nuevo. Eliminar la cuenta es definitivo. Cambiá el rol si la persona sigue trabajando y necesita otros permisos.',
      ),
      adjustAgreement: tip(
        'Corregí el importe acordado',
        'Usá esta acción si cambió el acuerdo con la familia o si el importe quedó mal anotado. La corrección queda en el historial y el saldo se actualiza con los pagos registrados.',
      ),
      quoteAdjustment: tip(
        '¿Querés ajustar el presupuesto?',
        'Podés redondear el total o ingresar otro importe, por ejemplo, para ofrecer un descuento. Elegí el motivo para que el ajuste se vea junto al precio final.',
      ),
      extendStay: tip(
        '¿La familia vuelve más tarde?',
        'Abrí la estadía para revisar la salida prevista. Si cambia la cantidad de noches, solo quien administra la guardería puede guardar las nuevas fechas. El calendario se actualiza al guardar. Si también cambió el precio acordado, se corrige en Precio y pagos.',
      ),
      cancelStay: tip(
        'Cuando una visita no va a ocurrir',
        'Cancelá la estadía si la familia ya no viene. Queda marcada como cancelada en el historial y libera esas fechas para los gatos de la reserva.',
      ),
      deleteRecord: tip(
        'Antes de eliminar un registro',
        'Usá la eliminación permanente para un registro que no debería existir, por ejemplo, un duplicado. Después de confirmar ya no lo podés recuperar.',
      ),
      takePayment: tip(
        'Anotá un pago recibido',
        'Registrá el importe y la fecha en que recibiste el dinero. El pago aparece en el historial y se descuenta del saldo cuando hay un precio acordado.',
      ),
      voidPayment: tip(
        '¿Cuándo conviene anular un pago?',
        'Anulá un pago registrado por error para sacarlo del total cobrado. Sigue en el historial con estado «Anulado». Si solo quedó mal un dato, podés editarlo.',
      ),
      deletePayment: tip(
        'Eliminar un pago del historial',
        'Usá esta opción para retirar de forma definitiva un pago que no debería estar en la estadía. Si era un pago activo, también cambia el total cobrado.',
      ),
      prepareArrival: tip(
        'Revisá qué falta antes de recibirlos',
        'Abrí la ficha del gato si necesitás revisar sus vacunas o sus datos. Si la familia ya mandó una ficha, podés revisar el envío desde el aviso.',
      ),
      approveProposal: tip(
        '¿Qué pasa al aprobar o descartar?',
        'Al aprobar, solo se guardan en la ficha los cambios que elegiste. Descartá un envío si no corresponde aplicarlo. Sale de la lista de pendientes.',
      ),
      replaceInvitation: tip(
        '¿La familia perdió el enlace?',
        'Si reemplazás el enlace, compartí el nuevo con la familia. Desactivalo si ya no necesitás que la familia mande datos. En ambos casos el enlace anterior deja de abrir la ficha.',
      ),
      requestFields: tip(
        'Pedí lo que falta de cada gato',
        'Marcá los datos que la familia tiene que completar o actualizar. Para informar una dosis, la familia necesita adjuntar un comprobante. Una foto sirve para ambas vacunas si muestra las dos.',
      ),
      day: tip(
        '¿Qué pasa el {example}?',
        'Al elegir el día se abre su resumen. Ahí podés ver quiénes llegan, quiénes se van y qué gatos se quedan en la guardería.',
      ),
      booking: tip(
        'La estadía de {example}',
        'La estadía aparece así en cada día de la visita. Al elegir el nombre, ves cuándo llega y cuándo se va, quién es el dueño y si hay traslados.',
        dayAroundStay,
      ),
      count: tip(
        '¿Cuántos gatos hay ese día?',
        'Cada gato se cuenta una sola vez por día. La flecha ↓ indica cuántos llegan y la flecha ↑ cuántos se van. Al elegir el total, ves los nombres y los horarios.',
      ),
      movement: tip(
        'La estadía de {example}',
        'Las entradas previstas aparecen en azul a la izquierda y las salidas en naranja a la derecha. Al elegir el nombre, ves la estadía.',
        dayAroundStay,
      ),
      bookingActions: tip(
        'De la consulta a la reserva',
        `Con «${calendar.actions.quote}» podés calcular un precio sin reservar. Si ya sabés quién viene y cuándo, «${calendar.actions.createStay}» te permite anotar la reserva aunque todavía no hayas acordado el precio.`,
      ),
      findStay: tip(
        '¿Buscás una reserva?',
        `Podés buscar por el nombre del gato o del dueño. Cuando elegís un nombre de la lista y usás «${stays.filters.apply}», aparecen las estadías que coinciden.`,
      ),
      history: tip(
        '¿Quién hizo el cambio?',
        'Si cambió el saldo de una estadía, acá podés averiguar si alguien corrigió el precio o anuló un pago. Al abrir el cambio ves quién lo hizo y cuándo.',
      ),
      share: tip(
        'Cómo compartir una ficha',
        `Al buscar al dueño y abrir sus datos, vas a encontrar «${owners.detail.requestIntake}». Ahí podés preparar un enlace para que la familia registre un gato o te mande los comprobantes de las vacunas.`,
      ),
      pending: tip(
        'Todavía falta definir el precio',
        'La reserva ya está guardada. El precio queda pendiente hasta que se confirme el importe acordado con la familia.',
      ),
      agreed: tip(
        'El precio de la estadía',
        'Este es el importe total que se acordó con la familia. Incluye lo que ya pagó.',
      ),
      paid: tip(
        '¿Cuánto pagó la familia?',
        'Acá se suman los pagos registrados, incluida la seña si la hubo. Los pagos anulados quedan fuera del total.',
      ),
      pendingBalance: tip(
        '¿Y si ya recibiste una seña?',
        'La seña cuenta como pago. Cuando se confirme el precio, vas a ver cuánto queda por cobrar.',
      ),
      balance: tip(
        '¿Cuánto falta cobrar?',
        'Es lo que queda del precio acordado después de descontar los pagos. Si figura cero, la estadía ya está saldada.',
      ),
      views: tip(
        'Tres formas de mirar el mes',
        `En «${modes['daily-labels'].label}» ves los nombres. «${modes['daily-counts'].label}» te dice cuántos gatos hay. En «${modes['entry-exit-markers'].label}» ves solo quién llega y quién se va. Elegí el día para ver su resumen o un nombre para abrir la estadía.`,
      ),
      prep: tip(
        'Antes de que lleguen',
        'Esta lista te muestra qué falta preparar para las próximas llegadas. La fecha indica hasta qué día se incluyen los ingresos.',
      ),
      quote: tip(
        '¿Te preguntaron cuánto sale?',
        `Podés calcular un precio sin reservar. Si la familia confirma, elegí «${STAY_QUOTE_TRANSLATIONS.es.book}» en la cotización para crear la estadía con los datos que ya ingresaste.`,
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
        'Cuando indicás una fecha, podés elegir qué estadías incluir. Por ejemplo, una estadía del 8 al 12 coincide con el día 10 aunque no empiece ni termine ese día.',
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
        'Activá Traslados si te ocupás del viaje y marcá los trayectos que vas a hacer.',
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
  owners,
}: AppTranslations): ReturnType<typeof es> {
  const modes = calendar.displayModes.options;
  const dayAroundStay =
    'Selecting anywhere else in the day opens its summary. You’ll see which cats are arriving, staying or leaving, with scheduled times.';
  return {
    welcome: {
      menu: 'Show the welcome again',
      title: 'Welcome to CatWorld',
      body: 'Your calendar shows which cats will be here each day. You can also make new bookings here.',
      question: 'What’s a stay?',
      definition:
        'A stay covers the time a cat spends with us, from arrival to departure. Cats from the same family can share a stay if they come together.',
      start: 'Explore the calendar',
      skip: 'Look around on my own',
    },
    amounts: 'Understand the amounts',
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
    collapse: 'Minimize help',
    expand: 'Expand help',
    topics: {
      catLookup: tip(
        'Find the right cat',
        'If two cats share a name, check the owner before opening the profile. The profile keeps the cat’s health and care details together.',
      ),
      vetLookup: tip(
        'Update a veterinary contact',
        'Search by name and open the profile to edit the contact. Cats with the same vet all refer to this profile.',
      ),
      ownerLookup: tip(
        'Find a family’s details',
        'Search by the owner’s name and open their profile. You can find their contact details and see which cats belong to the family.',
      ),
      ownerContact: tip(
        'How do you reach the family?',
        'Use the primary phone for the person who coordinates the stay. If the family gives you another number, record whose number it is.',
      ),
      catProfile: tip(
        'Keep care details ready for each visit',
        'Link the cat to its owner so you can find it when booking. Keep routine care in the profile and details for a particular visit in the stay.',
      ),
      vetProfile: tip(
        'Keep the vet’s details handy',
        'Record the number you would call and the address you would go to if a cat needed care while boarding. You can link this contact to several cats.',
      ),
      privatePhotos: tip(
        'Keep records in the profile',
        'Use this private gallery for photos of vaccination records or other documents. Adding or removing an image takes effect when you save the profile.',
      ),
      deceasedRecord: tip(
        'Record a death',
        'Mark the death when updating the profile. The status appears next to the name and the profile stays available for looking up its history.',
      ),
      taskBuckets: tip(
        'Pick up a resolved task',
        'Find the task under “Resolved” and reopen it if there’s more to do. It returns to the group that matches its due date.',
      ),
      ratePeriods: tip(
        'When does a rate take effect?',
        'The suggested accommodation price uses the rate from the period that covers the most nights. If two periods cover the same number, you can choose. Add a period when rates change.',
      ),
      clearRates: tip(
        'What happens if you clear a rate?',
        'Clear a rate when you stop offering that price. CatWorld can no longer suggest that amount for the selected category and period. Saved agreements keep their amounts.',
      ),
      catalogOptions: tip(
        'Keep profile options consistent',
        'Use the catalog to offer consistent names for breeds, foods and deworming products. Food varieties are organized by brand.',
      ),
      catalogRemoval: tip(
        'When should I hide an option?',
        'Hide an option to remove it from new selections while keeping it on profiles that already use it. You can show it again later. Deleting is permanent and requires the option to be unused.',
      ),
      accountRole: tip(
        'Choose the account’s access',
        'Use the staff role for day-to-day work and give the administrator role to people who need to manage accounts or use other restricted features.',
      ),
      accountAccess: tip(
        'Need to remove access?',
        'Disable the account to prevent someone from using it while keeping the option to re-enable it. Deleting the account is permanent. Change its role if the person still works here and needs different permissions.',
      ),
      adjustAgreement: tip(
        'Correct the agreed price',
        'Use this when the agreement changed or the wrong amount was entered. The correction stays in the history and the balance updates using recorded payments.',
      ),
      quoteAdjustment: tip(
        'Want to adjust the quote?',
        'You can round the total or enter a different amount, for example to offer a discount. Choose a reason so the adjustment appears alongside the final price.',
      ),
      extendStay: tip(
        'Is the family returning later?',
        'Open the stay to check the scheduled departure. If the number of nights changes, only an administrator can save the new dates. Saving updates the calendar. If the agreed price also changed, it can be corrected in Price and payments.',
      ),
      cancelStay: tip(
        'When a visit will not happen',
        'Cancel the stay when the family is no longer coming. It remains in the history as cancelled and frees those dates for the booked cats.',
      ),
      deleteRecord: tip(
        'Before deleting a record',
        'Use permanent deletion for an entry that should never have been there, such as a duplicate. Once you confirm, you can’t recover it.',
      ),
      takePayment: tip(
        'Record a payment you received',
        'Enter the amount and the date you received the money. The payment appears in the history and reduces the balance once a price is agreed.',
      ),
      voidPayment: tip(
        'When should I void a payment?',
        'Void a payment recorded in error to take it out of the amount collected. It stays in the history as “Voided”. If only a detail is wrong, you can edit it.',
      ),
      deletePayment: tip(
        'Delete a payment from the history',
        'Use this to permanently remove a payment that should not be on the stay. Deleting an active payment also changes the amount collected.',
      ),
      prepareArrival: tip(
        'Check what’s needed before arrival',
        'Open the cat’s profile to check vaccinations or other details. If the family has already sent a form, follow the notice to review the submission.',
      ),
      approveProposal: tip(
        'What happens when I approve or dismiss a submission?',
        'Approving saves the changes you selected to the profile. Dismiss a submission when it should not be applied. It leaves the review queue.',
      ),
      replaceInvitation: tip(
        'Has the family lost the link?',
        'If you replace the link, share the new one with the family. Deactivate the link when you no longer need information from them. Either action makes the old link stop working.',
      ),
      requestFields: tip(
        'Request what each cat needs',
        'Select the information the family should add or update. The family needs to attach evidence for a dose they report. One photo can cover both vaccinations if it shows both.',
      ),
      day: tip(
        'What’s happening on {example}?',
        'Choosing a day opens its summary. It shows which cats are arriving, staying or leaving, with scheduled times.',
      ),
      booking: tip(
        'A stay for {example}',
        'The name appears on each day of the visit. Selecting it shows arrival and departure dates, the owner and any transfers.',
        dayAroundStay,
      ),
      count: tip(
        'How many cats will be here?',
        'Each cat counts once per day. The ↓ shows how many are arriving and the ↑ how many are leaving. Selecting the total shows names and times.',
      ),
      movement: tip(
        'A stay for {example}',
        'Scheduled arrivals appear in blue on the left and departures in orange on the right. Selecting a name shows the stay details.',
        dayAroundStay,
      ),
      bookingActions: tip(
        'From a quote to a booking',
        `“${calendar.actions.quote}” lets you work out a price without booking. If you already know who’s coming and when, “${calendar.actions.createStay}” lets you book before agreeing a price.`,
      ),
      findStay: tip(
        'Looking for a booking?',
        `You can search for the cat or owner by name. Choosing a match and selecting “${stays.filters.apply}” shows the relevant stays.`,
      ),
      history: tip(
        'Who made the change?',
        'If a balance changed, you can check whether someone corrected a price or voided a payment. Opening the change shows who made it and when.',
      ),
      share: tip(
        'How to share a form',
        `The owner’s details include “${owners.detail.requestIntake}”. It lets you prepare a link so the family can register a cat or send vaccination records.`,
      ),
      pending: tip(
        'The price is still open',
        'The booking is saved. The price stays open until the amount agreed with the family is confirmed.',
      ),
      agreed: tip(
        'The price of the stay',
        'This is the full amount agreed with the family, including anything they’ve already paid.',
      ),
      paid: tip(
        'How much has the family paid?',
        'This total includes the deposit and other recorded payments. It excludes voided payments.',
      ),
      pendingBalance: tip(
        'What if the family paid a deposit?',
        'The deposit counts as a payment. Once the price is confirmed, you’ll see how much is left to collect.',
      ),
      balance: tip(
        'How much is left to collect?',
        'This is the agreed price minus payments already made. A zero balance means the stay is paid in full.',
      ),
      views: tip(
        'Three views of the month',
        `Use “${modes['daily-labels'].label}” to see names and “${modes['daily-counts'].label}” to count the cats. In “${modes['entry-exit-markers'].label}”, you see just the arrivals and departures. Choose a day to see its summary or a name to open the stay.`,
      ),
      prep: tip(
        'Before the cats arrive',
        'This list shows what needs doing before upcoming arrivals. The date tells you the last day included.',
      ),
      quote: tip(
        'Someone asked for a price?',
        `Work out a price without booking. If the family confirms, choose “${STAY_QUOTE_TRANSLATIONS.en.book}” in the quote to create the stay with the details you already entered.`,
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
        'Once you enter a date, you can choose how to match stays. For example, a stay from the 8th to the 12th overlaps the 10th even though it starts and ends on other dates.',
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
        'Enable Transfers if you handle transport and select the trips you will make.',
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
