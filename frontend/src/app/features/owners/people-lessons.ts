import { CATS_TRANSLATIONS } from '../../core/i18n/translations/cats.translations';
import { STAYS_TRANSLATIONS } from '../../core/i18n/translations/stays.translations';
import { VETS_TRANSLATIONS } from '../../core/i18n/translations/vets.translations';
import type { Exercise, Instruction, LessonContext, Target } from '../../core/practice/lesson';
import { normalizeSearchText } from '../../core/search/search-text.util';

function fieldValue(ctx: LessonContext, key: string): string {
  const field = ctx.find(key);
  return field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement
    ? field.value
    : '';
}

function findRecord(
  ctx: LessonContext,
  entity: 'owner' | 'cat' | 'vet',
  id: string,
  name: string,
  searchBody: string,
  openBody: string,
): Instruction[] {
  const search = `${entity}-search`;
  const detail = entity === 'cat' ? `family-cat-detail:${id}` : `${entity}-detail-${id}`;
  const row = `${entity}-row-${id}`;
  const fullName = normalizeSearchText(name);
  const knownTerms = [fullName, ...fullName.split(' ')];
  return [
    {
      body: searchBody,
      target: search,
      done: () =>
        knownTerms.includes(normalizeSearchText(fieldValue(ctx, search))) && !!ctx.find(row),
    },
    {
      body: openBody,
      target: () => ctx.find(row) ?? ctx.find(search),
      extra: [() => (ctx.find(row) ? ctx.find(search) : null)],
      done: () => !!ctx.find(detail),
    },
  ];
}

function closeRecord(ctx: LessonContext, body: string, context: Target[]): Instruction {
  return {
    body,
    target: 'entity-close',
    context,
    done: () => !ctx.find('entity-close'),
  };
}

function includesNote(value: unknown, note: string): boolean {
  if (typeof value !== 'string') return false;
  const expected = normalizeSearchText(note).replace(/\.$/, '');
  return value
    .split(/[.!?\n]+/)
    .some((sentence) => normalizeSearchText(sentence).replace(/\s+/g, ' ') === expected);
}

const findFamily: Exercise = {
  id: 'look-up-family-history',
  section: 'owners',
  episode: 'family-record',
  route: () => '/owners',
  navigate: true,
  title: { es: 'Encontrar una familia', en: 'Find a family' },
  steps: (ctx) => {
    const { data, es } = ctx;
    const { ownerId, ownerName, catName, previousStayId } = data;
    const ownerDetail = `owner-detail-${ownerId}`;
    const ownerNameField = `owner-name-${ownerId}`;
    const previousStay = `stay-detail-${previousStayId}`;
    const stayField = (key: string) => () =>
      ctx.find(previousStay)?.querySelector<HTMLElement>(`[data-practice="${key}"]`);
    const stayNights = stayField('stay-nights');
    return [
      ...findRecord(
        ctx,
        'owner',
        ownerId,
        ownerName,
        es
          ? `${catName} vuelve pronto a la guardería. Buscá a ${ownerName} para encontrar la ficha de su familia.`
          : `${catName} is coming back soon. Search for ${ownerName} to find her family’s record.`,
        es ? 'Abrí la ficha de la familia.' : 'Open the family’s record.',
      ),
      {
        target: `owner-phone-${ownerId}`,
        context: [ownerNameField],
        body: es
          ? `En la ficha de ${ownerName} tenés a mano su teléfono. También podés consultar las visitas de ${catName}.`
          : `${ownerName}’s record keeps her phone number handy. You can also look up ${catName}’s visits here.`,
      },
      {
        target: `owner-stay-${previousStayId}`,
        context: [ownerNameField],
        body: es
          ? `Abrí la visita anterior de ${catName} para consultar cuándo se quedó con nosotros.`
          : `Open ${catName}’s previous visit to see when she stayed with us.`,
        done: () => !!stayNights(),
      },
      {
        target: 'entity-back',
        context: [
          stayField('stay-scheduled-arrival'),
          stayField('stay-scheduled-departure'),
          stayNights,
        ],
        body: es
          ? `Fijate cuándo llegó ${catName}, cuándo se fue y cuántas noches se quedó. Cuando termines, volvé a la ficha de ${ownerName}.`
          : `Check when ${catName} arrived, when she left and how many nights she stayed. When you’re ready, go back to ${ownerName}’s record.`,
        done: () => !!ctx.find(ownerDetail),
      },
      closeRecord(
        ctx,
        es
          ? 'Cerrá la ficha para volver a la búsqueda.'
          : 'Close the record to return to your search.',
        [ownerNameField, `owner-stay-${previousStayId}`],
      ),
    ];
  },
};

