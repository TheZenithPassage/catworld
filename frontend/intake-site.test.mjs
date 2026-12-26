import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';

const html = readFileSync(new URL('./intake-site/index.html', import.meta.url), 'utf8');
const script = readFileSync(new URL('./intake-site/intake.js', import.meta.url), 'utf8');
const catalog = readFileSync(new URL('./intake-site/intake.es-AR.js', import.meta.url), 'utf8');

async function openForm(t, invitation, previewOptions = {}) {
  const dom = new JSDOM(html, {
    url: 'https://fichas.example.test/#token=example',
    runScripts: 'outside-only',
  });
  t.after(() => dom.window.close());
  const { window } = dom;
  if (previewOptions.captureDateRefresh) {
    const schedule = window.setTimeout.bind(window);
    window.setTimeout = (callback, delay, ...args) => {
      if (previewOptions.captureDateRefresh(callback, delay)) return 0;
      return schedule(callback, delay, ...args);
    };
  }
  if (previewOptions.datePicker) {
    window.CSS = {
      supports: (condition) => condition === 'selector(::-webkit-calendar-picker-indicator)',
    };
    window.HTMLInputElement.prototype.showPicker = previewOptions.datePicker;
  }
  if (previewOptions.demo) window.document.querySelector('#demo-data-notice').hidden = false;
  for (const [key, value] of previewOptions.storage ?? []) window.localStorage.setItem(key, value);
  const requests = [];
  // jsdom exposes the dialog element without its native modal methods.
  window.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
    this.querySelector('[autofocus]')?.focus();
  };
  window.HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  window.Blob = Blob;
  window.FormData = FormData;
  window.fetch = async (path, options) => {
    requests.push({ path, ...options });
    if (path === '/api/intake/request') {
      const result = typeof invitation === 'function' ? invitation() : invitation;
      return result instanceof Response ? result : Response.json(result);
    }
    if (path === '/api/intake/submissions' && previewOptions.submit) {
      return previewOptions.submit();
    }
    if (path === '/api/intake/photo-preview' && previewOptions.response) {
      return previewOptions.response();
    }
    if (path.startsWith('/api/intake/photos/') && previewOptions.retainedResponse) {
      return previewOptions.retainedResponse();
    }
    return new Response(null, { status: 204 });
  };
  Object.assign(window.URL, {
    createObjectURL: () => 'blob:evidence',
    revokeObjectURL: () => {},
    ...previewOptions.urls,
  });
  window.eval(catalog.replace(/^export /, '') + '\n' + script.replace(/^import [^\n]*\n/, ''));
  await tick();
  const form = window.document.querySelector('#intake');
  return {
    window,
    form,
    requests,
    confirmPartial: async () => {
      const before = requests.length;
      window.document.querySelector('#send-partial').click();
      await tick();
      return requests.slice(before).find(({ path }) => path === '/api/intake/submissions');
    },
    entries: () => [...form.querySelectorAll('#cats > *')],
    add: () => form.querySelector('#add-cat').click(),
    submit: async () => {
      const before = requests.length;
      form.querySelector('#submit').click();
      await tick();
      return requests.slice(before).find((request) => request.path === '/api/intake/submissions');
    },
  };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

async function setOpen(disclosure, open) {
  if (disclosure.open === open) return;
  const toggled = new Promise((resolve) =>
    disclosure.addEventListener('toggle', resolve, { once: true }),
  );
  disclosure.open = open;
  await toggled;
}

function enter(window, card, key, value) {
  const input = card.querySelector(`[name="${key}"]`);
  input.value = value;
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
  return input;
}

function chooseFiles(window, input, files) {
  Object.defineProperty(input, 'files', { configurable: true, value: files });
  input.dispatchEvent(new window.Event('change', { bubbles: true }));
}

const existing = {
  catId: 'registered-cat',
  fields: { name: 'Mora' },
  requestedFields: ['foodBrand', 'foodDetail'],
};

test('keeps the native date input with or without a separate picker button', async (t) => {
  const invitation = { cats: [{ ...existing, requestedFields: ['lastRabiesDate'] }] };
  const nativeOnly = await openForm(t, invitation);
  const [nativeCard] = nativeOnly.entries();
  const nativeDate = enter(nativeOnly.window, nativeCard, 'lastRabiesDate', '2026-01-15');
  assert.equal(nativeDate.type, 'date');
  assert.equal(nativeDate.value, '2026-01-15');
  assert.equal(nativeDate.parentElement.querySelector('button'), null);

  let opened;
  const withButton = await openForm(t, invitation, {
    datePicker() {
      opened = this;
    },
  });
  const [card] = withButton.entries();
  const date = card.querySelector('[name="lastRabiesDate"]');
  const picker = date.parentElement.querySelector('button');
  assert.match(picker.getAttribute('aria-label'), /Abrir calendario/);
  picker.click();
  assert.equal(opened, date);
});

test('strict date limits follow the hotel day and refresh an open draft at midnight', async (t) => {
  const dateFields = ['birthDate', 'lastInternalDewormingDate', 'lastExternalDewormingDate'];
  let vaccineDateRange = { min: '2025-12-31', max: '2026-12-31' };
  let refreshDate;
  const portal = await openForm(
    t,
    () => ({
      cats: [
        { ...existing, requestedFields: dateFields },
        { ...existing, catId: 'year-only-cat', requestedFields: ['birthDate'] },
      ],
      vaccineDateRange,
      dateLimitsRefreshAfterMs: 1000,
    }),
    {
      captureDateRefresh(callback, delay) {
        if (delay !== 1001) return false;
        refreshDate = callback;
        return true;
      },
    },
  );
  const [exact, onlyYear] = portal.entries();
  onlyYear.querySelector('.birth-toggle input').click();
  const year = enter(portal.window, onlyYear, 'birthYear', '2027');
  const dateInputs = dateFields.map((key) => enter(portal.window, exact, key, '2027-01-01'));
  assert.ok(dateInputs.every((input) => input.max === '2026-12-31'));
  assert.equal(await portal.submit(), undefined);
  assert.ok([...dateInputs, year].every((input) => input.getAttribute('aria-invalid') === 'true'));

  vaccineDateRange = { min: '2026-01-01', max: '2027-01-01' };
  refreshDate();
  await tick();
  assert.ok(
    dateInputs.every((input) => input.max === '2027-01-01' && input.value === '2027-01-01'),
  );
  assert.equal(year.value, '2027');
  assert.ok([...dateInputs, year].every((input) => input.getAttribute('aria-invalid') === null));

  const post = await portal.submit();
  const { cats } = JSON.parse(await post.body.get('submission').text());
  assert.deepEqual(
    cats.map(({ fields }) => fields),
    [
      {
        birthDate: '2027-01-01',
        lastInternalDewormingDate: '2027-01-01',
        lastExternalDewormingDate: '2027-01-01',
      },
      { birthYear: '2027' },
    ],
  );
});

test('preserves profile dates when refreshing the limits fails and checks them again on retry', async (t) => {
  let unavailable = false;
  const portal = await openForm(t, () =>
    unavailable
      ? new Response(null, { status: 503 })
      : {
          cats: [{ ...existing, requestedFields: ['birthDate'] }],
          vaccineDateRange: { min: '2026-01-01', max: '2027-01-01' },
        },
  );
  const [card] = portal.entries();
  const input = enter(portal.window, card, 'birthDate', '2027-01-01');
  unavailable = true;
  assert.equal(await portal.submit(), undefined);
  assert.equal(input.value, '2027-01-01');
  assert.match(
    portal.window.document.body.textContent,
    /No se pudieron actualizar las fechas de la ficha/,
  );
  unavailable = false;
  const post = await portal.submit();
  const { cats } = JSON.parse(await post.body.get('submission').text());
  assert.deepEqual(cats[0].fields, { birthDate: '2027-01-01' });
});

test('lets a family update care instructions while keeping unchanged profile dates from the old clock', async (t) => {
  const fields = {
    ...existing.fields,
    birthDate: '2027-01-01',
    lastInternalDewormingDate: '2027-01-01',
    lastExternalDewormingDate: '2027-01-01',
  };
  const portal = await openForm(t, {
    cats: [
      {
        ...existing,
        fields,
        requestedFields: [
          'birthDate',
          'lastInternalDewormingDate',
          'lastExternalDewormingDate',
          'careInstructions',
        ],
      },
    ],
    vaccineDateRange: { min: '2025-12-31', max: '2026-12-31' },
  });
  const [card] = portal.entries();
  enter(portal.window, card, 'careInstructions', 'Mantener su manta');
  assert.equal(await portal.submit(), undefined);
  assert.equal(card.querySelector('[aria-invalid=true]'), null);
  const post = await portal.confirmPartial();
  assert.ok(post);
  const { cats } = JSON.parse(await post.body.get('submission').text());
  assert.deepEqual(cats[0].fields, { careInstructions: 'Mantener su manta' });
});

test('a collapsed blank new cat blocks a valid existing cat update until removed', async (t) => {
  const portal = await openForm(t, { allowNewCats: true, cats: [existing] });
  const [mora] = portal.entries();
  const food = enter(portal.window, mora, 'foodBrand', 'Royal Canin');
  const variety = mora.querySelector('[name="foodDetail"]');
  assert.equal(variety.closest('.fields'), food.closest('.fields'));
  assert.equal(variety.closest('.other-fields'), null);
  assert.equal(variety.required, false);
  portal.add();
  const [, newCat] = portal.entries();
  const disclosure = newCat.closest('details') ?? newCat.querySelector('details');
  await setOpen(disclosure, false);
  const name = newCat.querySelector('[name="name"]');

  assert.equal(await portal.submit(), undefined);
  assert.equal(disclosure.open, true);
  assert.equal(portal.window.document.activeElement, name);
  assert.equal(name.getAttribute('aria-invalid'), 'true');
  assert.equal(food.value, 'Royal Canin');

  await setOpen(disclosure, false);
  const remove = [...newCat.querySelectorAll('button')].find((button) =>
    button.textContent.includes('Quitar este gato'),
  );
  assert.equal(remove.hidden, false);
  remove.click();
  assert.equal(await portal.submit(), undefined);
  const post = await portal.confirmPartial();
  const { cats } = JSON.parse(await post.body.get('submission').text());
  assert.deepEqual(
    cats.map((cat) => cat.fields),
    [{ foodBrand: 'Royal Canin' }],
  );
});

test('only an empty unsubmitted cat can be removed, even while open', async (t) => {
  const portal = await openForm(t, {
    allowNewCats: true,
    cats: [
      { ...existing, requestedFields: [] },
      { catId: null, revision: 1, draftId: 'submitted-cat', proposedFields: { name: 'Sol' } },
    ],
  });
  portal.add();
  const [mora, sol, newCat] = portal.entries();
  const removeButton = (card) =>
    [...card.querySelectorAll('button')].find((button) =>
      button.textContent.includes('Quitar este gato'),
    );
  assert.equal(removeButton(mora), undefined);
  assert.equal(removeButton(sol), undefined);
  const remove = removeButton(newCat);
  assert.equal(newCat.querySelector('details').open, true);
  assert.equal(remove.hidden, false);

  enter(portal.window, newCat, 'color', 'Gris');
  assert.equal(remove.hidden, true);
  await setOpen(newCat.querySelector('details'), false);
  assert.equal(remove.hidden, true);

  await setOpen(newCat.querySelector('details'), true);
  enter(portal.window, newCat, 'color', '');
  assert.equal(remove.hidden, false);
  await setOpen(newCat.querySelector('details'), false);
  assert.equal(remove.hidden, false);
});

test('full registration requires its core fields and submits only the selected birth precision', async (t) => {
  const portal = await openForm(t, {
    allowNewCats: true,
    vaccineDateRange: { min: '2025-11-22', max: '2026-11-22' },
    cats: [],
  });
  const [cat] = portal.entries();
  enter(portal.window, cat, 'name', 'Gala');
  enter(portal.window, cat, 'birthDate', '2021-05-07');
  enter(portal.window, cat, 'sex', 'FEMALE');
  assert.equal(await portal.submit(), undefined);
  assert.equal(portal.window.document.activeElement.name, 'breed');

  const onlyYear = [...cat.querySelectorAll('input[type="checkbox"]')].find((input) =>
    input.closest('label').textContent.includes('Solo sé el año'),
  );
  onlyYear.click();
  enter(portal.window, cat, 'birthYear', '123');
  assert.equal(await portal.submit(), undefined);
  assert.equal(cat.querySelector('[name="birthYear"]').value, '123');
  enter(portal.window, cat, 'birthYear', '2021');
  for (const [key, value] of Object.entries({
    breed: 'Sin raza definida',
    coat: 'Corto',
    color: 'Gris',
    personality: 'Tímida',
    foodBrand: 'Comida casera',
    careInstructions: 'Come de noche',
  })) {
    enter(portal.window, cat, key, value);
  }
  assert.equal(cat.querySelector('[name="litterBrand"], [name="litterDetail"]'), null);
  assert.equal(await portal.submit(), undefined);
  assert.equal(portal.window.document.activeElement.name, 'profilePhoto');
  enter(portal.window, cat, 'foodDetail', 'Pollo');
  const date = '2026-01-15';
  for (const key of ['lastRabiesDate', 'lastTripleFelineDate'])
    enter(portal.window, cat, key, date);
  const portrait = cat.querySelector('[name="profilePhoto"]');
  const evidence = cat.querySelector('input[type="file"][multiple]');
  const vaccines = evidence.closest('section');
  assert.equal(vaccines.querySelector('h2').textContent, 'Vacunas');
  assert.ok(vaccines.querySelector('[name="lastTripleFelineDate"]'));
  assert.ok(vaccines.querySelector('[name="lastRabiesDate"]'));
  vaccines.querySelector('.help-toggle').click();
  assert.match(evidence.closest('label').textContent, /al menos una foto.*una sola foto/i);
  chooseFiles(portal.window, portrait, [
    new File(['portrait'], 'portrait.jpg', { type: 'image/jpeg' }),
  ]);
  chooseFiles(portal.window, evidence, [
    new File(['evidence'], 'proof.jpg', { type: 'image/jpeg' }),
  ]);

  assert.equal(await portal.submit(), undefined);
  const post = await portal.confirmPartial();
  const { cats } = JSON.parse(await post.body.get('submission').text());
  assert.equal(cats[0].fields.birthYear, '2021');
  assert.equal(cats[0].fields.birthDate, undefined);
  assert.equal(cats[0].fields.careInstructions, 'Come de noche');
  assert.equal(cats[0].fields.foodBrand, 'Comida casera');
  assert.equal(cats[0].fields.foodDetail, 'Pollo');
  assert.equal(cats[0].fields.lastRabiesDate, date);
  assert.equal(cats[0].fields.lastTripleFelineDate, date);
  assert.equal(post.body.get(cats[0].portraitKey).name, 'portrait.jpg');
  assert.equal(cats[0].photoKeys.length, 1);
});

