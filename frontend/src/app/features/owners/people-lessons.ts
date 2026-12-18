import type { Exercise, Instruction, LessonContext } from '../../core/practice/lesson';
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

function closeRecord(ctx: LessonContext, body: string): Instruction {
  return {
    body,
    target: 'entity-close',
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
    const previousStay = `stay-detail-${previousStayId}`;
    const stayNights = () =>
      ctx.find(previousStay)?.querySelector<HTMLElement>('[data-practice="stay-nights"]');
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
        target: ownerDetail,
        body: es
          ? 'En la ficha podés consultar el teléfono de la familia y, si lo registraste, un contacto alternativo. Más abajo están sus gatos y sus estadías.'
          : 'The record holds the family’s phone number and an alternate contact if one was recorded. Their cats and stays are listed below.',
      },
      {
        target: `owner-stay-${previousStayId}`,
        body: es
          ? `Abrí la visita anterior de ${catName} para consultar cuándo se quedó con nosotros.`
          : `Open ${catName}’s previous visit to see when she stayed with us.`,
        done: () => !!stayNights(),
      },
      {
        target: stayNights,
        body: es
          ? 'Las fechas y la cantidad de noches quedan en el detalle de la estadía. Podés consultarlas aunque la visita ya haya terminado.'
          : 'The stay record keeps the dates and the number of nights. You can look them up after the visit.',
      },
      {
        target: 'entity-back',
        body: es ? 'Volvé a la ficha de la familia.' : 'Go back to the family’s record.',
        done: () => !!ctx.find(ownerDetail),
      },
      closeRecord(
        ctx,
        es
          ? 'Cerrá la ficha para volver a la búsqueda.'
          : 'Close the record to return to your search.',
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
    const { catId, catName, ownerId, ownerName } = data;
    const catOption = `stay-cat-option-${catId}`;
    return [
      {
        target: 'stay-owner-lookup',
        extra: [`lookup-option-${ownerId}`],
        body: es
          ? `Para preparar una reserva para ${catName}, buscá a ${ownerName} en Dueño y elegila en las sugerencias.`
          : `To prepare a booking for ${catName}, search for ${ownerName} in Owner and select her from the suggestions.`,
        done: () => !!ctx.find(catOption),
      },
      {
        target: catOption,
        body: es
          ? `Ahora aparecen los gatos de la familia. Marcá a ${catName} para incluirla en la reserva.`
          : `The family’s cats are now available. Select ${catName} to add her to the booking.`,
        done: () => !!ctx.find(`stay-cat-selected-${catId}`),
      },
      {
        target: catOption,
        body: es
          ? 'Ya elegiste quién se queda. Al preparar una reserva completa, el próximo paso es indicar la llegada y la salida.'
          : 'You’ve chosen who’s staying. When making a full booking, the next step is to enter the arrival and departure dates.',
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
    const { catId, catName, ownerName, vetId, vetName } = data;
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
        target: `family-cat-detail:${catId}`,
        body: es
          ? 'El retrato sirve para reconocer a cada gato en el listado y en su ficha. Si hay uno guardado, podés abrirlo desde la miniatura.'
          : 'A profile photo helps you recognize a cat in the list and on their profile. If a photo is on file, you can open it from the thumbnail.',
      },
      {
        target: 'cat-care',
        body: es
          ? `Antes de que llegue ${catName}, podés repasar qué come, qué piedritas usa y cómo acompañarla durante la estadía.`
          : `Before ${catName} arrives, you can check what she eats, which litter she uses and how to help her settle in.`,
      },
      {
        target: 'cat-health',
        body: es
          ? 'En Salud quedan las fechas de vacunación y desparasitación. Consultalas cuando estés preparando una nueva visita.'
          : 'Health keeps vaccination and deworming dates in one place. Check them when preparing for a new visit.',
      },
      {
        target: 'cat-gallery',
        body: es
          ? 'La galería reúne fotos de referencia, por ejemplo una imagen del envase de su alimento. Esas fotos quedan junto al resto de su ficha.'
          : 'The gallery holds reference photos, such as a picture of the food packaging. They’re kept alongside the rest of the cat’s profile.',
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
          ? `Buscá a ${vetName} en Veterinario y elegila en las sugerencias para vincular su ficha.`
          : `Search for ${vetName} in Vet and select her from the suggestions to link her record.`,
        done: vetSelected,
      },
      {
        target: 'cat-care-input',
        body: es
          ? `En Indicaciones extra, conservá la rutina que ya figura y agregá al final «${careNote}»`
          : `In Extra instructions, keep the existing routine and add “${careNote}” at the end.`,
        done: () => hasCareNote(fieldValue(ctx, 'cat-care-input')),
      },
      {
        target: () => ctx.find('cat-editor-header-save') ?? ctx.find('cat-editor-save'),
        extra: [() => (ctx.find('cat-editor-header-save') ? ctx.find('cat-editor-save') : null)],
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
      closeRecord(
        ctx,
        es
          ? `Ya guardaste la indicación de ${catName} y vinculaste a su veterinaria. Cerrá la ficha para volver al listado.`
          : `You saved ${catName}’s care instruction and linked her vet. Close the profile to return to the list.`,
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
      {
        target: `vet-detail-${vetId}`,
        body: es
          ? 'Acá podés consultar el teléfono, el domicilio y la matrícula que tengas registrados. Cuando vinculás a un gato con su veterinario, también podés llegar a este contacto desde la ficha del gato.'
          : 'Here you can find the phone number, address and registration number on file. Linking a cat with their vet also makes this contact available from the cat’s profile.',
      },
      closeRecord(ctx, es ? 'Cerrá la ficha de contacto.' : 'Close the contact record.'),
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
        body: es ? `Agregá en Notas «${note}»` : `Add “${note}” in Notes.`,
        done: () => includesNote(fieldValue(ctx, 'vet-notes-input'), note),
      },
      {
        target: () => ctx.find('entity-save-header') ?? ctx.find('vet-save-footer'),
        extra: [() => (ctx.find('entity-save-header') ? ctx.find('vet-save-footer') : null)],
        body: es ? 'Guardá el cambio.' : 'Save the change.',
        saved: {
          method: 'PUT',
          path: new RegExp(`^/vets/${vetId}$`),
          accept: (body) => includesNote((body as { notes?: string } | null)?.notes, note),
        },
      },
      closeRecord(
        ctx,
        es ? 'La nota ya quedó guardada. Cerrá la ficha.' : 'Your note is saved. Close the record.',
      ),
    ];
  },
};

export const peopleLessons: Exercise[] = [findFamily, chooseFamily, reviewCat, findVet, editVet];