const chooseFamily: Exercise = {
  id: 'choose-family-for-stay',
  section: 'owners',
  episode: 'choose-family',
  drill: 'task:choose-family',
  optional: true,
  route: () => '/stays/new',
  title: { es: 'Elegir un Dueño y su gato', en: 'Choose a family and their cat' },
  steps: (ctx) => {
    const { es, data } = ctx;
    const copy = STAYS_TRANSLATIONS[es ? 'es' : 'en'].create;
    const { catId, catName, ownerId, ownerName } = data;
    const catOption = `stay-cat-option-${catId}`;
    return [
      {
        target: 'stay-owner-lookup',
        extra: [`lookup-option-${ownerId}`],
        body: es
          ? `Para preparar una reserva para ${catName}, buscá a ${ownerName} en «${copy.owner}» y elegila en las sugerencias.`
          : `To prepare a booking for ${catName}, search for ${ownerName} in “${copy.owner}” and select her from the suggestions.`,
        done: () => !!ctx.find(catOption),
      },
      {
        target: catOption,
        context: ['stay-cat-selection-family'],
        body: es
          ? `Ahora aparecen los gatos de la familia. Marcá a ${catName} para incluirla en la reserva.`
          : `The family’s cats are now available. Select ${catName} to add her to the booking.`,
        done: () => !!ctx.find(`stay-cat-selected-${catId}`),
      },
      {
        target: catOption,
        context: ['stay-cat-selection-family'],
        body: es
          ? `${catName} quedó marcada entre los gatos de ${ownerName}. En una reserva, ahora podrías indicar cuándo llega y cuándo se va.`
          : `${catName} is ticked in ${ownerName}’s list of cats. In a booking, you’d now be ready to enter when she arrives and leaves.`,
      },
    ];
  },
};