test('a legacy coat stays on an existing profile and color stays free text', async (t) => {
  const portal = await openForm(t, {
    cats: [
      {
        ...existing,
        fields: { name: 'Mora', coat: 'Semilargo' },
        requestedFields: ['coat', 'color'],
      },
    ],
    catalogOptions: {
      coat: [{ id: 'coat-legacy', name: 'Semilargo' }],
      color: [{ id: 'color-gray', name: 'Gris' }],
    },
  });
  const [cat] = portal.entries();
  cat.querySelector('details').open = true;
  const coat = cat.querySelector('[name="coat"]');
  assert.equal(coat.tagName, 'SELECT');
  assert.deepEqual(
    [...coat.options].map(({ value }) => value),
    ['', 'Corto', 'Largo', 'Sin pelo', 'Semilargo'],
  );
  assert.equal(coat.value, 'Semilargo');
  const color = enter(portal.window, cat, 'color', 'Gris');
  assert.equal(color.closest('.catalog-field'), null);
  assert.equal(await portal.submit(), undefined);
  const submission = await portal.confirmPartial();
  const { cats } = JSON.parse(await submission.body.get('submission').text());
  assert.deepEqual(cats[0].fields, { color: 'Gris' });
  assert.equal(cats[0].optionIds, undefined);
});

test('an overlong birth year must be corrected before sending it', async (t) => {
  const portal = await openForm(t, {
    cats: [{ ...existing, requestedFields: ['birthDate'] }],
  });
  const [cat] = portal.entries();
  const onlyYear = [...cat.querySelectorAll('input[type="checkbox"]')].find((input) =>
    input.closest('label').textContent.includes('Solo sé el año'),
  );
  onlyYear.click();

  const year = enter(portal.window, cat, 'birthYear', '20205');
  assert.equal(year.hasAttribute('maxlength'), false);
  assert.equal(await portal.submit(), undefined);
  assert.equal(year.value, '20205');
  assert.equal(year.getAttribute('aria-invalid'), 'true');
  assert.match(year.closest('label').textContent, /Ingresá un año de nacimiento válido/);

  enter(portal.window, cat, 'birthYear', '2020');
  assert.equal(year.hasAttribute('aria-invalid'), false);
  const post = await portal.submit();
  const { cats } = JSON.parse(await post.body.get('submission').text());
  assert.deepEqual(cats[0].fields, { birthYear: '2020' });
});

test('changing birth precision uses the current exact date and discards the prior year entry', async (t) => {
  const portal = await openForm(t, {
    cats: [
      { ...existing, fields: { name: 'Mora', birthYear: '2021' }, requestedFields: ['birthDate'] },
      {
        ...existing,
        catId: 'other-cat',
        fields: { name: 'Pepa', birthYear: '2019' },
        requestedFields: ['birthDate'],
      },
    ],
  });
  const [cat, other] = portal.entries();
  const onlyYear = cat.querySelector('.birth-toggle input');
  const year = cat.querySelector('[name="birthYear"]');
  const date = cat.querySelector('[name="birthDate"]');

  assert.equal(onlyYear.checked, true);
  assert.equal(year.value, '2021');
  onlyYear.click();
  onlyYear.click();
  assert.equal(year.value, '');

  onlyYear.click();
  enter(portal.window, cat, 'birthDate', '2001-02-03');
  onlyYear.click();
  assert.equal(year.value, '2001');
  enter(portal.window, cat, 'birthYear', '2020');
  onlyYear.click();
  assert.equal(date.value, '2001-02-03');
  enter(portal.window, cat, 'birthDate', '1999-02-03');
  onlyYear.click();
  assert.equal(year.value, '1999');
  assert.equal(other.querySelector('[name="birthYear"]').value, '2019');

  assert.equal(await portal.submit(), undefined);
  const post = await portal.confirmPartial();
  const { cats } = JSON.parse(await post.body.get('submission').text());
  assert.deepEqual(
    cats.map(({ fields }) => fields),
    [{ birthYear: '1999' }],
  );
});

test('editing an existing year-only birth can replace it with a precise date', async (t) => {
  const portal = await openForm(t, {
    allowNewCats: false,
    cats: [
      { ...existing, fields: { name: 'Mora', birthYear: '2021' }, requestedFields: ['birthDate'] },
    ],
  });
  const [cat] = portal.entries();
  const onlyYear = [...cat.querySelectorAll('input[type="checkbox"]')].find((input) =>
    input.closest('label').textContent.includes('Solo sé el año'),
  );
  assert.equal(onlyYear.checked, true);
  onlyYear.click();
  enter(portal.window, cat, 'birthDate', '2021-05-07');
  const post = await portal.submit();
  const { cats } = JSON.parse(await post.body.get('submission').text());
  assert.deepEqual(cats[0].fields, { birthDate: '2021-05-07' });
});

test('reopening a partial submission shows both pending data and the submitted status', async (t) => {
  const portal = await openForm(t, {
    allowNewCats: true,
    cats: [
      { ...existing, revision: 1, proposedFields: { foodBrand: 'Royal Canin' } },
      { catId: 'complete-cat', fields: { name: 'Pepa' }, requestedFields: [] },
    ],
  });
  const [mora, pepa] = portal.entries();
  assert.match(mora.querySelector('summary').textContent, /Datos pendientes/);
  assert.match(mora.querySelector('summary').textContent, /En revisión/);
  assert.match(pepa.textContent, /Sin datos pendientes/);
  assert.equal(pepa.querySelector('details'), null);
});

test('checks a partial submission after a lost response before sending again', async (t) => {
  const first = {
    ...existing,
    requestedFields: ['careInstructions', 'foodBrand', 'vaccineEvidence'],
  };
  const other = {
    catId: 'other-cat',
    fields: { name: 'Pepa' },
    requestedFields: ['careInstructions'],
  };
  let received = false;
  let offline = false;
  const portal = await openForm(
    t,
    () => {
      if (offline) throw new TypeError('Connection lost');
      return {
        cats: [
          received
            ? {
                ...first,
                revision: 1,
                status: 'SUBMITTED',
                outstandingFields: ['foodBrand'],
                proposedFields: { careInstructions: 'Separar el alimento' },
                photos: [{ id: 'received-proof' }],
              }
            : first,
          other,
        ],
      };
    },
    {
      submit: () => {
        received = true;
        throw new TypeError('Response lost after saving');
      },
    },
  );
  const [mora] = portal.entries();
  enter(portal.window, mora, 'careInstructions', 'Separar el alimento');
  chooseFiles(portal.window, mora.querySelector('input[type="file"]'), [
    new File(['proof'], 'proof.jpg', { type: 'image/jpeg' }),
  ]);
  await portal.submit();
  assert.ok(await portal.confirmPartial());
  const verify = portal.window.document.querySelector('#retry');
  assert.equal(verify.hidden, false);
  assert.match(verify.textContent, /Comprobar/);
  assert.equal(portal.form.querySelector('#editable').disabled, true);

  offline = true;
  verify.click();
  await tick();
  assert.equal(verify.hidden, false);
  assert.match(mora.textContent, /proof\.jpg/);
  assert.equal(mora.querySelector('[name="careInstructions"]').value, 'Separar el alimento');
  assert.equal(portal.requests.filter(({ path }) => path === '/api/intake/submissions').length, 1);

  offline = false;
  verify.click();
  await tick();
  assert.match(verify.textContent, /Cargar versión actual/);
  verify.click();
  await tick();
  const [receivedMora, pendingPepa] = portal.entries();
  assert.match(receivedMora.querySelector('summary').textContent, /En revisión/);
  assert.equal(
    receivedMora.querySelector('[name="careInstructions"]').value,
    'Separar el alimento',
  );
  assert.ok(receivedMora.querySelector('.retained-photos'));
  assert.match(pendingPepa.querySelector('summary').textContent, /Datos pendientes/);
  assert.equal(portal.requests.filter(({ path }) => path === '/api/intake/submissions').length, 1);
});

test('preserves the same draft and attachment if a check cannot confirm its submission', async (t) => {
  let attempts = 0;
  const portal = await openForm(
    t,
    { cats: [{ ...existing, requestedFields: ['careInstructions', 'vaccineEvidence'] }] },
    {
      submit: () => {
        attempts++;
        if (attempts === 1) throw new TypeError('Response lost');
        return new Response(null, { status: 204 });
      },
    },
  );
  const [mora] = portal.entries();
  enter(portal.window, mora, 'careInstructions', 'Separar el alimento');
  chooseFiles(portal.window, mora.querySelector('input[type="file"]'), [
    new File(['proof'], 'proof.jpg', { type: 'image/jpeg' }),
  ]);
  const first = await portal.submit();
  assert.ok(first);
  portal.window.document.querySelector('#retry').click();
  await tick();
  assert.equal(attempts, 1);
  assert.equal(portal.form.querySelector('#editable').disabled, false);
  assert.equal(portal.entries()[0], mora);
  assert.match(mora.textContent, /proof\.jpg/);

  const next = await portal.submit();
  assert.ok(next);
  assert.equal(await first.body.get('submission').text(), await next.body.get('submission').text());
  assert.equal(next.body.get('photo-0-0').name, 'proof.jpg');
});

test('confirms an incomplete household draft and returns to the first unanswered field', async (t) => {
  const portal = await openForm(
    t,
    {
      allowNewCats: false,
      vaccineDateRange: { min: '2025-11-21', max: '2026-11-21' },
      cats: [
        {
          ...existing,
          fields: { name: 'Mora', lastRabiesDate: '2020-01-01' },
          requestedFields: ['foodBrand', 'lastRabiesDate', 'careInstructions'],
          proposedFields: { foodBrand: 'Royal Canin' },
          revision: 1,
        },
        {
          catId: 'second',
          fields: { name: 'Pipa', foodBrand: 'Purina' },
          requestedFields: ['foodDetail'],
        },
      ],
    },
    {
      urls: { createObjectURL: () => 'blob:local-evidence', revokeObjectURL: () => {} },
    },
  );
  const { window, requests } = portal;
  const [mora, pipa] = portal.entries();
  enter(window, mora, 'careInstructions', 'Come por la noche');
  const fileInput = mora.querySelector('input[type="file"]:not([name="profilePhoto"])');
  const file = new File(['evidence'], 'dose.jpg', { type: 'image/jpeg' });
  chooseFiles(window, fileInput, [file]);
  mora.querySelector('details').open = false;

  assert.equal(await portal.submit(), undefined);
  const dialog = window.document.querySelector('dialog[open]');
  const cats = [...dialog.querySelectorAll('#partial-cats > li')].map((item) => item.textContent);
  assert.equal(cats.length, 2);
  assert.match(cats[0], /Mora.*antirrábica/);
  assert.match(cats[1], /Pipa.*Variedad del alimento/);
  assert.doesNotMatch(dialog.textContent, /Marca de comida/);
  assert.equal(window.document.activeElement.id, 'partial-title');

  const focusOptions = [];
  const firstPending = mora.querySelector('[name="lastRabiesDate"]');
  const pendingLabel = firstPending.labels[0];
  const scrolls = [];
  window.scrollBy = (options) => scrolls.push({ ...options });
  firstPending.getBoundingClientRect = () => ({ bottom: 56 });
  pendingLabel.getBoundingClientRect = () => ({ top: -74 });
  mora.querySelector('summary > span:first-child').getBoundingClientRect = () => ({ top: -300 });
  const nativeFocus = firstPending.focus.bind(firstPending);
  firstPending.focus = (options) => {
    focusOptions.push(options);
    nativeFocus(options);
  };
  window.document.querySelector('#complete-partial').click();
  assert.equal(dialog.open, false);
  assert.equal(mora.querySelector('details').open, true);
  assert.equal(window.document.activeElement.name, 'lastRabiesDate');
  assert.equal(mora.querySelector('[name="careInstructions"]').value, 'Come por la noche');
  assert.equal(mora.querySelector('img').getAttribute('src'), 'blob:local-evidence');
  assert.equal(focusOptions.at(-1)?.preventScroll, true);
  assert.match(pendingLabel.textContent, /Mora · .*antirrábica/);
  assert.deepEqual(scrolls, [{ top: -74, behavior: 'instant' }]);

  const priorFocus = mora.querySelector('[name="careInstructions"]');
  priorFocus.focus();
  assert.equal(await portal.submit(), undefined);
  dialog.dispatchEvent(new window.Event('cancel', { cancelable: true }));
  assert.equal(dialog.open, false);
  assert.equal(window.document.activeElement, priorFocus);
  assert.deepEqual(scrolls, [{ top: -74, behavior: 'instant' }]);

  enter(window, pipa, 'foodDetail', 'Pollo');
  assert.equal(await portal.submit(), undefined);
  assert.doesNotMatch(dialog.textContent, /Pipa/);
  const confirm = window.document.querySelector('#send-partial');
  confirm.click();
  confirm.click();
  await tick();
  const posts = requests.filter(({ path }) => path === '/api/intake/submissions');
  assert.equal(posts.length, 1);
  const { cats: submitted } = JSON.parse(await posts[0].body.get('submission').text());
  assert.deepEqual(submitted[0].fields, {
    foodBrand: 'Royal Canin',
    careInstructions: 'Come por la noche',
  });
  assert.equal(posts[0].body.get('photo-0-0').name, 'dose.jpg');
  assert.deepEqual(submitted[1].fields, { foodDetail: 'Pollo' });
});