const reviewCat: Exercise = {
  id: 'review-and-update-cat-care',
  section: 'cats',
  episode: 'cat-care-record',
  route: () => '/cats',
  navigate: true,
  title: { es: 'Preparar el cuidado de un gato', en: 'Plan a cat’s care' },
  steps: (ctx) => {
    const { es, data } = ctx;
    const copy = CATS_TRANSLATIONS[es ? 'es' : 'en'].form;
    const { catId, catName, ownerName, vetId, vetName } = data;
    const catDetail = `family-cat-detail:${catId}`;
    const vetContact = `cat-vet-contact-${vetId}`;
    const savedCare = () => {
      const instructions = ctx.find('cat-care-instructions');
      return instructions && hasCareNote(instructions.querySelector('dd')?.textContent)
        ? instructions
        : null;
    };
    const careNote = es
      ? 'Dejar el plato junto al refugio.'
      : 'Put the food bowl next to her hiding spot.';
    const currentNote = data['careInstructions'];
    const hasCareNote = (value: unknown) =>
      includesNote(value, currentNote) && includesNote(value, careNote);
    const vetSelected = () => ctx.find('cat-vet-lookup')?.dataset['practiceSelected'] === vetId;
    return [
      ...findRecord(
        ctx,
        'cat',
        catId,
        catName,
        es
          ? `Buscá a ${catName} para repasar cómo cuidarla durante la estadía.`
          : `Search for ${catName} to review what she needs during her stay.`,
        es
          ? `Abrí la ficha de ${catName} de ${ownerName}.`
          : `Open the profile for ${ownerName}’s cat, ${catName}.`,
      ),
      {
        target: 'cat-profile-photo',
        context: [catDetail],
        optional: true,
        body: es
          ? `El retrato te ayuda a reconocer a ${catName} en la ficha y en el listado.`
          : `The profile photo helps you recognize ${catName} here and in the list.`,
      },
      {
        target: 'cat-care',
        context: [catDetail],
        body: es
          ? `Antes de que llegue ${catName}, fijate qué alimento usa y cómo conviene servírselo.`
          : `Before ${catName} arrives, check what she eats and how to serve it.`,
      },
      {
        target: 'cat-health',
        context: [catDetail],
        body: es
          ? `En Salud podés consultar cuándo vacunaron a ${catName} antes de preparar otra visita.`
          : `Under Health, you can check when ${catName} was vaccinated before preparing another visit.`,
      },
      {
        target: () => ctx.find('cat-gallery')?.querySelector<HTMLElement>('[data-photo-id]'),
        optional: true,
        body: es
          ? 'La galería guarda fotos de referencia junto a la ficha. Por ejemplo, podés guardar una foto del envase para reconocer el alimento.'
          : 'The gallery keeps reference photos together with the profile. For example, a photo of the packaging can help you recognize the food.',
      },
      {
        target: () => ctx.find('family-cat-edit') ?? ctx.find('cat-edit-footer'),
        extra: [() => (ctx.find('family-cat-edit') ? ctx.find('cat-edit-footer') : null)],
        body: es
          ? `${ownerName} nos dio una indicación para la comida y nos contó quién atiende a ${catName}. Abrí la edición de la ficha para anotarlo.`
          : `${ownerName} shared a feeding instruction and the name of ${catName}’s vet. Open the profile for editing to record both.`,
        done: () => !!ctx.find('cat-vet-lookup'),
      },
      {
        target: 'cat-vet-lookup',
        extra: [`lookup-option-${vetId}`],
        body: es
          ? `Buscá a ${vetName} en «${copy.vet}» y elegila en las sugerencias para vincular su ficha.`
          : `Search for ${vetName} in “${copy.vet}” and select her from the suggestions to link her record.`,
        done: vetSelected,
      },
      {
        target: 'cat-care-input',
        body: es
          ? `En «${copy.careInstructions}», conservá la rutina que ya figura y agregá al final «${careNote}»`
          : `In “${copy.careInstructions}”, keep the existing routine and add “${careNote}” at the end.`,
        done: () => hasCareNote(fieldValue(ctx, 'cat-care-input')),
      },
      {
        target: () => ctx.find('cat-editor-header-save') ?? ctx.find('cat-editor-save'),
        extra: [() => (ctx.find('cat-editor-header-save') ? ctx.find('cat-editor-save') : null)],
        context: ['cat-care-input', 'cat-vet-lookup'],
        body: es
          ? `Guardá los cambios de ${catName}.`
          : `Save the changes to ${catName}’s profile.`,
        saved: {
          method: 'PUT',
          path: new RegExp(`^/cats/${catId}$`),
          accept: (body) => {
            const cat = body as { vetId?: string; careInstructions?: string } | null;
            return cat?.vetId === vetId && hasCareNote(cat.careInstructions);
          },
        },
      },
      {
        target: savedCare,
        context: [catDetail, vetContact],
        body: es
          ? `La indicación nueva de ${catName} quedó junto a su rutina de comida. Fijate cómo quedó escrita para la próxima visita.`
          : `${catName}’s new instruction is alongside her feeding routine. Check how it will read at her next visit.`,
      },
      closeRecord(
        ctx,
        es
          ? `En la ficha de ${catName} ya figura ${vetName}. Desde su nombre podés abrir el contacto cuando lo necesites. Cerrá la ficha para volver al listado.`
          : `${vetName} now appears on ${catName}’s profile. You can open her contact details from her name whenever you need them. Close the profile to return to the list.`,
        [vetContact, catDetail],
      ),
    ];
  },
};