test('keeps overlong care instructions editable and sends the corrected full value', async (t) => {
  const portal = await openForm(t, {
    allowNewCats: false,
    cats: [{ ...existing, requestedFields: ['careInstructions'] }],
  });
  const [card] = portal.entries();
  const input = card.querySelector('[name="careInstructions"]');
  const limit = 'a'.repeat(1999) + 'z';
  const overlong = limit + 'No dar la medicación con el alimento.';

  assert.equal(input.hasAttribute('maxlength'), false);
  enter(portal.window, card, 'careInstructions', overlong);
  assert.equal(await portal.submit(), undefined);
  assert.equal(input.value, overlong);
  assert.equal(portal.window.document.activeElement, input);
  assert.match(card.querySelector('.field-error').textContent, /2\.000 caracteres/);

  enter(portal.window, card, 'careInstructions', limit);
  assert.equal(input.hasAttribute('aria-invalid'), false);
  const request = await portal.submit();
  const { cats } = JSON.parse(await request.body.get('submission').text());
  assert.equal(cats[0].fields.careInstructions, limit);
});

test('keeps complete length-limited text answers and marks each overlong submission', async (t) => {
  const limits = {
    name: 100,
    color: 100,
    personality: 255,
    breed: 100,
    foodBrand: 100,
    foodDetail: 255,
    lastInternalDewormerName: 100,
    lastExternalDewormerName: 100,
  };
  const portal = await openForm(t, {
    cats: [
      {
        ...existing,
        fields: { name: 'Mora', careInstructions: 'a'.repeat(2001) },
        requestedFields: [...Object.keys(limits), 'careInstructions'],
      },
    ],
  });
  const [card] = portal.entries();
  const inputs = new Map(
    Object.entries(limits).map(([field, limit]) => {
      const answer = 'a'.repeat(limit) + 'zz';
      const input = enter(portal.window, card, field, answer);
      assert.equal(input.hasAttribute('maxlength'), false, field);
      assert.equal(input.value, answer, field);
      return [field, input];
    }),
  );
  assert.equal(await portal.submit(), undefined);
  for (const [field, input] of inputs) {
    assert.equal(input.getAttribute('aria-invalid'), 'true', field);
    assert.match(fieldProblem(input), new RegExp(`${limits[field]} caracteres`), field);
  }
  assert.equal(card.querySelector('[name="careInstructions"]').hasAttribute('aria-invalid'), false);

  const name = enter(portal.window, card, 'name', 'a'.repeat(101));
  assert.equal(name.getAttribute('aria-invalid'), 'true');
  enter(portal.window, card, 'name', 'a'.repeat(limits.name));
  assert.equal(name.hasAttribute('aria-invalid'), false);
  assert.equal(inputs.get('color').getAttribute('aria-invalid'), 'true');
  assert.equal(inputs.get('breed').getAttribute('aria-invalid'), 'true');
  assert.equal(await portal.submit(), undefined);
  assert.equal(portal.window.document.querySelector('#partial-submission').open, false);

  const corrected = {};
  for (const [field, limit] of Object.entries(limits)) {
    corrected[field] = 'a'.repeat(limit - 1) + 'z';
    const input = enter(portal.window, card, field, corrected[field]);
    assert.equal(input.hasAttribute('aria-invalid'), false, field);
  }
  assert.equal(await portal.submit(), undefined);
  const request = await portal.confirmPartial();
  const { cats } = JSON.parse(await request.body.get('submission').text());
  assert.deepEqual(cats[0].fields, corrected);
});

test('keeps evidence validation and unchanged submissions ahead of partial confirmation', async (t) => {
  const portal = await openForm(t, {
    allowNewCats: false,
    vaccineDateRange: { min: '2025-11-21', max: '2026-11-21' },
    cats: [{ ...existing, requestedFields: ['foodBrand', 'lastRabiesDate'] }],
  });
  const { window } = portal;
  const [card] = portal.entries();
  const dialog = window.document.querySelector('#partial-submission');
  const date = enter(window, card, 'lastRabiesDate', '2025-11-21');
  assert.equal(await portal.submit(), undefined);
  assert.equal(dialog.open, false);
  assert.equal(window.document.activeElement.type, 'file');
  assert.match(fieldProblem(window.document.activeElement), /Adjuntá/);

  enter(window, card, date.name, '');
  assert.equal(await portal.submit(), undefined);
  assert.equal(dialog.open, false);
  assert.match(window.document.querySelector('#error').textContent, /No hay datos nuevos/);
});

test('refreshes vaccine bounds on submission and keeps a rejected draft and evidence', async (t) => {
  let vaccineDateRange = { min: '2025-11-21', max: '2026-11-21' };
  const portal = await openForm(
    t,
    () => ({
      vaccineDateRange,
      cats: [{ ...existing, requestedFields: ['lastRabiesDate', 'careInstructions'] }],
    }),
    { urls: { createObjectURL: () => 'blob:vaccine-proof', revokeObjectURL: () => {} } },
  );
  const { window } = portal;
  const [card] = portal.entries();
  const dose = enter(window, card, 'lastRabiesDate', '2025-11-21');
  assert.equal(dose.min, '2025-11-21');
  assert.equal(dose.max, '2026-11-21');
  enter(window, card, 'careInstructions', 'Come de noche');
  const fileInput = card.querySelector('input[type="file"]:not([name="profilePhoto"])');
  const file = new File(['evidence'], 'dose.jpg', { type: 'image/jpeg' });
  Object.defineProperty(fileInput, 'files', { value: [file] });
  fileInput.dispatchEvent(new window.Event('change', { bubbles: true }));

  vaccineDateRange = { min: '2025-11-22', max: '2026-11-22' };
  assert.equal(await portal.submit(), undefined);
  assert.equal(window.document.activeElement, dose);
  assert.match(fieldProblem(dose), /22\/11\/2025/);
  assert.equal(dose.min, '2025-11-22');
  assert.equal(dose.value, '2025-11-21');
  assert.equal(card.querySelector('[name="careInstructions"]').value, 'Come de noche');
  assert.equal(fileInput.files[0], file);

  enter(window, card, 'lastRabiesDate', '2026-11-22');
  const post = await portal.submit();
  const { cats } = JSON.parse(await post.body.get('submission').text());
  assert.equal(cats[0].fields.lastRabiesDate, '2026-11-22');
  assert.equal(post.body.get('photo-0-0').name, 'dose.jpg');
});

function fieldProblem(input) {
  const ids = input.getAttribute('aria-describedby')?.split(' ') ?? [];
  return ids.map((id) => input.ownerDocument.getElementById(id)?.textContent).join(' ');
}

test('marks blocking fields together before offering to send a partial answer', async (t) => {
  let vaccineDateRange = { min: '2025-11-21', max: '2026-11-21' };
  const portal = await openForm(t, () => ({
    allowNewCats: true,
    vaccineDateRange,
    cats: [
      { ...existing, requestedFields: ['lastRabiesDate', 'foodBrand'] },
      { catId: 'pipa', fields: { name: 'Pipa' }, requestedFields: ['lastTripleFelineDate'] },
    ],
  }));
  const { window } = portal;
  const [mora, pipa] = portal.entries();
  portal.add();
  const newCat = portal.entries()[2];
  const blank = newCat.querySelector('[name="name"]');
  const proof = mora.querySelector('input[multiple]');
  const dose = enter(window, mora, 'lastRabiesDate', '2025-11-21');
  const incomplete = pipa.querySelector('[name="lastTripleFelineDate"]');
  let badInput = true;
  const validity = incomplete.validity;
  Object.defineProperty(validity, 'badInput', { get: () => badInput });
  vaccineDateRange = { min: '2025-11-22', max: '2026-11-22' };

  assert.equal(await portal.submit(), undefined);
  assert.equal(window.document.querySelector('#partial-submission').open, false);
  assert.equal(window.document.activeElement, dose);
  for (const field of [dose, incomplete, blank, proof]) {
    assert.equal(field.getAttribute('aria-invalid'), 'true');
  }
  assert.match(fieldProblem(dose), /22\/11\/2025/);
  assert.match(fieldProblem(incomplete), /fecha .*válida/);
  assert.match(fieldProblem(blank), /obligatorio/);
  assert.match(fieldProblem(proof), /Adjuntá/);
  assert.ok(dose.parentElement.querySelector('.validation-advisory'));

  enter(window, mora, 'lastRabiesDate', '2025-11-20');
  assert.equal(dose.getAttribute('aria-invalid'), 'true');
  assert.equal(window.document.querySelector('.validation-advisory'), null);
  enter(window, mora, 'lastRabiesDate', '2026-11-22');
  assert.equal(dose.hasAttribute('aria-invalid'), false);
  assert.equal(incomplete.getAttribute('aria-invalid'), 'true');
  assert.equal(blank.getAttribute('aria-invalid'), 'true');
  assert.equal(proof.getAttribute('aria-invalid'), 'true');

  badInput = false;
  enter(window, pipa, 'lastTripleFelineDate', '');
  assert.equal(incomplete.hasAttribute('aria-invalid'), false);
  assert.equal(blank.getAttribute('aria-invalid'), 'true');
  enter(window, newCat, 'name', 'Sol');
  assert.equal(blank.hasAttribute('aria-invalid'), false);
  const otherMandatory = newCat.querySelector('[name="sex"]');
  assert.equal(otherMandatory.getAttribute('aria-invalid'), 'true');

  chooseFiles(window, proof, [new File(['evidence'], 'proof.jpg', { type: 'image/jpeg' })]);
  assert.equal(proof.hasAttribute('aria-invalid'), false);
  enter(window, newCat, 'name', '');
  newCat.querySelector('.remove-cat').click();
  assert.equal(await portal.submit(), undefined);
  assert.equal(window.document.querySelector('#partial-submission').open, true);
  assert.ok(await portal.confirmPartial());
});

test('distinguishes a partial date refresh failure from an uncertain submission and checks changed bounds', async (t) => {
  let vaccineDateRange = { min: '2025-11-21', max: '2026-11-21' };
  let dateRefreshOffline = false;
  let submissionResponseLost = false;
  const serverRange = { min: '2025-11-23', max: '2026-11-23' };
  const portal = await openForm(
    t,
    () => {
      if (dateRefreshOffline) throw new TypeError('Network unavailable');
      return {
        vaccineDateRange,
        cats: [{ ...existing, requestedFields: ['lastRabiesDate', 'foodBrand'] }],
      };
    },
    {
      submit: () => {
        if (submissionResponseLost) throw new TypeError('Submission response lost');
        return Response.json(
          {
            code: 'CAT_INTAKE_VACCINE_DATE_OUT_OF_RANGE',
            vaccineDateRange: serverRange,
            catIndex: 0,
            field: 'lastRabiesDate',
          },
          { status: 422 },
        );
      },
    },
  );
  const { window } = portal;
  const [cat] = portal.entries();
  const dose = enter(window, cat, 'lastRabiesDate', '2025-11-21');
  const proof = cat.querySelector('input[multiple]');
  chooseFiles(window, proof, [new File(['proof'], 'proof.jpg', { type: 'image/jpeg' })]);
  const dialog = window.document.querySelector('#partial-submission');
  const error = window.document.querySelector('#error');

  assert.equal(await portal.submit(), undefined);
  assert.equal(dialog.open, true);
  dateRefreshOffline = true;
  assert.equal(await portal.confirmPartial(), undefined);
  assert.match(error.textContent, /No se pudieron actualizar las fechas de la ficha/);
  assert.equal(portal.form.querySelector('fieldset').disabled, false);
  assert.equal(dose.value, '2025-11-21');
  assert.match(cat.querySelector('.selected-photos').textContent, /proof.jpg/);

  dateRefreshOffline = false;
  assert.equal(await portal.submit(), undefined);
  assert.equal(dialog.open, true);
  vaccineDateRange = { min: '2025-11-22', max: '2026-11-22' };
  assert.equal(await portal.confirmPartial(), undefined);
  assert.equal(dialog.open, false);
  assert.equal(window.document.activeElement, dose);
  assert.match(fieldProblem(dose), /22\/11\/2025/);

  enter(window, cat, 'lastRabiesDate', '2025-11-22');
  assert.equal(await portal.submit(), undefined);
  assert.equal(dialog.open, true);
  const post = await portal.confirmPartial();
  assert.equal(post.body.get('photo-0-0').name, 'proof.jpg');
  assert.match(fieldProblem(dose), /23\/11\/2025/);
  assert.equal(dose.min, serverRange.min);
  assert.equal(dose.value, '2025-11-22');
  enter(window, cat, 'lastRabiesDate', serverRange.min);
  assert.equal(dose.hasAttribute('aria-invalid'), false);

  vaccineDateRange = serverRange;
  submissionResponseLost = true;
  assert.equal(await portal.submit(), undefined);
  assert.equal(dialog.open, true);
  assert.ok(await portal.confirmPartial());
  assert.match(
    window.document.querySelector('#status').textContent,
    /No se pudo confirmar el envío/,
  );
  assert.equal(dose.value, serverRange.min);
  assert.match(cat.querySelector('.selected-photos').textContent, /proof.jpg/);
});