const findVet: Exercise = {
  id: 'find-veterinary-contact',
  section: 'vets',
  episode: 'veterinary-contact',
  route: () => '/vets',
  navigate: true,
  title: { es: 'Consultar un contacto veterinario', en: 'Find a veterinary contact' },
  steps: (ctx) => {
    const { es, data } = ctx;
    const { vetId, vetName } = data;
    return [
      ...findRecord(
        ctx,
        'vet',
        vetId,
        vetName,
        es ? `Buscá a ${vetName} en Veterinarios.` : `Search for ${vetName} in Vets.`,
        es
          ? 'Abrí su ficha para ver dónde atiende.'
          : 'Open her record to find her practice address.',
      ),
      closeRecord(
        ctx,
        es
          ? `Buscá el domicilio y el teléfono de ${vetName}. Podés volver al listado cuando termines de consultar el contacto.`
          : `Look up ${vetName}’s address and phone number. When you’re done with the contact, you can return to the list.`,
        [`vet-name-${vetId}`, `vet-phone-${vetId}`, `vet-address-${vetId}`],
      ),
    ];
  },
};

const editVet: Exercise = {
  id: 'update-veterinary-contact',
  section: 'vets',
  episode: 'edit-veterinary-contact',
  drill: 'task:edit-vet',
  optional: true,
  route: () => '/vets',
  title: { es: 'Actualizar una ficha veterinaria', en: 'Update a veterinary contact' },
  steps: (ctx) => {
    const { es, data } = ctx;
    const copy = VETS_TRANSLATIONS[es ? 'es' : 'en'].form;
    const { vetId, vetName } = data;
    const note = es ? 'Atiende con turno previo.' : 'Sees patients by appointment.';
    return [
      ...findRecord(
        ctx,
        'vet',
        vetId,
        vetName,
        es ? `Buscá a ${vetName}.` : `Search for ${vetName}.`,
        es ? 'Abrí su ficha.' : 'Open her record.',
      ),
      {
        target: () => ctx.find('entity-edit-header') ?? ctx.find('vet-edit-footer'),
        extra: [() => (ctx.find('entity-edit-header') ? ctx.find('vet-edit-footer') : null)],
        body: es
          ? `${vetName} nos contó que ahora atiende con turno previo. Abrí la edición de su ficha.`
          : `${vetName} told us she now sees patients by appointment. Open her record for editing.`,
        done: () => !!ctx.find('vet-notes-input'),
      },
      {
        target: 'vet-notes-input',
        body: es ? `Agregá en «${copy.notes}» «${note}»` : `Add “${note}” in “${copy.notes}”.`,
        done: () => includesNote(fieldValue(ctx, 'vet-notes-input'), note),
      },
      {
        target: () => ctx.find('entity-save-header') ?? ctx.find('vet-save-footer'),
        extra: [() => (ctx.find('entity-save-header') ? ctx.find('vet-save-footer') : null)],
        context: ['vet-notes-input'],
        body: es ? 'Guardá el cambio.' : 'Save the change.',
        saved: {
          method: 'PUT',
          path: new RegExp(`^/vets/${vetId}$`),
          accept: (body) => includesNote((body as { notes?: string } | null)?.notes, note),
        },
      },
      closeRecord(
        ctx,
        es
          ? `Buscá la nota sobre el turno previo en la ficha de ${vetName}. Cerrá la ficha cuando termines de revisarla.`
          : `Look for the appointment note in ${vetName}’s record. Close the record when you’ve checked it.`,
        [`vet-notes-${vetId}`, `vet-name-${vetId}`],
      ),
    ];
  },
};

export const peopleLessons: Exercise[] = [findFamily, chooseFamily, reviewCat, findVet, editVet];