test('marks proposal edits and retained photo changes until they are undone', async (t) => {
  const portal = await openForm(t, {
    allowNewCats: false,
    cats: [
      {
        ...existing,
        revision: 1,
        proposedFields: { foodBrand: 'Royal Canin' },
        photos: [{ id: 'proof' }],
      },
    ],
  });
  const [card] = portal.entries();
  const summary = card.querySelector('summary');
  const assertDirty = () => {
    assert.match(summary.textContent, /Cambios sin enviar/);
    assert.doesNotMatch(summary.textContent, /En revisión/);
  };
  const assertReceived = () => {
    assert.match(summary.textContent, /En revisión/);
    assert.doesNotMatch(summary.textContent, /Cambios sin enviar/);
  };
  assertReceived();
  enter(portal.window, card, 'foodBrand', '');
  assertDirty();
  enter(portal.window, card, 'foodBrand', 'Royal Canin');
  assertReceived();
  card.querySelector('button[aria-label="Quitar comprobante 1"]').click();
  assertDirty();
  const restore = card.querySelector('.retained-photos button');
  assert.equal(restore.textContent, 'Restaurar comprobante 1');
  restore.click();
  assertReceived();
});

test('restoring the original data withdraws the proposal while requested fields are unanswered', async (t) => {
  const portal = await openForm(t, {
    allowNewCats: false,
    cats: [{ ...existing, revision: 1, proposedFields: { foodBrand: 'Royal Canin' } }],
  });
  const [cat] = portal.entries();
  enter(portal.window, cat, 'foodBrand', '');
  const post = await portal.submit();
  assert.ok(post, 'the portal should post the withdrawn proposal even with unanswered requests');
  const { cats } = JSON.parse(await post.body.get('submission').text());
  assert.deepEqual(cats[0].fields, {});
  assert.match(
    portal.window.document.querySelector('#status').textContent,
    /Se retiraron los cambios/,
  );
});

test('partial and exact catalog matches require a choice even after leaving the field', async (t) => {
  const portal = await openForm(t, {
    allowNewCats: false,
    cats: [{ ...existing, requestedFields: ['breed', 'foodBrand', 'coat'] }],
    catalogOptions: {
      breed: [{ id: 'breed-siamese', name: 'Siamés' }],
      foodBrand: [{ id: 'brand-royal', name: 'Royal Canin' }],
      coat: [{ id: 'coat-short', name: 'Corto' }],
    },
  });
  const [cat] = portal.entries();
  const breed = enter(portal.window, cat, 'breed', 'sia');
  breed.focus();
  breed.dispatchEvent(
    new portal.window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
  );
  const option = portal.window.document.activeElement;
  assert.equal(option.textContent, 'Siamés');
  option.click();
  const brand = enter(portal.window, cat, 'foodBrand', 'R');
  brand.focus();
  breed.focus();
  assert.equal(portal.window.document.activeElement, breed);
  const suggestions = portal.window.document.getElementById(brand.getAttribute('aria-controls'));
  assert.equal(suggestions.hidden, false);
  assert.match(suggestions.textContent, /Royal Canin/);
  assert.equal(await portal.submit(), undefined);
  assert.equal(portal.window.document.activeElement, brand);

  enter(portal.window, cat, 'foodBrand', ' royal   canin  ');
  assert.equal(suggestions.hidden, false);
  assert.equal(await portal.submit(), undefined);
  suggestions.querySelector('button').click();
  assert.ok(brand.classList.contains('catalog-input--selected'));
  assert.equal(
    brand.closest('.catalog-field').querySelector('.sr-only[role="status"]').textContent,
    'Seleccionado: Royal Canin',
  );
  const clear = brand
    .closest('.catalog-field')
    .querySelector('button[aria-label="Limpiar Marca de comida"]');
  assert.equal(clear.tabIndex, -1);
  clear.click();
  assert.equal(brand.value, '');
  assert.equal(portal.window.document.activeElement, brand);
  enter(portal.window, cat, 'foodBrand', 'Royal');
  assert.equal(suggestions.querySelector('button').tabIndex, 0);
  suggestions.querySelector('button').click();
  enter(portal.window, cat, 'coat', 'Sin pelo');
  const post = await portal.submit();
  const { cats } = JSON.parse(await post.body.get('submission').text());
  assert.deepEqual(cats[0].fields, {
    breed: 'Siamés',
    coat: 'Sin pelo',
    foodBrand: 'Royal Canin',
  });
  assert.deepEqual(cats[0].optionIds, { breed: 'breed-siamese', foodBrand: 'brand-royal' });
});

test('variety is shown with its brand and selecting a different brand clears the old choice', async (t) => {
  const portal = await openForm(t, {
    allowNewCats: false,
    cats: [
      {
        ...existing,
        fields: { name: 'Mora', foodBrand: 'Royal Canin', foodDetail: 'Kitten' },
        requestedFields: ['foodBrand', 'foodDetail'],
        optionIds: { foodBrand: 'brand-royal', foodDetail: 'royal-kitten' },
      },
    ],
    catalogOptions: {
      foodBrand: [
        { id: 'brand-royal', name: 'Royal Canin' },
        { id: 'brand-purina', name: 'Purina' },
      ],
    },
    foodVarieties: [
      { id: 'royal-kitten', brandId: 'brand-royal', name: 'Kitten' },
      { id: 'purina-kitten', brandId: 'brand-purina', name: 'Kitten' },
      { id: 'purina-adult', brandId: 'brand-purina', name: 'Adulto' },
    ],
  });
  const [cat] = portal.entries();
  const variety = cat.querySelector('[name="foodDetail"]');
  const brand = cat.querySelector('[name="foodBrand"]');
  await setOpen(cat.querySelector('details'), true);
  assert.equal(variety.closest('.fields'), brand.closest('.fields'));
  assert.equal(variety.required, false);
  assert.ok(variety.classList.contains('catalog-input--selected'));

  enter(portal.window, cat, 'foodBrand', 'R');
  brand.closest('.catalog-field').querySelector('.catalog-suggestions button').click();
  assert.equal(variety.value, 'Kitten');
  assert.ok(variety.classList.contains('catalog-input--selected'));
  assert.equal(await portal.submit(), undefined);

  enter(portal.window, cat, 'foodBrand', 'Puri');
  brand.closest('.catalog-field').querySelector('.catalog-suggestions button').click();
  assert.equal(variety.value, '');
  assert.ok(!variety.classList.contains('catalog-input--selected'));
  enter(portal.window, cat, 'foodDetail', 'Kit');
  const choices = [
    ...variety.closest('.catalog-field').querySelectorAll('.catalog-suggestions button'),
  ];
  assert.deepEqual(
    choices.map((choice) => choice.textContent),
    ['Kitten'],
  );
  assert.equal(await portal.submit(), undefined);
  choices[0].click();
  const post = await portal.submit();
  const { cats } = JSON.parse(await post.body.get('submission').text());
  assert.deepEqual(cats[0].fields, { foodBrand: 'Purina', foodDetail: 'Kitten' });
  assert.deepEqual(cats[0].optionIds, { foodBrand: 'brand-purina', foodDetail: 'purina-kitten' });
});

test('selecting catalog IDs for a historical diet with the same names is a new answer', async (t) => {
  const portal = await openForm(t, {
    cats: [
      {
        ...existing,
        fields: { name: 'Mora', foodBrand: 'Royal Canin', foodDetail: 'Kitten' },
      },
    ],
    catalogOptions: { foodBrand: [{ id: 'brand-royal', name: 'Royal Canin' }] },
    foodVarieties: [{ id: 'royal-kitten', brandId: 'brand-royal', name: 'Kitten' }],
  });
  const [cat] = portal.entries();
  const choose = (input) =>
    input.closest('.catalog-field').querySelector('.catalog-suggestions button').click();
  const brand = enter(portal.window, cat, 'foodBrand', 'royal  canin');
  choose(brand);
  const variety = enter(portal.window, cat, 'foodDetail', 'kitten');
  assert.equal(await portal.submit(), undefined);
  assert.equal(portal.window.document.activeElement, variety);
  assert.equal(portal.window.document.querySelector('#partial-submission').open, false);
  choose(variety);
  assert.ok(cat.querySelector('.cat-state--dirty'));

  const post = await portal.submit();
  assert.ok(post);
  const { cats } = JSON.parse(await post.body.get('submission').text());
  assert.deepEqual(cats[0].fields, { foodBrand: 'Royal Canin', foodDetail: 'Kitten' });
  assert.deepEqual(cats[0].optionIds, { foodBrand: 'brand-royal', foodDetail: 'royal-kitten' });
  assert.equal(portal.requests.filter(({ path }) => path === '/api/intake/submissions').length, 1);
});

test('choosing a pending text diet’s newly published brand does not revive its variety', async (t) => {
  const portal = await openForm(t, {
    cats: [
      {
        ...existing,
        revision: 1,
        proposedFields: { foodBrand: 'Royal Canin', foodDetail: 'Kitten' },
      },
    ],
    catalogOptions: {
      foodBrand: [
        { id: 'brand-royal', name: 'Royal Canin' },
        { id: 'brand-purina', name: 'Purina' },
      ],
    },
    foodVarieties: [{ id: 'royal-kitten', brandId: 'brand-royal', name: 'Kitten' }],
  });
  const [cat] = portal.entries();
  const choose = (input) =>
    input.closest('.catalog-field').querySelector('.catalog-suggestions button').click();
  const brand = enter(portal.window, cat, 'foodBrand', 'Puri');
  choose(brand);
  assert.equal(cat.querySelector('[name="foodDetail"]').value, '');
  enter(portal.window, cat, 'foodBrand', 'Royal');
  choose(brand);
  assert.equal(cat.querySelector('[name="foodDetail"]').value, '');
  const variety = enter(portal.window, cat, 'foodDetail', 'Kitten');
  assert.equal(await portal.submit(), undefined);
  assert.equal(portal.window.document.activeElement, variety);
  choose(variety);

  const post = await portal.submit();
  assert.ok(post);
  const { cats } = JSON.parse(await post.body.get('submission').text());
  assert.deepEqual(cats[0].fields, { foodBrand: 'Royal Canin', foodDetail: 'Kitten' });
  assert.deepEqual(cats[0].optionIds, { foodBrand: 'brand-royal', foodDetail: 'royal-kitten' });
  assert.equal(portal.requests.filter(({ path }) => path === '/api/intake/submissions').length, 1);
});

test('choosing catalog IDs with unchanged names applies to other catalog fields', async (t) => {
  const portal = await openForm(t, {
    cats: [
      {
        ...existing,
        fields: { name: 'Mora', breed: 'Siamés', lastInternalDewormerName: 'Producto A' },
        requestedFields: ['breed', 'lastInternalDewormerName'],
      },
    ],
    catalogOptions: {
      breed: [{ id: 'breed-siamese', name: 'Siamés' }],
      lastInternalDewormerName: [{ id: 'dewormer-a', name: 'Producto A' }],
    },
  });
  const [cat] = portal.entries();
  for (const [field, text] of [
    ['breed', 'siamés'],
    ['lastInternalDewormerName', 'Producto A'],
  ]) {
    enter(portal.window, cat, field, text)
      .closest('.catalog-field')
      .querySelector('.catalog-suggestions button')
      .click();
  }
  assert.ok(cat.querySelector('.cat-state--dirty'));

  const post = await portal.submit();
  assert.ok(post);
  const { cats } = JSON.parse(await post.body.get('submission').text());
  assert.deepEqual(cats[0].fields, { breed: 'Siamés', lastInternalDewormerName: 'Producto A' });
  assert.deepEqual(cats[0].optionIds, {
    breed: 'breed-siamese',
    lastInternalDewormerName: 'dewormer-a',
  });
});

test('explicitly clearing a brand discards the variety when the same brand is selected again', async (t) => {
  const portal = await openForm(t, {
    cats: [
      {
        ...existing,
        fields: { name: 'Mora', foodBrand: 'Royal Canin', foodDetail: 'Kitten' },
        requestedFields: ['personality'],
        optionalFields: ['foodBrand', 'foodDetail'],
        optionIds: { foodBrand: 'brand-royal', foodDetail: 'royal-kitten' },
      },
    ],
    catalogOptions: { foodBrand: [{ id: 'brand-royal', name: 'Royal Canin' }] },
    foodVarieties: [
      { id: 'royal-kitten', brandId: 'brand-royal', name: 'Kitten' },
      { id: 'royal-adult', brandId: 'brand-royal', name: 'Adulto' },
    ],
  });
  const [cat] = portal.entries();
  const variety = enter(portal.window, cat, 'foodDetail', 'Adul');
  variety.closest('.catalog-field').querySelector('.catalog-suggestions button').click();
  const brand = cat.querySelector('[name="foodBrand"]');
  brand.closest('.catalog-field').querySelector('.catalog-clear').click();
  assert.equal(variety.value, '');
  enter(portal.window, cat, 'foodBrand', 'Royal');
  brand.closest('.catalog-field').querySelector('.catalog-suggestions button').click();
  assert.equal(variety.value, '');
  assert.equal(await portal.submit(), undefined);
  assert.equal(portal.requests.filter(({ path }) => path === '/api/intake/submissions').length, 0);

  enter(portal.window, cat, 'personality', 'Tímida');
  const post = await portal.submit();
  assert.ok(post);
  const { cats } = JSON.parse(await post.body.get('submission').text());
  assert.deepEqual(cats[0].fields, { personality: 'Tímida' });
  assert.equal(cats[0].optionIds, undefined);
});

test('reopening a pending brand without a proposed variety leaves the variety unanswered', async (t) => {
  const portal = await openForm(t, {
    cats: [
      {
        ...existing,
        fields: { name: 'Mora', foodBrand: 'Royal Canin', foodDetail: 'Kitten' },
        requestedFields: ['foodBrand', 'foodDetail', 'personality'],
        revision: 1,
        proposedFields: { foodBrand: 'Purina' },
        optionIds: { foodBrand: 'brand-purina' },
        outstandingFields: ['foodDetail', 'personality'],
      },
    ],
    catalogOptions: { foodBrand: [{ id: 'brand-purina', name: 'Purina' }] },
    foodVarieties: [{ id: 'purina-kitten', brandId: 'brand-purina', name: 'Kitten' }],
  });
  const [cat] = portal.entries();
  assert.equal(cat.querySelector('[name="foodDetail"]').value, '');
  assert.equal(cat.querySelector('.cat-state--dirty'), null);
  enter(portal.window, cat, 'personality', 'Tímida');
  assert.equal(await portal.submit(), undefined);
  const dialog = portal.window.document.querySelector('#partial-submission');
  assert.ok(dialog.open);
  dialog.querySelector('#complete-partial').click();
  assert.equal(cat.querySelector('[name="foodDetail"]').value, '');
  assert.equal(portal.requests.filter(({ path }) => path === '/api/intake/submissions').length, 0);

  assert.equal(await portal.submit(), undefined);
  const post = await portal.confirmPartial();
  assert.ok(post);
  const { cats } = JSON.parse(await post.body.get('submission').text());
  assert.deepEqual(cats[0].fields, { foodBrand: 'Purina', personality: 'Tímida' });
  assert.deepEqual(cats[0].optionIds, { foodBrand: 'brand-purina' });
});

test('an unrelated edit keeps the wording of visible historical catalog answers as text', async (t) => {
  const diet = { foodBrand: 'Royal Canin', foodDetail: 'Kitten' };
  for (const pending of [false, true]) {
    const portal = await openForm(t, {
      cats: [
        {
          ...existing,
          fields: pending ? existing.fields : { ...existing.fields, ...diet },
          requestedFields: ['personality'],
          optionalFields: ['foodBrand', 'foodDetail'],
          ...(pending && { revision: 1, proposedFields: diet }),
        },
      ],
      catalogOptions: { foodBrand: [{ id: 'brand-royal', name: 'Royal Canin' }] },
      foodVarieties: [{ id: 'royal-kitten', brandId: 'brand-royal', name: 'Kitten' }],
    });
    const [cat] = portal.entries();
    for (const [field, value] of Object.entries(diet)) {
      const input = cat.querySelector(`[name="${field}"]`);
      assert.equal(input.value, value);
      assert.ok(!input.classList.contains('catalog-input--selected'));
    }
    assert.equal(await portal.submit(), undefined);
    enter(portal.window, cat, 'personality', 'Tímida');
    const post = await portal.submit();
    assert.ok(post);
    const { cats } = JSON.parse(await post.body.get('submission').text());
    assert.deepEqual(cats[0].fields, { ...(pending && diet), personality: 'Tímida' });
    assert.equal(cats[0].optionIds, undefined);
    assert.deepEqual(
      portal.requests.map(({ path }) => path),
      ['/api/intake/request', '/api/intake/submissions'],
    );
  }
});

test('an unrelated update preserves historical catalog text and diet', async (t) => {
  const portal = await openForm(t, {
    allowNewCats: false,
    cats: [
      {
        ...existing,
        fields: { name: 'Mora', foodBrand: 'Royal Canin', foodDetail: 'Dieta indicada' },
        requestedFields: ['breed', 'personality'],
        revision: 1,
        proposedFields: { breed: 'R' },
      },
    ],
    catalogOptions: {
      foodBrand: [{ id: 'brand-royal', name: 'Royal Canin' }],
      breed: [{ id: 'breed-ragdoll', name: 'Ragdoll' }],
    },
    foodVarieties: [{ id: 'royal-kitten', brandId: 'brand-royal', name: 'Kitten' }],
  });
  const [cat] = portal.entries();
  assert.equal(cat.querySelector('[name="foodBrand"], [name="foodDetail"]'), null);
  enter(portal.window, cat, 'personality', 'Tímida');
  const post = await portal.submit();
  const { cats } = JSON.parse(await post.body.get('submission').text());
  assert.deepEqual(cats[0].fields, { breed: 'R', personality: 'Tímida' });
  assert.equal(cats[0].optionIds, undefined);
});

test('a removed brand in a refreshed catalog invalidates its draft variety', async (t) => {
  let refreshed = false;
  const brand = { id: 'brand-royal', name: 'Royal Canin' };
  const portal = await openForm(
    t,
    () => ({
      cats: [existing],
      catalogOptions: { foodBrand: refreshed ? [{ ...brand, id: 'brand-replacement' }] : [brand] },
      foodVarieties: refreshed ? [] : [{ id: 'royal-kitten', brandId: brand.id, name: 'Kitten' }],
    }),
    {
      submit() {
        refreshed = true;
        return Response.json(
          { code: 'CAT_INTAKE_CATALOG_CHANGED', field: 'foodBrand' },
          { status: 409 },
        );
      },
    },
  );
  const [cat] = portal.entries();
  const brandInput = enter(portal.window, cat, 'foodBrand', 'Royal');
  brandInput.closest('.catalog-field').querySelector('.catalog-suggestions button').click();
  const variety = enter(portal.window, cat, 'foodDetail', 'Kitten');
  variety.closest('.catalog-field').querySelector('.catalog-suggestions button').click();
  assert.ok(await portal.submit());
  assert.equal(brandInput.value, 'Royal Canin');
  assert.ok(!brandInput.classList.contains('catalog-input--selected'));
  assert.equal(variety.value, '');
  assert.ok(!variety.classList.contains('catalog-input--selected'));
  assert.deepEqual(
    portal.requests.map(({ path }) => path),
    ['/api/intake/request', '/api/intake/submissions', '/api/intake/request'],
  );
});

for (const hideBrand of [true, false]) {
  test(`a catalog refresh discards a newly selected variety when ${hideBrand ? 'its stored brand' : 'the variety alone'} is hidden`, async (t) => {
    let refreshed = false;
    const brand = { id: 'brand-royal', name: 'Royal Canin' };
    const kitten = { id: 'royal-kitten', brandId: brand.id, name: 'Kitten' };
    const adult = { id: 'royal-adult', brandId: brand.id, name: 'Adulto' };
    const priorText = 'Dieta indicada';
    const portal = await openForm(
      t,
      () => ({
        cats: [
          {
            ...existing,
            fields: { ...existing.fields, foodBrand: brand.name, foodDetail: kitten.name },
            requestedFields: [],
            optionalFields: ['foodDetail', 'careInstructions', ...(hideBrand ? ['foodBrand'] : [])],
            optionIds: { foodBrand: brand.id, ...(hideBrand && { foodDetail: kitten.id }) },
            ...(!hideBrand && { revision: 1, proposedFields: { foodDetail: priorText } }),
          },
        ],
        catalogOptions: { foodBrand: refreshed && hideBrand ? [] : [brand] },
        foodVarieties: refreshed ? (hideBrand ? [] : [kitten]) : [kitten, adult],
      }),
      {
        submit() {
          if (refreshed) return new Response(null, { status: 204 });
          refreshed = true;
          return Response.json(
            { code: 'CAT_INTAKE_CATALOG_CHANGED', field: 'foodDetail' },
            { status: 409 },
          );
        },
      },
    );
    const [cat] = portal.entries();
    const variety = enter(portal.window, cat, 'foodDetail', 'Adulto');
    variety.closest('.catalog-field').querySelector('.catalog-suggestions button').click();
    if (!hideBrand) enter(portal.window, cat, 'careInstructions', 'Mantener su horario');
    const first = await portal.submit();
    assert.ok(first);
    const submitted = JSON.parse(await first.body.get('submission').text());
    assert.equal(submitted.cats[0].fields.foodDetail, 'Adulto');
    assert.deepEqual(submitted.cats[0].optionIds, { foodDetail: adult.id });
    assert.equal(portal.window.document.activeElement, variety);
    assert.equal(variety.value, hideBrand ? kitten.name : priorText);
    assert.equal(variety.classList.contains('catalog-input--selected'), hideBrand);

    if (hideBrand) {
      assert.ok(
        cat.querySelector('[name="foodBrand"]').classList.contains('catalog-input--selected'),
      );
      assert.equal(await portal.submit(), undefined);
      assert.equal(
        portal.requests.filter(({ path }) => path === '/api/intake/submissions').length,
        1,
      );
      enter(portal.window, cat, 'careInstructions', 'Mantener su horario');
    } else {
      assert.equal(cat.querySelector('[name="foodBrand"]'), null);
      assert.equal(cat.querySelector('[name="careInstructions"]').value, 'Mantener su horario');
    }
    const retry = await portal.submit();
    assert.ok(retry);
    const { cats } = JSON.parse(await retry.body.get('submission').text());
    assert.deepEqual(cats[0].fields, {
      ...(!hideBrand && { foodDetail: priorText }),
      careInstructions: 'Mantener su horario',
    });
    assert.equal(cats[0].optionIds, undefined);
  });
}

test('retains the saved selection of a renamed option that is no longer offered', async (t) => {
  const portal = await openForm(t, {
    allowNewCats: false,
    cats: [
      {
        ...existing,
        fields: { name: 'Mora' },
        requestedFields: ['breed', 'personality'],
        revision: 1,
        proposedFields: { breed: 'Original breed' },
        optionIds: { breed: 'hidden-breed' },
      },
    ],
    catalogOptions: { breed: [] },
  });
  const [cat] = portal.entries();
  assert.match(
    cat.querySelector('[name="breed"]').closest('.catalog-field').textContent,
    /Seleccionado: Original breed/,
  );
  enter(portal.window, cat, 'personality', 'Tímida');
  const post = await portal.submit();
  const { cats } = JSON.parse(await post.body.get('submission').text());
  assert.deepEqual(cats[0].fields, { breed: 'Original breed', personality: 'Tímida' });
  assert.deepEqual(cats[0].optionIds, { breed: 'hidden-breed' });
});

for (const partial of [false, true]) {
  test(
    'catalog conflicts preserve the draft and attachments' +
      (partial ? ' after partial confirmation' : ''),
    async (t) => {
      let catalogChanged = false;
      const portal = await openForm(
        t,
        () => ({
          allowNewCats: false,
          cats: [
            {
              ...existing,
              requestedFields: [
                'foodBrand',
                'breed',
                'vaccineEvidence',
                ...(partial ? ['careInstructions'] : []),
              ],
            },
          ],
          catalogOptions: {
            foodBrand: catalogChanged ? [{ id: 'brand-royal', name: 'Royal Canin' }] : [],
            breed: [{ id: 'breed-persian', name: 'Persa' }],
          },
        }),
        {
          submit: () => {
            if (catalogChanged) return new Response(null, { status: 204 });
            catalogChanged = true;
            return Response.json(
              { code: 'CAT_INTAKE_CATALOG_CHANGED', field: 'foodBrand' },
              { status: 409 },
            );
          },
        },
      );
      const [cat] = portal.entries();
      const breed = enter(portal.window, cat, 'breed', 'Per');
      breed.closest('.catalog-field').querySelector('.catalog-suggestions button').click();
      const brand = enter(portal.window, cat, 'foodBrand', 'Royal Canin');
      const fileInput = cat.querySelector('input[type="file"]:not([name="profilePhoto"])');
      const file = new File(['photo'], 'vaccine.jpg', { type: 'image/jpeg' });
      chooseFiles(portal.window, fileInput, [file]);
      const submitDraft = async () => {
        const request = await portal.submit();
        if (!partial) return request;
        assert.equal(request, undefined);
        return portal.confirmPartial();
      };
      const initial = await submitDraft();
      assert.ok(initial);
      assert.equal(portal.entries()[0], cat);
      assert.equal(portal.window.document.activeElement, brand);
      assert.equal(brand.value, 'Royal Canin');
      assert.equal(cat.querySelector('.selected-photos .hint').textContent, file.name);
      assert.ok(breed.classList.contains('catalog-input--selected'));
      assert.equal(await portal.submit(), undefined);
      brand.closest('.catalog-field').querySelector('.catalog-suggestions button').click();
      const retry = await submitDraft();
      const { cats } = JSON.parse(await retry.body.get('submission').text());
      assert.deepEqual(cats[0].optionIds, { foodBrand: 'brand-royal', breed: 'breed-persian' });
      assert.equal(retry.body.get(cats[0].photoKeys[0]).name, 'vaccine.jpg');
    },
  );
}

test('a partial confirmation closes on expiry and discards its pending submission', async (t) => {
  const portal = await openForm(t, {
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    cats: [existing],
  });
  const { window } = portal;
  let expire;
  window.setTimeout = (callback) => {
    expire = callback;
    return 0;
  };
  enter(window, portal.entries()[0], 'foodBrand', 'Proposed food');
  assert.equal(await portal.submit(), undefined);
  assert.ok(window.document.querySelector('#partial-submission').open);
  expire();
  assert.equal(window.document.querySelector('dialog[open]'), null);
  assert.ok(portal.form.hidden);
  assert.equal(window.document.activeElement.id, 'status');
  assert.equal(await portal.confirmPartial(), undefined);
});

test('selected HEIC falls back to an authenticated JPEG preview and clearing revokes its URLs', async (t) => {
  const revoked = [];
  let object = 0;
  const portal = await openForm(
    t,
    { allowNewCats: true, cats: [] },
    {
      response: () => new Response('preview', { headers: { 'Content-Type': 'image/jpeg' } }),
      urls: {
        createObjectURL: () => `blob:photo-${++object}`,
        revokeObjectURL: (url) => revoked.push(url),
      },
    },
  );
  const [cat] = portal.entries();
  const input = cat.querySelector('input[type="file"]:not([name="profilePhoto"])');
  const file = new File(['photo'], 'dose.HEIC', { type: 'image/heic' });
  chooseFiles(portal.window, input, [file]);
  assert.equal(cat.querySelector('.remove-cat').hidden, true);

  const disclosure = cat.querySelector('details');
  await setOpen(disclosure, false);
  assert.equal(cat.querySelector('.remove-cat').hidden, true);
  await setOpen(disclosure, true);

  const image = cat.querySelector('.selected-photos img');
  assert.equal(image.getAttribute('src'), 'blob:photo-1');
  image.dispatchEvent(new portal.window.Event('error'));
  await tick();
  const preview = portal.requests.find((request) => request.path === '/api/intake/photo-preview');
  assert.equal(preview.method, 'POST');
  assert.equal(preview.headers.Authorization, 'Bearer example');
  assert.equal(preview.body.get('photo').name, 'dose.HEIC');
  assert.equal(image.getAttribute('src'), 'blob:photo-2');

  const enlarge = image.closest('button');
  enlarge.focus();
  enlarge.click();
  const dialog = portal.window.document.querySelector('dialog[open]');
  assert.equal(dialog.querySelector('img').getAttribute('src'), 'blob:photo-2');
  assert.equal(portal.window.document.activeElement, dialog.querySelector('button'));
  dialog.dispatchEvent(new portal.window.Event('cancel', { cancelable: true }));
  assert.equal(dialog.open, false);
  assert.equal(dialog.querySelector('img').hasAttribute('src'), false);
  assert.equal(portal.window.document.activeElement, enlarge);
  assert.equal(
    portal.requests.some(({ path }) => path === '/api/intake/submissions'),
    false,
  );

  cat.querySelector('button[aria-label="Quitar foto dose.HEIC"]').click();
  assert.equal(cat.querySelector('.selected-photos img'), null);
  assert.deepEqual(revoked, ['blob:photo-1', 'blob:photo-2']);
  await setOpen(disclosure, false);
  assert.equal(cat.querySelector('.remove-cat').hidden, false);
});

for (const kind of ['evidence', 'portrait']) {
  test(`marks a rejected ${kind} on its cat and sends both drafts after correction`, async (t) => {
    const portal = await openForm(
      t,
      {
        cats: [
          { ...existing, requestedFields: ['careInstructions', 'vaccineEvidence'] },
          {
            catId: 'second-cat',
            fields: { name: 'Luna' },
            requestedFields: [kind === 'portrait' ? 'profilePhoto' : 'vaccineEvidence'],
          },
        ],
      },
      {
        response: () => Response.json({ code: 'CAT_PHOTO_UNDECODABLE' }, { status: 400 }),
      },
    );
    const { window } = portal;
    const [first, second] = portal.entries();
    const instructions = enter(window, first, 'careInstructions', 'Mezclar con agua');
    const proof = first.querySelector('input[type="file"]');
    const problem = second.querySelector('input[type="file"]');
    const good = new File(['good'], 'first.jpg', { type: 'image/jpeg' });
    const bad = new File(['bad'], 'unreadable.jpg', { type: 'image/jpeg' });
    const replacement = new File(['replacement'], 'second.jpg', { type: 'image/jpeg' });
    chooseFiles(window, proof, [good]);
    chooseFiles(window, problem, [bad]);
    second.querySelector('img').dispatchEvent(new window.Event('error'));
    await tick();

    assert.equal(await portal.submit(), undefined);
    assert.equal(window.document.activeElement, problem);
    assert.match(fieldProblem(problem), /unreadable\.jpg/);
    assert.equal(proof.hasAttribute('aria-invalid'), false);
    assert.equal(instructions.value, 'Mezclar con agua');

    second.querySelector('.photo-remove').click();
    chooseFiles(window, problem, [replacement]);
    assert.equal(problem.hasAttribute('aria-invalid'), false);
    const post = await portal.submit();
    const { cats } = JSON.parse(await post.body.get('submission').text());
    assert.deepEqual(
      cats.map(({ catId }) => catId),
      ['registered-cat', 'second-cat'],
    );
    assert.equal(cats[0].fields.careInstructions, 'Mezclar con agua');
    assert.equal(post.body.get(cats[0].photoKeys[0]).name, good.name);
    assert.equal(post.body.get(cats[1].portraitKey ?? cats[1].photoKeys[0]).name, replacement.name);
  });
}

for (const kind of ['evidence', 'portrait']) {
  test(`marks the ${kind} rejected on submission and preserves both cats for retry`, async (t) => {
    const portrait = kind === 'portrait';
    const firstProof = new File(['first'], 'first.jpg', { type: 'image/jpeg' });
    const secondProof = new File(['second'], 'second.jpg', { type: 'image/jpeg' });
    const bad = new File(['GIF89a'], 'bad.jpg', { type: 'image/jpeg' });
    const replacement = new File(['replacement'], 'new.jpg', { type: 'image/jpeg' });
    let attempts = 0;
    const portal = await openForm(
      t,
      {
        cats: [
          { ...existing, requestedFields: ['careInstructions', 'vaccineEvidence'] },
          {
            catId: 'second-cat',
            fields: { name: 'Luna' },
            requestedFields: portrait ? ['profilePhoto', 'vaccineEvidence'] : ['vaccineEvidence'],
          },
        ],
      },
      {
        submit: () =>
          ++attempts === 1
            ? Response.json(
                {
                  code: 'CAT_PHOTO_UNSUPPORTED_FORMAT',
                  photo: portrait ? { catIndex: 1 } : { catIndex: 1, evidenceIndex: 1 },
                },
                { status: 400 },
              )
            : new Response(null, { status: 204 }),
      },
    );
    const { window } = portal;
    const [first, second] = portal.entries();
    const instructions = enter(window, first, 'careInstructions', 'Mezclar con agua');
    const firstInput = first.querySelector('input[type="file"]');
    const secondEvidence = second.querySelector('input[type="file"]:not([name="profilePhoto"])');
    const rejectedInput = portrait ? second.querySelector('[name="profilePhoto"]') : secondEvidence;
    chooseFiles(window, firstInput, [firstProof]);
    chooseFiles(window, secondEvidence, portrait ? [secondProof] : [secondProof, bad]);
    if (portrait) chooseFiles(window, rejectedInput, [bad]);
    assert.ok(await portal.submit());
    assert.equal(window.document.activeElement, rejectedInput);
    assert.match(fieldProblem(rejectedInput), /bad\.jpg.*JPEG/);
    assert.doesNotMatch(fieldProblem(rejectedInput), /second\.jpg/);
    if (!portrait) {
      const [retainedPhoto, rejectedPhoto] = second.querySelectorAll('.selected-photos li');
      assert.doesNotMatch(retainedPhoto.textContent, /formato JPEG/);
      assert.match(rejectedPhoto.textContent, /bad\.jpg.*formato JPEG/);
    }
    assert.equal(firstInput.hasAttribute('aria-invalid'), false);
    assert.equal(instructions.value, 'Mezclar con agua');
    assert.equal(await portal.submit(), undefined, 'avoid resending the rejected photo');

    if (portrait) {
      chooseFiles(window, rejectedInput, [replacement]);
    } else {
      second.querySelector('[aria-label="Quitar foto bad.jpg"]').click();
    }
    assert.equal(rejectedInput.hasAttribute('aria-invalid'), false);
    const post = await portal.submit();
    const { cats } = JSON.parse(await post.body.get('submission').text());
    assert.deepEqual(
      cats.map(({ catId }) => catId),
      ['registered-cat', 'second-cat'],
    );
    assert.equal(cats[0].fields.careInstructions, 'Mezclar con agua');
    assert.equal(post.body.get(cats[0].photoKeys[0]).name, firstProof.name);
    assert.deepEqual(
      cats[1].photoKeys.map((key) => post.body.get(key).name),
      [secondProof.name],
    );
    if (portrait) assert.equal(post.body.get(cats[1].portraitKey).name, replacement.name);
    assert.equal(attempts, 2);
  });
}

test('a late photo rejection does not mark a replacement or a later global error', async (t) => {
  let release;
  const pending = new Promise((resolve) => (release = resolve));
  let attempts = 0;
  const portal = await openForm(
    t,
    { cats: [{ ...existing, requestedFields: ['profilePhoto'] }] },
    {
      submit: () =>
        ++attempts === 1
          ? pending
          : Response.json({ code: 'CAT_PHOTO_FILE_TOO_LARGE' }, { status: 400 }),
    },
  );
  const { window } = portal;
  const [cat] = portal.entries();
  const portrait = cat.querySelector('[name="profilePhoto"]');
  chooseFiles(window, portrait, [new File(['first'], 'bad.jpg', { type: 'image/jpeg' })]);
  assert.ok(await portal.submit());
  chooseFiles(window, portrait, [new File(['second'], 'new.jpg', { type: 'image/jpeg' })]);
  release(
    Response.json(
      { code: 'CAT_PHOTO_UNSUPPORTED_FORMAT', photo: { catIndex: 0 } },
      { status: 400 },
    ),
  );
  await tick();
  assert.equal(portrait.hasAttribute('aria-invalid'), false);
  const retry = await portal.submit();
  const { cats } = JSON.parse(await retry.body.get('submission').text());
  assert.equal(retry.body.get(cats[0].portraitKey).name, 'new.jpg');
  assert.equal(portrait.hasAttribute('aria-invalid'), false);
  assert.match(window.document.querySelector('#error').textContent, /32 MiB/);
});

for (const kind of ['evidence', 'portrait']) {
  for (const previewStatus of [400, 503]) {
    test(`keeps the submitted ${kind} rejection after a late ${previewStatus} preview`, async (t) => {
      const portrait = kind === 'portrait';
      let finishPreview;
      const pendingPreview = new Promise((resolve) => (finishPreview = resolve));
      let submissions = 0;
      const portal = await openForm(
        t,
        {
          cats: [{ ...existing, requestedFields: [portrait ? 'profilePhoto' : 'vaccineEvidence'] }],
        },
        {
          response: () => pendingPreview,
          submit: () =>
            ++submissions === 1
              ? Response.json(
                  {
                    code: 'CAT_PHOTO_UNSUPPORTED_FORMAT',
                    photo: portrait ? { catIndex: 0 } : { catIndex: 0, evidenceIndex: 0 },
                  },
                  { status: 400 },
                )
              : new Response(null, { status: 204 }),
        },
      );
      const { window } = portal;
      const [cat] = portal.entries();
      const input = cat.querySelector('input[type="file"]');
      chooseFiles(window, input, [new File(['bad'], 'bad.jpg', { type: 'image/jpeg' })]);
      cat.querySelector('img').dispatchEvent(new window.Event('error'));
      assert.equal(
        portal.requests.filter(({ path }) => path === '/api/intake/photo-preview').length,
        1,
      );
      assert.ok(await portal.submit());
      assert.match(fieldProblem(input), /bad\.jpg.*formato JPEG/);

      finishPreview(
        previewStatus === 503
          ? new Response(null, { status: previewStatus })
          : Response.json({ code: 'CAT_PHOTO_UNDECODABLE' }, { status: previewStatus }),
      );
      await tick();
      const photoArea = cat.querySelector(
        portrait ? '.profile-photo > p.hint' : '.selected-photos',
      );
      assert.match(photoArea.textContent, /bad\.jpg.*formato JPEG/);
      assert.equal(await portal.submit(), undefined, 'the same rejected photo must stay blocked');
      assert.match(fieldProblem(input), /bad\.jpg.*formato JPEG/);

      cat.querySelector('.photo-remove').click();
      const replacement = new File(['replacement'], 'new.jpg', { type: 'image/jpeg' });
      chooseFiles(window, input, [replacement]);
      assert.equal(input.hasAttribute('aria-invalid'), false);
      const post = await portal.submit();
      const { cats } = JSON.parse(await post.body.get('submission').text());
      assert.equal(
        post.body.get(cats[0].portraitKey ?? cats[0].photoKeys[0]).name,
        replacement.name,
      );
      assert.equal(submissions, 2);
    });
  }
}

test('rejects empty proof and portrait files without replacing existing selections', async (t) => {
  const portal = await openForm(t, {
    cats: [
      { ...existing, requestedFields: ['careInstructions', 'vaccineEvidence'] },
      { catId: 'second-cat', fields: { name: 'Luna' }, requestedFields: ['profilePhoto'] },
    ],
  });
  const { window } = portal;
  const [first, second] = portal.entries();
  enter(window, first, 'careInstructions', 'Mezclar con agua');
  const evidenceInput = first.querySelector('input[type="file"]');
  const portraitInput = second.querySelector('input[type="file"]');
  const proof = new File(['proof'], 'proof.jpg', { type: 'image/jpeg' });
  const portrait = new File(['portrait'], 'portrait.jpg', { type: 'image/jpeg' });
  const empty = new File([], 'empty.jpg', { type: 'image/jpeg' });
  chooseFiles(window, evidenceInput, [proof]);
  chooseFiles(window, portraitInput, [portrait]);
  chooseFiles(window, evidenceInput, [empty]);
  assert.match(fieldProblem(evidenceInput), /empty\.jpg.*vacía/);
  assert.equal(first.querySelector('.selected-photos .hint').textContent, proof.name);
  chooseFiles(window, portraitInput, [empty]);
  assert.match(fieldProblem(portraitInput), /empty\.jpg.*vacía/);
  assert.match(second.querySelector('.file-picker-status').textContent, /portrait\.jpg/);
  assert.equal(
    portal.requests.filter(({ path }) => path === '/api/intake/photo-preview').length,
    0,
  );

  const post = await portal.submit();
  const { cats } = JSON.parse(await post.body.get('submission').text());
  assert.equal(cats[0].fields.careInstructions, 'Mezclar con agua');
  assert.deepEqual(
    cats[0].photoKeys.map((key) => post.body.get(key).name),
    [proof.name],
  );
  assert.equal(post.body.get(cats[1].portraitKey).name, portrait.name);
});

for (const kind of ['evidence', 'portrait']) {
  test(`a temporary preview failure does not block sending the ${kind} photo`, async (t) => {
    const portrait = kind === 'portrait';
    const portal = await openForm(
      t,
      { cats: [{ ...existing, requestedFields: [portrait ? 'profilePhoto' : 'vaccineEvidence'] }] },
      { response: () => new Response(null, { status: 503 }) },
    );
    const [cat] = portal.entries();
    const input = cat.querySelector('input[type="file"]');
    const file = new File(['photo'], 'proof.HEIC', { type: 'image/heic' });
    chooseFiles(portal.window, input, [file]);
    if (!portrait) {
      cat.querySelector('.selected-photos img').dispatchEvent(new portal.window.Event('error'));
    }
    await tick();
    const photoArea = cat.querySelector(portrait ? '.profile-photo > p.hint' : '.selected-photos');
    assert.match(photoArea.textContent, /Vista previa no disponible/);
    const post = await portal.submit();
    const { cats } = JSON.parse(await post.body.get('submission').text());
    assert.equal(post.body.get(cats[0].portraitKey ?? cats[0].photoKeys[0]).name, file.name);
  });
}

test('adds photos across chooser sessions and rejects a sixth without losing earlier photos', async (t) => {
  const portal = await openForm(t, {
    cats: [
      {
        ...existing,
        requestedFields: ['foodBrand', 'vaccineEvidence'],
        revision: 2,
        proposedFields: { foodBrand: 'Proposed food' },
        photos: [{ id: 'first' }, { id: 'second' }],
      },
    ],
  });
  const [cat] = portal.entries();
  const input = cat.querySelector('input[type="file"]:not([name="profilePhoto"])');
  const files = Array.from(
    { length: 4 },
    (_, index) => new File(['photo'], 'photo-' + index + '.jpg'),
  );
  const names = () =>
    [...cat.querySelectorAll('.selected-photos .hint')].map((el) => el.textContent);
  const attachmentCount = () => cat.querySelector('.file-picker-status').textContent;

  assert.equal(cat.querySelector('.file-picker-button').textContent, 'Elegir fotos');
  assert.equal(attachmentCount(), '2 fotos adjuntas');
  chooseFiles(portal.window, input, files.slice(0, 2));
  assert.equal(attachmentCount(), '4 fotos adjuntas');
  input.dispatchEvent(new portal.window.Event('cancel', { bubbles: true }));
  assert.equal(attachmentCount(), '4 fotos adjuntas');
  chooseFiles(portal.window, input, files.slice(2, 3));
  chooseFiles(portal.window, input, files.slice(3));
  assert.match(cat.querySelector('[role="alert"]').textContent, /cinco fotos/);
  assert.deepEqual(names(), ['photo-0.jpg', 'photo-1.jpg', 'photo-2.jpg']);
  assert.equal(attachmentCount(), '5 fotos adjuntas');

  cat.querySelector('button[aria-label="Quitar comprobante 1"]').click();
  assert.equal(attachmentCount(), '4 fotos adjuntas');
  chooseFiles(portal.window, input, files.slice(3));
  assert.deepEqual(
    names(),
    files.map(({ name }) => name),
  );
  cat.querySelector('button[aria-label="Quitar foto photo-1.jpg"]').click();
  assert.equal(attachmentCount(), '4 fotos adjuntas');
  assert.equal(portal.window.document.activeElement, input);
  assert.equal(portal.requests.filter(({ path }) => path === '/api/intake/submissions').length, 0);

  const post = await portal.submit();
  const { cats } = JSON.parse(await post.body.get('submission').text());
  assert.deepEqual(cats[0].retainedPhotoIds, ['second']);
  assert.deepEqual(
    cats[0].photoKeys.map((key) => post.body.get(key).name),
    ['photo-0.jpg', 'photo-2.jpg', 'photo-3.jpg'],
  );
});

test('rejects a photo over 8 MiB and keeps the valid draft', async (t) => {
  const portal = await openForm(t, {
    cats: [{ ...existing, requestedFields: ['foodBrand', 'vaccineEvidence'] }],
  });
  const [cat] = portal.entries();
  const field = enter(portal.window, cat, 'foodBrand', 'Updated food');
  const input = cat.querySelector('input[type="file"]:not([name="profilePhoto"])');
  const large = new File([new Uint8Array(8 * 1024 * 1024 + 1)], 'large.jpg');
  chooseFiles(portal.window, input, [new File(['photo'], 'first.jpg')]);
  chooseFiles(portal.window, input, [large]);
  assert.match(cat.querySelector('[role="alert"]').textContent, /8 MiB/);
  assert.equal(field.value, 'Updated food');
  const post = await portal.submit();
  assert.equal(post.body.get('photo-0-0').name, 'first.jpg');
  assert.equal(post.body.has('photo-0-1'), false);
});

test('rejects more than 32 MiB in new photos across the household and preserves the prior selection', async (t) => {
  const portal = await openForm(t, {
    cats: [
      { ...existing, requestedFields: ['vaccineEvidence'] },
      { ...existing, catId: 'second-cat', requestedFields: ['vaccineEvidence'] },
    ],
  });
  const [first, second] = portal.entries();
  const input = (cat) => cat.querySelector('input[type="file"]:not([name="profilePhoto"])');
  const files = Array.from(
    { length: 5 },
    (_, index) => new File([new Uint8Array(8 * 1024 * 1024)], 'photo-' + index + '.jpg'),
  );
  chooseFiles(portal.window, input(first), files.slice(0, 3));
  chooseFiles(portal.window, input(second), files.slice(3, 4));
  chooseFiles(portal.window, input(second), files.slice(4));
  assert.match(second.querySelector('[role="alert"]').textContent, /32 MiB/);
  assert.equal(second.querySelector('.selected-photos .hint').textContent, files[3].name);
  const post = await portal.submit();
  const { cats } = JSON.parse(await post.body.get('submission').text());
  assert.deepEqual(
    cats.map(({ photoKeys }) => photoKeys.length),
    [3, 1],
  );
});

test('shows demo photo limits and distinguishes a spent demo quota from temporary throttling', async (t) => {
  let attempts = 0;
  const portal = await openForm(
    t,
    { cats: [{ ...existing, requestedFields: ['vaccineEvidence'] }] },
    {
      demo: true,
      submit: () =>
        ++attempts === 1
          ? Response.json({ code: 'DEMO_PHOTO_UPLOAD_LIMIT_REACHED' }, { status: 429 })
          : new Response(null, { status: 429 }),
    },
  );
  const [cat] = portal.entries();
  const evidence = cat.querySelector('input[type="file"][multiple]');
  assert.match(evidence.closest('label').textContent, /8 MiB entre todas las fotos nuevas/);
  chooseFiles(portal.window, evidence, [new File([new Uint8Array(8 * 1024 * 1024)], 'first.jpg')]);
  chooseFiles(portal.window, evidence, [new File(['photo'], 'extra.jpg')]);
  assert.match(cat.querySelector('[role="alert"]').textContent, /superan los 8 MiB/);

  await portal.submit();
  assert.match(portal.form.querySelector('#error').textContent, /se restablezca la demo/);
  const retry = await portal.submit();
  assert.match(
    portal.form.querySelector('#error').textContent,
    /Volvé a intentar el envío más tarde/,
  );
  assert.equal(retry.body.get('photo-0-0').name, 'first.jpg');
  assert.equal(retry.body.has('photo-0-1'), false);
});

test('retained JPEG enlarges in the form, restores focus and closes on departure', async (t) => {
  const revoked = [];
  const portal = await openForm(
    t,
    { cats: [{ ...existing, revision: 2, photos: [{ id: 'retained' }] }] },
    {
      retainedResponse: () =>
        new Response('preview', { headers: { 'Content-Type': 'image/jpeg' } }),
      urls: {
        createObjectURL: () => 'blob:retained',
        revokeObjectURL: (url) => revoked.push(url),
      },
    },
  );
  const [cat] = portal.entries();
  const enlarge = cat.querySelector('.retained-photos button');
  enlarge.focus();
  enlarge.click();
  const dialog = portal.window.document.querySelector('dialog[open]');
  assert.equal(dialog.querySelector('img').getAttribute('src'), 'blob:retained');
  const request = portal.requests.find(({ path }) => path === '/api/intake/photos/retained');
  assert.equal(request.headers.Authorization, 'Bearer example');
  dialog.querySelector('button').click();
  assert.equal(dialog.open, false);
  assert.equal(portal.window.document.activeElement, enlarge);

  enlarge.click();
  portal.window.dispatchEvent(new portal.window.PageTransitionEvent('pagehide'));
  assert.equal(dialog.open, false);
  assert.deepEqual(revoked, ['blob:retained']);
  assert.equal(
    portal.requests.some(({ path }) => path === '/api/intake/submissions'),
    false,
  );
});

test('portrait and proofs share the full-image viewer and dismiss only from the backdrop', async (t) => {
  const revoked = [];
  let object = 0;
  const portal = await openForm(
    t,
    {
      cats: [{ ...existing, requestedFields: ['profilePhoto', 'vaccineEvidence'] }],
    },
    {
      urls: {
        createObjectURL: () => `blob:photo-${++object}`,
        revokeObjectURL: (url) => revoked.push(url),
      },
    },
  );
  const { window } = portal;
  const [cat] = portal.entries();
  const portrait = cat.querySelector('[name="profilePhoto"]');
  const proof = cat.querySelector('input[multiple]');
  chooseFiles(window, portrait, [new File(['portrait'], 'portrait.jpg', { type: 'image/jpeg' })]);
  chooseFiles(window, proof, [new File(['proof'], 'proof.jpg', { type: 'image/jpeg' })]);
  const zoom = cat.querySelector('.profile-photo-controls label:last-child input');
  zoom.value = 150;
  zoom.dispatchEvent(new window.Event('input', { bubbles: true }));
  const portraitButton = cat.querySelector('button[aria-label="Ampliar foto de perfil"]');
  const proofButton = cat.querySelector('button[aria-label="Ampliar proof.jpg"]');
  const viewer = window.document.querySelector('.photo-viewer');
  viewer.getBoundingClientRect = () => ({ left: 100, right: 300, top: 100, bottom: 300 });
  const click = (target, coordinate) => {
    const options = { bubbles: true, clientX: coordinate, clientY: coordinate };
    target.dispatchEvent(new window.MouseEvent('pointerdown', options));
    target.dispatchEvent(new window.MouseEvent('click', options));
  };

  for (const [trigger, source] of [
    [portraitButton, 'blob:photo-1'],
    [proofButton, 'blob:photo-2'],
  ]) {
    trigger.click();
    assert.equal(viewer.open, true);
    const fullImage = viewer.querySelector('img');
    assert.equal(fullImage.getAttribute('src'), source);
    assert.equal(fullImage.style.transform, '');
    click(fullImage, 150);
    click(viewer, 150);
    assert.equal(viewer.open, true);
    click(viewer, 50);
    assert.equal(viewer.open, false);
    assert.equal(window.document.activeElement, trigger);
  }

  portraitButton.click();
  viewer.querySelector('button[aria-label="Cerrar imagen"]').click();
  assert.equal(viewer.open, false);
  assert.equal(window.document.activeElement, portraitButton);
  cat.querySelector('button[aria-label="Quitar foto nueva"]').click();
  assert.equal(window.document.activeElement, portrait);
  assert.deepEqual(revoked, ['blob:photo-1']);
});

test('shows only each cat’s authorized request and separates it from review and closure', async (t) => {
  const portal = await openForm(t, {
    allowNewCats: false,
    cats: [
      {
        catId: 'mora',
        fields: { name: 'Mora', color: 'Gris', foodBrand: 'Royal Canin' },
        requestedFields: ['foodDetail'],
        outstandingFields: ['foodDetail'],
        status: 'REQUESTED',
      },
      {
        catId: 'sol',
        fields: { name: 'Sol' },
        proposedFields: { coat: 'Corto' },
        requestedFields: ['coat'],
        outstandingFields: [],
        revision: 1,
        status: 'SUBMITTED',
      },
      { catId: 'pepa', fields: { name: 'Pepa' }, status: 'CLOSED' },
    ],
  });
  const [mora, sol, pepa] = portal.entries();
  assert.ok(mora.querySelector('[name="foodDetail"]'));
  assert.doesNotMatch(
    mora.innerHTML,
    /name="(?:color|foodBrand|profilePhoto)"|Modificar otros datos|Piedritas/,
  );
  assert.match(mora.textContent, /Royal Canin/);
  assert.match(mora.textContent, /Datos pendientes/);
  assert.match(sol.textContent, /En revisión/);
  assert.doesNotMatch(sol.textContent, /Datos pendientes/);
  assert.equal(sol.querySelector('[name="coat"]').value, 'Corto');
  assert.match(pepa.textContent, /Ficha cerrada/);
  assert.equal(pepa.querySelector('input, select, textarea'), null);
  assert.equal(portal.form.querySelector('#add-cat').hidden, true);

  enter(portal.window, mora, 'foodDetail', 'Kitten');
  const post = await portal.submit();
  assert.ok(post);
  const { cats } = JSON.parse(await post.body.get('submission').text());
  assert.deepEqual(
    cats.map(({ catId, fields }) => ({ catId, fields })),
    [{ catId: 'mora', fields: { foodDetail: 'Kitten' } }],
  );
});

test('remembers dismissed vaccine help on the next invitation and can reopen it', async (t) => {
  const invitation = {
    cats: [
      {
        ...existing,
        requestedFields: ['lastRabiesDate', 'vaccineEvidence'],
        outstandingFields: ['lastRabiesDate', 'vaccineEvidence'],
        status: 'REQUESTED',
      },
    ],
  };
  const portal = await openForm(t, invitation);
  const panel = portal.form.querySelector('.educational-help');
  assert.ok(panel);
  const explanation = panel.querySelector('.help-explanation');
  assert.equal(explanation.hidden, false);
  panel.querySelector('button').click();
  assert.equal(explanation.hidden, true);
  assert.equal(panel.querySelector('button').textContent.trim(), '¿Qué comprobante sirve?');
  assert.match(
    portal.form.querySelector('input[multiple]').closest('label').textContent,
    /Adjuntá al menos una foto del comprobante/,
  );

  const next = await openForm(t, invitation, {
    storage: Object.entries(portal.window.localStorage),
  });
  const nextPanel = next.form.querySelector('.educational-help');
  const nextExplanation = nextPanel.querySelector('.help-explanation');
  assert.equal(nextExplanation.hidden, true);
  nextPanel.querySelector('button').click();
  assert.equal(nextExplanation.hidden, false);
});

test('new cat identity help explains uncertain birth and breed and can be reopened', async (t) => {
  const portal = await openForm(t, { allowNewCats: true, cats: [] });
  const panel = portal.form.querySelector('[data-help="identity"]');
  assert.match(panel.textContent, /elegila si aparece en la lista/);
  assert.match(panel.textContent, /Solo sé el año/);
  panel.querySelector('button').click();
  assert.equal(panel.querySelector('.help-explanation').hidden, true);
  assert.match(panel.querySelector('button').textContent, /raza y la fecha/);
  panel.querySelector('button').click();
  assert.equal(panel.querySelector('.help-explanation').hidden, false);
});

test('an existing portrait can be sent independently of requested vaccine dates and proof', async (t) => {
  const requestedFields = ['profilePhoto', 'lastRabiesDate', 'vaccineEvidence'];
  const portal = await openForm(t, {
    cats: [
      {
        ...existing,
        requestedFields,
        outstandingFields: requestedFields,
        status: 'REQUESTED',
      },
    ],
  });
  const [cat] = portal.entries();
  chooseFiles(portal.window, cat.querySelector('[name="profilePhoto"]'), [
    new File(['portrait'], 'portrait.jpg', { type: 'image/jpeg' }),
  ]);
  assert.equal(await portal.submit(), undefined);
  const dialog = portal.window.document.querySelector('#partial-submission');
  assert.match(dialog.textContent, /Fecha de aplicación de la antirrábica/);
  assert.match(dialog.textContent, /Fotos de comprobantes/);
  assert.doesNotMatch(dialog.querySelector('#partial-cats').textContent, /Foto de perfil/);
  const post = await portal.confirmPartial();
  const { cats } = JSON.parse(await post.body.get('submission').text());
  assert.deepEqual(cats[0].fields, {});
  assert.equal(post.body.get(cats[0].portraitKey).name, 'portrait.jpg');
});

test('a family sees only unanswered cats when other proposals were approved during editing', async (t) => {
  const edited = { ...existing, requestedFields: ['careInstructions', 'profilePhoto'] };
  const registered = {
    catId: 'approved-existing',
    fields: { name: 'Luna' },
    requestedFields: ['personality'],
    outstandingFields: ['personality'],
  };
  const newProposal = {
    catId: null,
    draftId: 'new-draft',
    revision: 1,
    proposedFields: { name: 'Nube' },
    outstandingFields: ['careInstructions'],
    status: 'SUBMITTED',
  };
  const needsReply = {
    catId: 'still-open',
    fields: { name: 'Coco' },
    requestedFields: ['lastRabiesDate', 'vaccineEvidence'],
    outstandingFields: ['lastRabiesDate', 'vaccineEvidence'],
  };
  let cats = [edited, registered, newProposal, needsReply];
  const portal = await openForm(t, () => ({ cats, allowNewCats: true }));
  const [card] = portal.entries();
  const instructions = enter(portal.window, card, 'careInstructions', 'Come en dos porciones.');
  chooseFiles(portal.window, card.querySelector('[name="profilePhoto"]'), [
    new File(['portrait'], 'portrait.jpg', { type: 'image/jpeg' }),
  ]);
  cats = [edited, { ...registered, status: 'CLOSED', outstandingFields: [] }, needsReply];
  assert.equal(await portal.submit(), undefined);
  const dialog = portal.window.document.querySelector('#partial-submission');
  assert.equal(dialog.open, true);
  assert.deepEqual(
    [...dialog.querySelectorAll('#partial-cats strong')].map((name) => name.textContent),
    ['Coco'],
  );
  dialog.querySelector('#complete-partial').click();
  assert.equal(instructions.value, 'Come en dos porciones.');
  assert.ok(card.querySelector('.profile-photo img').getAttribute('src'));

  cats = [edited, { ...needsReply, status: 'SUBMITTED', revision: 1, outstandingFields: [] }];
  const post = await portal.submit();
  assert.equal(dialog.open, false);
  const { cats: submitted } = JSON.parse(await post.body.get('submission').text());
  assert.equal(submitted.length, 1);
  assert.equal(submitted[0].catId, edited.catId);
  assert.deepEqual(submitted[0].fields, { careInstructions: 'Come en dos porciones.' });
  assert.equal(post.body.get(submitted[0].portraitKey).name, 'portrait.jpg');
});

test('a failed pending check keeps the same draft available to retry without uploading', async (t) => {
  const edited = { ...existing, requestedFields: ['careInstructions', 'profilePhoto'] };
  const pending = {
    catId: 'pending-cat',
    fields: { name: 'Luna' },
    requestedFields: ['personality'],
    outstandingFields: ['personality'],
  };
  let offline = false;
  const portal = await openForm(t, () => {
    if (offline) throw new TypeError('Network unavailable');
    return { cats: [edited, pending], allowNewCats: false };
  });
  const [card] = portal.entries();
  const instructions = enter(portal.window, card, 'careInstructions', 'Come en dos porciones.');
  const portraitPicker = card.querySelector('[name="profilePhoto"]');
  chooseFiles(portal.window, portraitPicker, [
    new File(['portrait'], 'portrait.jpg', { type: 'image/jpeg' }),
  ]);
  offline = true;
  assert.equal(await portal.submit(), undefined);
  assert.match(portal.form.querySelector('#error').textContent, /Tus cambios siguen en la ficha/);
  assert.equal(portal.form.querySelector('fieldset').disabled, false);
  assert.equal(instructions.value, 'Come en dos porciones.');
  assert.equal(
    portal.requests.some(
      ({ path, method }) => path.startsWith('/api/intake/') && method === 'POST',
    ),
    false,
  );

  offline = false;
  assert.equal(await portal.submit(), undefined);
  const post = await portal.confirmPartial();
  const { cats } = JSON.parse(await post.body.get('submission').text());
  assert.equal(post.body.get(cats[0].portraitKey).name, 'portrait.jpg');
  assert.equal(portal.requests.filter(({ path }) => path === '/api/intake/submissions').length, 1);
});

test('a date refresh detects that an edited cat was closed before sending its draft', async (t) => {
  const edited = { ...existing, requestedFields: ['lastRabiesDate', 'vaccineEvidence'] };
  let cats = [edited];
  const portal = await openForm(t, () => ({
    cats,
    vaccineDateRange: { min: '2025-12-26', max: '2026-12-26' },
  }));
  const [card] = portal.entries();
  const dose = enter(portal.window, card, 'lastRabiesDate', '2026-12-26');
  chooseFiles(portal.window, card.querySelector('.attachments input'), [
    new File(['proof'], 'vaccine.jpg', { type: 'image/jpeg' }),
  ]);
  cats = [{ ...edited, status: 'CLOSED', requestedFields: [], outstandingFields: [] }];
  assert.equal(await portal.submit(), undefined);
  assert.match(portal.window.document.querySelector('#status').textContent, /La ficha cambió/);
  assert.equal(dose.value, '2026-12-26');
  assert.equal(portal.entries()[0], card);
  assert.match(card.querySelector('.selected-photos').textContent, /vaccine.jpg/);
  assert.equal(
    portal.requests.some(({ path }) => path === '/api/intake/submissions'),
    false,
  );
});

test('reopens a received cat with staged photos and clears the form when the server closes the link', async (t) => {
  let phase = 'requested';
  const invitation = {
    allowNewCats: false,
    cats: [
      {
        ...existing,
        requestedFields: ['profilePhoto'],
        outstandingFields: ['profilePhoto'],
        status: 'REQUESTED',
      },
    ],
  };
  const portal = await openForm(
    t,
    () => {
      if (phase === 'closed') return new Response(null, { status: 404 });
      if (phase === 'requested') return invitation;
      return {
        ...invitation,
        cats: [
          {
            ...invitation.cats[0],
            revision: 1,
            outstandingFields: [],
            status: 'SUBMITTED',
            photos: [
              { id: 'submitted-portrait', frame: { frameX: 20, frameY: 72, frameZoom: 130 } },
            ],
          },
        ],
      };
    },
    {
      submit: () => {
        phase = 'submitted';
        return new Response(null, { status: 204 });
      },
      retainedResponse: () =>
        new Response('preview', { headers: { 'Content-Type': 'image/jpeg' } }),
    },
  );
  const { window } = portal;
  chooseFiles(window, portal.entries()[0].querySelector('[name="profilePhoto"]'), [
    new File(['portrait'], 'portrait.jpg', { type: 'image/jpeg' }),
  ]);
  assert.ok(await portal.submit());
  assert.match(window.document.querySelector('#status').textContent, /Recibimos la ficha de Mora/);

  const reopen = window.document.querySelector('#retry');
  reopen.click();
  await tick();
  const [submitted] = portal.entries();
  assert.match(submitted.textContent, /En revisión/);
  assert.ok(submitted.querySelector('img').getAttribute('src'));
  assert.equal(submitted.querySelector('input[type="range"]').value, '20');
  assert.equal(await portal.submit(), undefined);
  assert.equal(portal.requests.filter(({ path }) => path === '/api/intake/submissions').length, 1);

  submitted.querySelector('[aria-label="Quitar foto adjunta"]').click();
  assert.match(submitted.textContent, /Cambios sin enviar/);
  submitted.querySelector('.portrait-restore').click();
  assert.match(submitted.textContent, /En revisión/);
  submitted.querySelector('[aria-label="Quitar foto adjunta"]').click();
  phase = 'closed';
  const post = await portal.submit();
  const { cats } = JSON.parse(await post.body.get('submission').text());
  assert.equal(cats[0].revision, 1);
  assert.equal(cats[0].removePortrait, true);
  assert.equal(cats[0].portraitKey, undefined);

  phase = 'closed';
  reopen.click();
  await tick();
  assert.equal(portal.form.hidden, true);
  assert.equal(portal.entries().length, 0);
  assert.equal(window.history.state, null);
  assert.match(window.document.querySelector('#status').textContent, /enlace no está disponible/);
});

test('a pre-V37 link can update a complete profile from its optional section', async (t) => {
  const portal = await openForm(t, {
    allowNewCats: false,
    cats: [
      {
        ...existing,
        fields: { name: 'Mora', personality: 'Tranquila', foodBrand: 'Purina' },
        requestedFields: [],
        optionalFields: ['personality', 'foodDetail', 'litterBrand', 'internalNotes'],
        outstandingFields: [],
        status: 'NO_REQUESTS',
      },
    ],
  });
  const [cat] = portal.entries();
  const other = cat.querySelector('.optional-fields');
  assert.equal(cat.querySelector('details').open, true);
  assert.match(cat.textContent, /Sin datos pendientes/);
  assert.match(other.querySelector('summary').textContent, /Modificar otros datos de este gato/);
  assert.equal(other.open, false);
  assert.equal(other.querySelector('[name="personality"]').value, 'Tranquila');
  assert.equal(cat.querySelector('[name="litterBrand"], [name="internalNotes"]'), null);
  assert.equal(portal.form.querySelector('#add-cat').hidden, true);

  await setOpen(other, true);
  enter(portal.window, cat, 'personality', 'Juguetona');
  const post = await portal.submit();
  assert.ok(post);
  assert.equal(portal.window.document.querySelector('#partial-submission').open, false);
  const { cats } = JSON.parse(await post.body.get('submission').text());
  assert.deepEqual(cats[0].fields, { personality: 'Juguetona' });
});

test('a pre-V37 pending portrait can be replaced without turning optional fields into requests', async (t) => {
  const portal = await openForm(
    t,
    {
      allowNewCats: false,
      cats: [
        {
          ...existing,
          requestedFields: ['lastInternalDewormerName'],
          optionalFields: ['profilePhoto', 'color'],
          outstandingFields: ['lastInternalDewormerName'],
          status: 'SUBMITTED',
          revision: 3,
          photos: [{ id: 'legacy-portrait', frame: { frameX: 20, frameY: 72, frameZoom: 130 } }],
        },
      ],
    },
    {
      retainedResponse: () =>
        new Response('preview', { headers: { 'Content-Type': 'image/jpeg' } }),
    },
  );
  const [cat] = portal.entries();
  assert.match(cat.textContent, /Datos pendientes/);
  assert.match(cat.textContent, /En revisión/);
  const other = cat.querySelector('.optional-fields');
  assert.equal(other.open, true);
  const portrait = other.querySelector('[name="profilePhoto"]');
  assert.ok(other.querySelector('.profile-photo img').getAttribute('src'));
  assert.ok(portal.requests.some(({ path }) => path === '/api/intake/photos/legacy-portrait'));
  chooseFiles(portal.window, portrait, [
    new File(['replacement'], 'replacement.jpg', { type: 'image/jpeg' }),
  ]);

  assert.equal(await portal.submit(), undefined);
  const partial = portal.window.document.querySelector('#partial-cats');
  assert.match(partial.textContent, /Último desparasitante interno/);
  assert.doesNotMatch(partial.textContent, /Foto de perfil|Color y marcas/);
  const post = await portal.confirmPartial();
  const { cats } = JSON.parse(await post.body.get('submission').text());
  assert.equal(cats[0].revision, 3);
  assert.equal(cats[0].removePortrait, undefined);
  assert.equal(post.body.get(cats[0].portraitKey).name, 'replacement.jpg');
});
