import { copy } from './intake.es-AR.js';

document.documentElement.lang = copy.locale;
for (const item of document.querySelectorAll('[data-copy]')) {
  item.textContent = copy[item.dataset.copy];
}
for (const item of document.querySelectorAll('[data-copy-aria]')) {
  item.setAttribute('aria-label', copy[item.dataset.copyAria]);
}

const MAX_CATS = 20;
const MAX_PHOTOS_PER_CAT = 5;
const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
const SUBMISSION_FEEDBACK_DELAY_MS = 250;
const MAX_TOTAL_MIB = document.querySelector('#demo-data-notice')?.hidden === false ? 8 : 32;
const MAX_TOTAL_BYTES = MAX_TOTAL_MIB * 1024 * 1024;
const TOTAL_PHOTO_ERROR = copy.totalPhotoLimit(MAX_TOTAL_MIB);
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
const PHOTO_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif'];
const MIN_BIRTH_YEAR = 1000;
const dateFormat = new Intl.DateTimeFormat(copy.locale, {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'UTC',
});
const COAT_OPTIONS = Object.entries(copy.coats);
const VACCINES = ['lastTripleFelineDate', 'lastRabiesDate'];
const PROFILE_DATE_FIELDS = [
  'birthDate',
  'birthYear',
  'lastInternalDewormingDate',
  'lastExternalDewormingDate',
];
const DATE_FIELDS = [...PROFILE_DATE_FIELDS, ...VACCINES];
const CATALOG_FIELDS = new Set([
  'breed',
  'foodBrand',
  'foodDetail',
  'lastInternalDewormerName',
  'lastExternalDewormerName',
]);
const FIELD_GROUPS = {
  identity: [
    ['name', copy.fields.name, 'text', true, 100],
    ['birthDate', copy.fields.birthDate, 'birth', true],
    ['sex', copy.fields.sex, 'select', true],
    ['breed', copy.fields.breed, 'text', true, 100, copy.breedExample],
    ['coat', copy.fields.coat, 'coat', true],
    ['color', copy.fields.color, 'text', true, 100],
  ],
  care: [
    ['personality', copy.fields.personality, 'text', true, 255],
    ['foodBrand', copy.fields.foodBrand, 'text', true, 100, copy.foodBrandExample],
    ['foodDetail', copy.fields.foodDetail, 'text', true, 255, copy.foodDetailExample],
    ['careInstructions', copy.fields.careInstructions, 'textarea', false, 2000],
  ],
  vaccines: [
    ['lastTripleFelineDate', copy.fields.lastTripleFelineDate, 'date', true],
    ['lastRabiesDate', copy.fields.lastRabiesDate, 'date', true],
  ],
  deworming: [
    ['lastInternalDewormerName', copy.fields.lastInternalDewormerName, 'text', false, 100],
    ['lastInternalDewormingDate', copy.fields.lastInternalDewormingDate, 'date'],
    ['lastExternalDewormerName', copy.fields.lastExternalDewormerName, 'text', false, 100],
    ['lastExternalDewormingDate', copy.fields.lastExternalDewormingDate, 'date'],
  ],
};
const FIELDS = Object.values(FIELD_GROUPS).flat();
const SECTION_BY_FIELD = new Map(
  Object.entries(FIELD_GROUPS).flatMap(([group, fields]) => fields.map(([key]) => [key, group])),
);
SECTION_BY_FIELD.set('profilePhoto', 'identity');
SECTION_BY_FIELD.set('vaccineEvidence', 'vaccines');

const form = document.querySelector('#intake');
const editable = document.querySelector('#editable');
const draftNote = document.querySelector('#draft-note');
const cats = document.querySelector('#cats');
const status = document.querySelector('#status');
const errorMessage = document.querySelector('#error');
const fieldError = document.createElement('span');
fieldError.id = 'field-error';
fieldError.className = 'field-error';
fieldError.setAttribute('role', 'alert');
const retry = document.querySelector('#retry');
const addCat = document.querySelector('#add-cat');
const send = document.querySelector('#submit');
const sendLabel = document.querySelector('#submit-label');
const submitStatus = document.querySelector('#submit-status');
const photoViewer = document.querySelector('.photo-viewer');
const photoViewerTitle = photoViewer.querySelector('h2');
const photoViewerImage = photoViewer.querySelector('img');
const photoViewerClose = photoViewer.querySelector('button');
const partialDialog = document.querySelector('#partial-submission');
const partialCats = document.querySelector('#partial-cats');
const cards = [];
const validationErrors = new Map();
const validationAdvisory = element('span', 'validation-advisory', copy.validationAdvisory);
validationAdvisory.setAttribute('role', 'alert');
let catalogOptions = {};
let foodVarieties = [];
let vaccineDateRange;
let dateLimitsTimer;
let invitationRequest;
let allowNewCats = false;
let newCatNumber = 0;
let labelNumber = 0;
let sending = false;
let unconfirmedSubmission;
let submitFeedbackTimer;
let partialSubmission;
let stale = false;
let errorInput;
let expiresAt;
let photoTrigger;
let dialogExpiryTimer;
const sharedToken = new URLSearchParams(location.hash.slice(1)).get('token');
let token = sharedToken || history.state?.intakeToken;

// Keep the WhatsApp fragment out of the visible URL and allow a reload in this tab.
if (location.hash) {
  history.replaceState({ intakeToken: sharedToken }, '', location.pathname + location.search);
}
window.addEventListener('hashchange', () => {
  if (location.hash) location.reload();
});

function element(tag, className, label) {
  const item = document.createElement(tag);
  if (className) item.className = className;
  if (label) item.textContent = label;
  return item;
}

function fieldLabel(title, input, hint) {
  const label = element('label', 'field');
  const name = element('span', '', title);
  name.id = 'label-' + ++labelNumber;
  input.setAttribute('aria-labelledby', name.id);
  label.append(name, input);
  if (hint) {
    const description = element('small', 'hint', hint);
    description.id = name.id + '-hint';
    input.setAttribute('aria-describedby', description.id);
    label.append(description);
  }
  return label;
}

function educationalHelp(id, title, explanation) {
  const key = 'catworld.intake.help.' + id;
  const help = element('div', 'educational-help');
  help.dataset.help = id;
  const details = element('div', 'help-explanation');
  details.id = 'help-' + ++labelNumber;
  details.append(element('strong', '', title), element('p', '', explanation));
  const toggle = element('button', 'secondary help-toggle');
  toggle.type = 'button';
  toggle.setAttribute('aria-controls', details.id);
  help.append(details, toggle);
  function render(expanded) {
    details.hidden = !expanded;
    toggle.textContent = expanded ? '×' : title;
    toggle.setAttribute('aria-expanded', String(expanded));
    toggle.setAttribute('aria-label', copy.toggleHelp(title, expanded));
  }
  help.addEventListener('help-change', (event) => render(event.detail));
  try {
    render(localStorage.getItem(key) !== 'closed');
  } catch {
    render(true);
  }
  toggle.addEventListener('click', () => {
    const expanded = details.hidden;
    try {
      if (expanded) localStorage.removeItem(key);
      else localStorage.setItem(key, 'closed');
    } catch {
      // The visible control still works when storage is disabled.
    }
    for (const panel of form.querySelectorAll('[data-help]')) {
      if (panel.dataset.help === id) {
        panel.dispatchEvent(new CustomEvent('help-change', { detail: expanded }));
      }
    }
  });
  return help;
}

function showStatus(message) {
  status.textContent = message;
  status.hidden = !message;
}

function openContainingDetails(input) {
  for (let parent = input.parentElement; parent; parent = parent.parentElement) {
    if (parent.tagName === 'DETAILS') parent.open = true;
  }
}

function openField(input, options) {
  openContainingDetails(input);
  input.focus(options);
}

function visibleControl(input) {
  return input.classList.contains('file-picker-input') ? input.nextElementSibling : input;
}

function focusWithMessage(input, message) {
  openField(input, { preventScroll: true });

  const control = visibleControl(input);
  const viewportTop = window.visualViewport?.offsetTop ?? 0;
  const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
  const { top, bottom: messageBottom } = message.getBoundingClientRect();
  const bottom = Math.max(messageBottom, control.getBoundingClientRect().bottom);
  if (top >= viewportTop && bottom <= viewportTop + viewportHeight) return;

  const field = input.closest('.field');
  const fieldFits = field && bottom - field.getBoundingClientRect().top <= viewportHeight;
  (fieldFits ? field : message).scrollIntoView?.({ block: 'start', behavior: 'instant' });
}

function removeFieldError(input, error) {
  input.removeAttribute('aria-invalid');
  const description = input
    .getAttribute('aria-describedby')
    ?.split(' ')
    .filter((id) => id !== error.id)
    .join(' ');
  if (description) {
    input.setAttribute('aria-describedby', description);
  } else {
    input.removeAttribute('aria-describedby');
  }
  error.remove();
}

function attachFieldError(input, error) {
  input.setAttribute('aria-invalid', 'true');
  const description = input.getAttribute('aria-describedby');
  input.setAttribute('aria-describedby', description ? error.id + ' ' + description : error.id);
  input.before(error);
}

function showError(message, input) {
  if (errorInput) removeFieldError(errorInput, fieldError);
  errorInput = input;
  errorMessage.textContent = input ? '' : message;
  errorMessage.hidden = Boolean(input) || !message;
  if (input) {
    clearValidationError(input);
    fieldError.textContent = message;
    attachFieldError(input, fieldError);
    focusWithMessage(input, fieldError);
  } else if (message) {
    errorMessage.focus();
  }
}

function clearCards() {
  clearTimeout(dateLimitsTimer);
  closePhotoViewer();
  closePartialSubmission();
  for (const input of validationErrors.keys()) clearValidationError(input);
  for (const { releasePhotos } of cards) releasePhotos();
  cards.length = 0;
  cats.replaceChildren();
  newCatNumber = 0;
}

function closeForm(message, buttonText) {
  unconfirmedSubmission = undefined;
  clearCards();
  form.hidden = true;
  showError('');
  showStatus(message);
  retry.hidden = !buttonText;
  if (buttonText) retry.textContent = buttonText;
}

function endAccess() {
  const wasOpen = !form.hidden;
  token = null;
  history.replaceState(null, '', location.pathname + location.search);
  closeForm(copy.unavailable);
  if (wasOpen) status.focus();
}

function unavailableStatus(code) {
  return code === 401 || code === 403 || code === 404 || code === 410;
}

function request(path, options = {}) {
  return fetch(path, {
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
    ...options,
    headers: { Authorization: 'Bearer ' + token },
  });
}

function catalogKey(value) {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

function sameFieldValue(key, left, right) {
  return CATALOG_FIELDS.has(key) ? catalogKey(left) === catalogKey(right) : left === right;
}

function sameCatalogIdentity(left, right) {
  return left.id || right.id
    ? left.id === right.id
    : catalogKey(left.name) === catalogKey(right.name);
}

function createCatalogField(
  title,
  labelText,
  input,
  options,
  initialId,
  showAllWhenEmpty,
  example,
  textLimit,
) {
  const field = element('div', 'field catalog-field');
  const label = element('label', 'catalog-label', labelText);
  input.id = 'catalog-' + ++labelNumber;
  input.autocomplete = 'off';
  label.htmlFor = input.id;
  const control = element('div', 'catalog-control');
  const suffix = element('div', 'catalog-suffix');
  const check = element('span', 'catalog-check', '✓');
  check.setAttribute('aria-hidden', 'true');
  const clear = element('button', 'catalog-clear', '×');
  clear.type = 'button';
  clear.tabIndex = -1;
  clear.setAttribute('aria-label', copy.clearField(title));
  suffix.append(check, clear);
  control.append(input, suffix);
  const suggestions = element('ul', 'catalog-suggestions');
  suggestions.hidden = true;
  suggestions.id = input.id + '-suggestions';
  suggestions.setAttribute('aria-label', copy.fieldOptions(title));
  input.setAttribute('aria-controls', suggestions.id);
  const selection = element('p', 'sr-only');
  selection.setAttribute('role', 'status');
  const guidance = element('p', 'hint catalog-guidance');
  guidance.hidden = true;
  guidance.id = input.id + '-guidance';
  input.setAttribute('aria-describedby', guidance.id);
  const results = element('p', 'sr-only');
  results.setAttribute('role', 'status');
  field.append(label, control, selection, guidance, suggestions, results);

  let selected;
  const initialText = catalogKey(input.value);
  const storedChoice = initialId ? { id: initialId, name: input.value } : undefined;

  function updateSelection(option) {
    selected = option;
    const announcement = selected ? copy.selectedOption(selected.name) : '';
    if (selection.textContent !== announcement) selection.textContent = announcement;
    check.hidden = !selected;
    clear.hidden = !input.value;
    input.classList.toggle('catalog-input--selected', Boolean(selected));
    input.placeholder = example && !input.value && document.activeElement === input ? example : '';
  }

  function restoreChoice(value, id) {
    input.value = value;
    updateSelection(id ? { id, name: value } : undefined);
  }
  restoreChoice(input.value, initialId);

  function matchingOptions(showAll = false) {
    const query = catalogKey(input.value);
    if (selected || (!query && !showAll)) return [];
    return options().filter(({ name }) => catalogKey(name).includes(query));
  }

  function renderSuggestions(showAll = false) {
    const matches = matchingOptions(showAll);
    suggestions.replaceChildren();
    for (const match of matches) {
      const item = element('li');
      const choose = element('button', 'secondary', match.name);
      choose.type = 'button';
      choose.addEventListener('click', () => {
        input.value = match.name;
        updateSelection(match);
        if (errorInput === input) showError('');
        input.focus();
        renderSuggestions();
        input.dispatchEvent(new Event('change', { bubbles: true }));
      });
      item.append(choose);
      suggestions.append(item);
    }
    suggestions.hidden = matches.length === 0;
    const enteredText = catalogKey(input.value);
    const isNewText = !selected && enteredText && enteredText !== initialText;
    guidance.textContent = matches.length ? copy.chooseSuggestion : copy.newCatalogText;
    guidance.hidden = !matches.length && !isNewText;
    results.textContent = matches.length
      ? copy.optionCount(matches.length)
      : guidance.hidden
        ? ''
        : copy.newCatalogText;
  }

  input.addEventListener('input', () => {
    updateSelection(undefined);
    if (errorInput === input) showError('');
    renderSuggestions(showAllWhenEmpty);
  });
  input.addEventListener('focus', () => {
    if (example && !input.value) input.placeholder = example;
    if (suggestions.hidden) renderSuggestions(showAllWhenEmpty);
  });
  input.addEventListener('blur', () => {
    input.placeholder = '';
  });
  clear.addEventListener('click', () => {
    input.value = '';
    input.focus();
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  field.addEventListener('keydown', (event) => {
    if (suggestions.hidden) return;
    if (event.key === 'Escape' && suggestions.contains(event.target)) {
      event.preventDefault();
      input.focus();
    } else if (event.key === 'ArrowDown' && event.target === input) {
      event.preventDefault();
      suggestions.querySelector('button').focus();
    }
  });
  return {
    control: field,
    input,
    clearButton: clear,
    textLimit,
    read: () => input.value,
    get option() {
      return selected;
    },
    requiresChoice: () => matchingOptions().length > 0,
    restore(value, id) {
      restoreChoice(value, id);
      if (errorInput === input) showError('');
      renderSuggestions();
    },
    refreshOptions(fallback) {
      const previousId = selected?.id;
      const available =
        selected &&
        options().find(
          ({ id, name }) => id === selected.id && catalogKey(name) === catalogKey(selected.name),
        );
      const retained =
        storedChoice &&
        selected?.id === storedChoice.id &&
        catalogKey(input.value) === catalogKey(storedChoice.name);
      if (fallback && previousId && !retained && !available) {
        restoreChoice(fallback.value, fallback.id);
      } else {
        updateSelection(retained ? storedChoice : available);
      }
      renderSuggestions();
      if (previousId !== selected?.id) input.dispatchEvent(new Event('change', { bubbles: true }));
    },
  };
}

function dateLimits(input) {
  if (VACCINES.includes(input.name)) {
    input.min = vaccineDateRange?.min ?? '';
    input.max = vaccineDateRange?.max ?? '';
    return;
  }
  input.min = `${MIN_BIRTH_YEAR}-01-01`;
  input.max = vaccineDateRange?.max ?? '';
}

function dateFieldLabel(title, input, required) {
  const field = element('div', 'field');
  const label = element('label', '', copy.fieldLabel(title, required));
  input.id = label.htmlFor = 'date-' + ++labelNumber;

  const control = element('div', 'date-control');
  field.append(label, control);
  control.append(input);
  // Keep the native trigger when the browser doesn't let us replace its icon.
  if (!globalThis.CSS?.supports?.('selector(::-webkit-calendar-picker-indicator)')) return field;

  const icon = element('span', 'date-picker-icon');
  icon.setAttribute('aria-hidden', 'true');

  if (typeof input.showPicker === 'function') {
    const picker = element('button', 'date-picker');
    picker.type = 'button';
    picker.setAttribute('aria-label', copy.openDatePicker(title));
    picker.append(icon);
    picker.addEventListener('click', () => {
      try {
        input.showPicker();
      } catch {
        // A browser can expose showPicker without allowing it in this context.
        picker.replaceWith(icon);
        input.focus();
      }
    });
    control.append(picker);
  } else {
    control.append(icon);
  }
  return field;
}

function createBirthField(title, initial, required) {
  const field = element('div', 'birth-field');
  const date = element('input');
  date.type = 'date';
  date.name = 'birthDate';
  dateLimits(date);
  date.value = initial.birthDate ?? '';
  const dateLabel = dateFieldLabel(title, date, required);

  const year = element('input');
  year.name = 'birthYear';
  year.inputMode = 'numeric';
  year.pattern = '[0-9]{4}';
  year.value = initial.birthYear ?? '';
  const yearLabel = fieldLabel(copy.fieldLabel(copy.birthYear, required), year);

  const onlyYear = element('input');
  onlyYear.type = 'checkbox';
  onlyYear.checked = Boolean(initial.birthYear);
  const toggle = element('label', 'birth-toggle');
  toggle.append(onlyYear, element('span', '', copy.onlyYear));
  function updatePrecision() {
    dateLabel.hidden = date.disabled = onlyYear.checked;
    yearLabel.hidden = year.disabled = !onlyYear.checked;
    date.required = required && !onlyYear.checked;
    year.required = required && onlyYear.checked;
  }
  updatePrecision();
  onlyYear.addEventListener('change', () => {
    year.value = onlyYear.checked && date.validity.valid ? date.value.split('-', 1)[0] : '';
    updatePrecision();
  });

  field.append(dateLabel, yearLabel, toggle);
  return {
    control: field,
    get input() {
      return onlyYear.checked ? year : date;
    },
    hasEnteredValue: () => Boolean(date.value || date.validity.badInput || year.value.trim()),
    read() {
      return this.input.value;
    },
  };
}

function createField([key, title, type, requiredForNew, textLimit, hint], initial, isNew, catalog) {
  const required = Boolean(isNew && requiredForNew);
  const labelText = copy.fieldLabel(title, required);
  const initialValue = initial[key] ?? '';
  if (type === 'birth') return createBirthField(title, initial, required);
  const input = element(
    type === 'coat' ? 'select' : ['select', 'textarea'].includes(type) ? type : 'input',
  );
  if (type === 'coat') {
    input.add(new Option(copy.chooseOption, ''));
    for (const [value, label] of COAT_OPTIONS) input.add(new Option(label, value));
    if (initialValue && !Object.hasOwn(copy.coats, initialValue)) {
      input.add(new Option(initialValue, initialValue));
    }
  } else if (type === 'select') {
    input.add(new Option(copy.chooseOption, ''));
    input.add(new Option(copy.female, 'FEMALE'));
    input.add(new Option(copy.male, 'MALE'));
  } else if (type !== 'textarea') {
    input.type = type;
  }
  input.name = key;
  if (type === 'date') dateLimits(input);
  input.required = required;
  input.value = initialValue;
  if (catalog) {
    return createCatalogField(
      title,
      labelText,
      input,
      catalog.options,
      catalog.id,
      key === 'foodDetail',
      hint,
      textLimit,
    );
  }
  const control =
    type === 'date' ? dateFieldLabel(title, input, required) : fieldLabel(labelText, input);
  return {
    control,
    input,
    textLimit,
    read: () => input.value,
  };
}

function refreshActions() {
  addCat.hidden = !allowNewCats;
  addCat.textContent = cards.length ? copy.addAnotherCat : copy.addCat;
  addCat.disabled = cards.length >= MAX_CATS || stale || Boolean(unconfirmedSubmission);
  send.hidden = cards.length === 0;
  send.disabled = stale || Boolean(unconfirmedSubmission);
  draftNote.hidden = !cards.some(({ dirty }) => dirty);
}

function closePhotoViewer(restoreFocus = false) {
  if (!photoViewer.open) return;
  clearTimeout(dialogExpiryTimer);
  photoViewer.close();
  photoViewerImage.removeAttribute('src');
  photoViewerImage.alt = '';
  if (restoreFocus && photoTrigger?.isConnected) photoTrigger.focus({ preventScroll: true });
  photoTrigger = undefined;
}

function watchDialogExpiry() {
  const remaining = expiresAt - Date.now();
  if (remaining <= 0) {
    endAccess();
    return false;
  }
  if (Number.isFinite(remaining)) dialogExpiryTimer = setTimeout(endAccess, remaining);
  return true;
}

photoViewerClose.addEventListener('click', () => closePhotoViewer(true));
function onPhotoBackdrop(event) {
  if (event.target !== photoViewer) return false;
  const { left, right, top, bottom } = photoViewer.getBoundingClientRect();
  return (
    event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom
  );
}
let backdropPressed = false;
photoViewer.addEventListener('pointerdown', (event) => {
  backdropPressed = onPhotoBackdrop(event);
});
photoViewer.addEventListener('click', (event) => {
  if (backdropPressed && onPhotoBackdrop(event)) closePhotoViewer(true);
  backdropPressed = false;
});
photoViewer.addEventListener('cancel', (event) => {
  event.preventDefault();
  closePhotoViewer(true);
});
window.addEventListener('pagehide', (event) => {
  closePhotoViewer();
  closePartialSubmission();
  if (!event.persisted) clearCards();
});

function photoThumbnail(image, title) {
  const button = element('button', 'photo-enlarge');
  button.type = 'button';
  button.setAttribute('aria-label', copy.enlargePhoto(title));
  button.setAttribute('aria-haspopup', 'dialog');
  button.append(image);
  button.addEventListener('click', () => {
    if (partialDialog.open || photoViewer.open || !watchDialogExpiry()) return;
    photoTrigger = button;
    photoViewerTitle.textContent = title;
    photoViewerImage.src = image.src;
    photoViewerImage.alt = image.alt;
    photoViewer.showModal();
    photoViewerClose.focus({ preventScroll: true });
  });
  return button;
}

async function showRetainedPhoto(photo, preview, title, signal) {
  try {
    const response = await request('/api/intake/photos/' + encodeURIComponent(photo.id), {
      signal,
    });
    if (!response.ok) throw new Error('Photo unavailable');
    const blob = await response.blob();
    if (signal.aborted) return;
    const url = URL.createObjectURL(blob);
    const image = element('img');
    image.src = url;
    image.alt = title;
    const thumbnail = photoThumbnail(image, title);
    signal.addEventListener(
      'abort',
      () => {
        if (photoTrigger === thumbnail) closePhotoViewer();
        URL.revokeObjectURL(url);
      },
      { once: true },
    );
    preview.replaceChildren(thumbnail);
  } catch {
    if (!signal.aborted) preview.textContent = copy.evidencePreviewUnavailable;
  }
}

function photoRejection(code) {
  switch (code) {
    case 'CAT_PHOTO_FILE_TOO_LARGE':
      return copy.photoSizeLimit;
    case 'CAT_PHOTO_UNSUPPORTED_FORMAT':
      return copy.unsupportedPhoto;
    case 'CAT_PHOTO_DIMENSIONS_TOO_LARGE':
      return copy.photoDimensionsTooLarge;
    case 'CAT_PHOTO_UNDECODABLE':
      return copy.unreadablePhoto;
  }
}

async function requestPhotoPreview(file, signal) {
  try {
    const body = new FormData();
    body.append('photo', file);
    const response = await request('/api/intake/photo-preview', {
      method: 'POST',
      body,
      signal,
    });
    if (response.ok) return { blob: await response.blob() };
    if (response.status === 400) {
      const problem = await response.json();
      const reason = photoRejection(problem?.code);
      if (reason) return { error: copy.rejectedPhoto(file.name, reason) };
    }
  } catch {
    // A failed preview request does not establish that the submitted photo is invalid.
  }
  return {};
}

function selectedPhotoPreview(photo) {
  const {
    file,
    request: { signal },
  } = photo;
  const item = element('li', 'photo-preview');
  const caption = element('p', 'hint', file.name);
  item.append(caption);

  const image = element('img');
  image.alt = copy.photoPreview(file.name);
  const thumbnail = photoThumbnail(image, file.name);
  let url;
  function releaseUrl() {
    if (photoTrigger === thumbnail) closePhotoViewer();
    if (url) URL.revokeObjectURL(url);
    url = undefined;
  }
  function setSource(blob) {
    url = URL.createObjectURL(blob);
    image.src = url;
  }
  function reject(error) {
    photo.error = error;
    caption.textContent = error;
  }
  function unavailablePreview() {
    releaseUrl();
    thumbnail.remove();
    caption.textContent = photo.error || copy.unavailablePhotoPreview(file.name);
  }
  signal.addEventListener('abort', releaseUrl, { once: true });
  image.addEventListener(
    'error',
    async () => {
      releaseUrl();
      if (signal.aborted) return;
      const name = file.name.toLowerCase();
      const supported =
        PHOTO_TYPES.includes(file.type.toLowerCase()) ||
        PHOTO_EXTENSIONS.some((extension) => name.endsWith(extension));
      if (!supported) {
        unavailablePreview();
        return;
      }
      thumbnail.hidden = true;
      const { blob, error } = await requestPhotoPreview(file, signal);
      if (signal.aborted) return;
      if (blob) {
        image.addEventListener('error', unavailablePreview, { once: true });
        thumbnail.hidden = false;
        setSource(blob);
      } else {
        if (error && !photo.error) reject(error);
        unavailablePreview();
      }
    },
    { once: true },
  );
  setSource(file);
  item.prepend(thumbnail);
  return { item, reject };
}

function photoLimitError(files, retainedCount) {
  if (files.length + retainedCount > MAX_PHOTOS_PER_CAT) {
    return copy.evidenceLimit;
  }
  if (files.some((file) => file.size > MAX_PHOTO_BYTES)) {
    return copy.photoSizeLimit;
  }
  const empty = files.find((file) => file.size === 0);
  return empty ? copy.rejectedPhoto(empty.name, copy.emptyPhoto) : '';
}

function photoRemovalButton(label) {
  const remove = element('button', 'photo-remove', '×');
  remove.type = 'button';
  remove.setAttribute('aria-label', label);
  return remove;
}

function attachFilePicker(input, buttonText) {
  const labelId = input.getAttribute('aria-labelledby');
  const picker = element('span', 'file-picker-row');
  const button = element('span', 'file-picker-button', buttonText);
  const status = element('span', 'file-picker-status');
  button.id = labelId + '-picker';
  status.id = labelId + '-attachments';
  status.setAttribute('role', 'status');
  input.classList.add('file-picker-input');
  input.setAttribute('aria-labelledby', labelId + ' ' + button.id);
  const hint = input.getAttribute('aria-describedby');
  input.setAttribute('aria-describedby', hint ? hint + ' ' + status.id : status.id);
  picker.append(button, status);
  input.after(picker);
  return status;
}

function newUploadBytes() {
  return cards.reduce((total, card) => {
    const proofBytes = card.newFiles().reduce((bytes, file) => bytes + file.size, 0);
    return total + proofBytes + (card.portrait?.file()?.size ?? 0);
  }, 0);
}

function createAttachments(photos, required, canUpload, proofRequested) {
  const attachments = element('div', 'attachments');
  if (!canUpload) attachments.append(element('p', 'hint', copy.evidenceLabel));
  const selected = element('ul', 'selected-photos');
  const newPhotos = [];
  const fileInput = element('input');
  fileInput.type = 'file';
  fileInput.accept = [...PHOTO_TYPES, ...PHOTO_EXTENSIONS].join(',');
  fileInput.multiple = true;
  const fileLabel = fieldLabel(
    copy.fieldLabel(copy.evidenceLabel, required),
    fileInput,
    required || proofRequested ? copy.evidenceHint : copy.evidenceConditionalHint,
  );
  const hint = fileLabel.querySelector('.hint');
  fileInput.before(hint);
  const fileStatus = attachFilePicker(fileInput, copy.chooseFiles);
  const capacity = element(
    'small',
    'hint photo-capacity',
    copy.evidenceCapacity + ' ' + copy.photoCapacity(MAX_TOTAL_MIB),
  );
  capacity.id = hint.id + '-capacity';
  fileInput.setAttribute(
    'aria-describedby',
    fileInput.getAttribute('aria-describedby') + ' ' + capacity.id,
  );
  fileLabel.append(capacity);
  const retainedCount = () => photos.filter((photo) => photo.keep).length;

  function updateFileStatus() {
    fileStatus.textContent = copy.attachmentCount(retainedCount() + newPhotos.length);
  }

  function notifyChange() {
    updateFileStatus();
    if (errorInput === fileInput) showError('');
    attachments.dispatchEvent(new Event('change', { bubbles: true }));
  }

  if (photos.length) {
    const saved = element('ul', 'retained-photos');
    for (const photo of photos) {
      const title = copy.evidenceNumber(photo.number);
      const item = element('li', 'photo-preview');
      const remove = photoRemovalButton(copy.removeEvidence(title));
      const restore = element('button', 'secondary', copy.restoreEvidence(title));
      restore.type = 'button';

      function renderRetained() {
        const preview = element('div', '', copy.loadingEvidence(title));
        item.replaceChildren(preview, remove);
        photo.request = new AbortController();
        void showRetainedPhoto(photo, preview, title, photo.request.signal);
      }

      remove.addEventListener('click', () => {
        photo.keep = false;
        photo.request.abort();
        item.replaceChildren(restore);
        notifyChange();
        restore.focus();
      });
      restore.addEventListener('click', () => {
        const message = photoLimitError(
          newPhotos.map(({ file }) => file),
          retainedCount() + 1,
        );
        if (message) {
          showError(message, fileInput);
          return;
        }
        photo.keep = true;
        renderRetained();
        notifyChange();
        remove.focus();
      });

      renderRetained();
      saved.append(item);
    }
    attachments.append(saved);
  }
  updateFileStatus();
  if (canUpload) {
    attachments.append(
      fileLabel,
      selected,
      educationalHelp('vaccines', copy.vaccineHelpTitle, copy.vaccineHelpBody),
    );
  }
  fileInput.addEventListener('change', () => {
    const files = Array.from(fileInput.files);
    fileInput.value = '';
    if (!files.length) return;
    const message = photoLimitError(
      [...newPhotos.map(({ file }) => file), ...files],
      retainedCount(),
    );
    const totalBytes = newUploadBytes() + files.reduce((bytes, file) => bytes + file.size, 0);
    if (message || totalBytes > MAX_TOTAL_BYTES) {
      showError(message || TOTAL_PHOTO_ERROR, fileInput);
      return;
    }

    for (const file of files) {
      const photo = { file, request: new AbortController() };
      const { item, reject } = selectedPhotoPreview(photo);
      photo.reject = reject;
      const remove = photoRemovalButton(copy.removePhoto(file.name));
      remove.addEventListener('click', () => {
        photo.request.abort();
        newPhotos.splice(newPhotos.indexOf(photo), 1);
        item.remove();
        notifyChange();
        fileInput.focus();
      });
      item.append(remove);
      selected.append(item);
      newPhotos.push(photo);
    }
    updateFileStatus();
    if (errorInput === fileInput) showError('');
  });

  return {
    attachments,
    fileInput: canUpload ? fileInput : undefined,
    newFiles: () => newPhotos.map(({ file }) => file),
    rejectedFiles: () => newPhotos.flatMap(({ error }) => (error ? [error] : [])),
    rejectFile(file, error) {
      const photo = newPhotos.find((photo) => photo.file === file);
      if (!photo) return false;
      photo.reject(error);
      return true;
    },
    releasePhotos() {
      for (const photo of [...photos, ...newPhotos]) photo.request.abort();
    },
  };
}

const OPTIONAL_FIELDS = new Set([
  'careInstructions',
  'lastInternalDewormerName',
  'lastInternalDewormingDate',
  'lastExternalDewormerName',
  'lastExternalDewormingDate',
]);

function createPortrait(saved, required, canUpload, showCapacity) {
  const control = element('section', 'profile-photo');
  const input = element('input');
  input.type = 'file';
  input.name = 'profilePhoto';
  input.accept = [...PHOTO_TYPES, ...PHOTO_EXTENSIONS].join(',');
  const label = fieldLabel(
    copy.fieldLabel(copy.portraitLabel, required),
    input,
    showCapacity ? copy.photoCapacity(MAX_TOTAL_MIB) : undefined,
  );
  const fileStatus = attachFilePicker(input, copy.choosePortrait);
  const preview = element('div', 'profile-photo-preview');
  const image = element('img');
  image.alt = copy.portraitLabel;
  const thumbnail = photoThumbnail(image, copy.portraitThumbnail);
  preview.append(thumbnail);
  const framing = element('div', 'profile-photo-controls');
  const ranges = [
    ['frameX', copy.frameX, 0, 100, 50],
    ['frameY', copy.frameY, 0, 100, 50],
    ['frameZoom', copy.frameZoom, 100, 300, 100],
  ].map(([key, text, min, max, fallback]) => {
    const field = element('label', '', text);
    const slider = element('input');
    slider.type = 'range';
    slider.min = min;
    slider.max = max;
    slider.value = saved?.frame[key] ?? fallback;
    field.append(slider);
    framing.append(field);
    return { key, slider, fallback };
  });
  const frame = () =>
    Object.fromEntries(ranges.map(({ key, slider }) => [key, Number(slider.value)]));
  function paint() {
    const { frameX, frameY, frameZoom } = frame();
    const position = frameX + '% ' + frameY + '%';
    image.style.objectPosition = position;
    image.style.transformOrigin = position;
    image.style.transform = 'scale(' + frameZoom / 100 + ')';
  }
  const remove = photoRemovalButton(copy.removeNewPortrait);
  const photo = element('div', 'profile-photo-image');
  photo.append(preview, remove);
  const feedback = element('p', 'hint');
  const restore = element('button', 'secondary portrait-restore', copy.restorePortrait);
  restore.type = 'button';
  let keepSaved = Boolean(saved);
  let file;
  let fileError;
  let url;
  let pending;
  function release() {
    pending?.abort();
    if (photoTrigger === thumbnail) closePhotoViewer();
    if (url) URL.revokeObjectURL(url);
    url = undefined;
  }
  async function show() {
    release();
    preview.hidden = true;
    framing.hidden = !file;
    remove.hidden = !file && !keepSaved;
    remove.setAttribute('aria-label', file ? copy.removeNewPortrait : copy.removeSavedPortrait);
    restore.hidden = !saved || keepSaved || Boolean(file);
    fileStatus.textContent = file?.name ?? (keepSaved ? copy.portraitAttached : copy.noPortrait);
    feedback.textContent = '';
    fileError = undefined;
    if (!file && !keepSaved) return;
    const controller = new AbortController();
    pending = controller;
    const { signal } = controller;
    const onImageError = { once: true, signal };
    function showImage(blob) {
      if (url) URL.revokeObjectURL(url);
      url = URL.createObjectURL(blob);
      image.src = url;
      paint();
      preview.hidden = false;
    }
    function hidePreview() {
      if (photoTrigger === thumbnail) closePhotoViewer();
      preview.hidden = true;
    }
    function unavailablePreview() {
      hidePreview();
      feedback.textContent = fileError || copy.previewUnavailable;
    }
    async function showNormalizedPreview(selected) {
      hidePreview();
      const { blob, error } = await requestPhotoPreview(selected, signal);
      if (signal.aborted) return;
      if (blob) {
        image.addEventListener('error', unavailablePreview, onImageError);
        showImage(blob);
      } else {
        fileError ??= error;
        unavailablePreview();
      }
    }
    if (file) {
      const selected = file;
      if (['image/jpeg', 'image/png', 'image/webp'].includes(selected.type)) {
        image.addEventListener('error', () => void showNormalizedPreview(selected), onImageError);
        showImage(selected);
      } else {
        await showNormalizedPreview(selected);
      }
      return;
    }
    try {
      const response = await request('/api/intake/photos/' + encodeURIComponent(saved.id), {
        signal,
      });
      if (!response.ok) throw new Error('Preview unavailable');
      const blob = await response.blob();
      if (signal.aborted) return;
      image.addEventListener('error', unavailablePreview, onImageError);
      showImage(blob);
    } catch {
      if (!signal.aborted) unavailablePreview();
    }
  }
  input.addEventListener('change', () => {
    const next = input.files?.[0];
    input.value = '';
    if (!next) return;
    const problem =
      photoLimitError([next], 0) ||
      (newUploadBytes() - (file?.size ?? 0) + next.size > MAX_TOTAL_BYTES ? TOTAL_PHOTO_ERROR : '');
    if (problem) {
      showError(problem, input);
      return;
    }
    showError('');
    file = next;
    for (const { slider, fallback } of ranges) slider.value = fallback;
    void show();
  });
  remove.addEventListener('click', () => {
    if (!file) keepSaved = false;
    file = undefined;
    for (const { key, slider, fallback } of ranges) slider.value = saved?.frame[key] ?? fallback;
    void show();
    input.dispatchEvent(new Event('change', { bubbles: true }));
    (canUpload ? input : restore).focus({ preventScroll: true });
  });
  restore.addEventListener('click', () => {
    keepSaved = true;
    void show();
    input.dispatchEvent(new Event('change', { bubbles: true }));
    remove.focus({ preventScroll: true });
  });
  for (const { slider } of ranges) slider.addEventListener('input', paint);
  control.append(
    canUpload ? label : element('p', 'hint', copy.portraitLabel),
    photo,
    framing,
    restore,
    feedback,
  );
  void show();
  return {
    control,
    input: canUpload ? input : undefined,
    file: () => file,
    error: () => fileError,
    rejectFile(submitted, error) {
      if (file !== submitted) return false;
      fileError = error;
      feedback.textContent = error;
      return true;
    },
    frame,
    release,
    get saved() {
      return keepSaved ? saved : undefined;
    },
    removed: () => Boolean(saved && !keepSaved && !file),
  };
}

function addCard(
  {
    catId,
    fields = {},
    requestedFields = [],
    optionalFields = [],
    outstandingFields,
    status: catStatus,
    draftId,
    revision = 0,
    proposedFields = {},
    optionIds = {},
    photos: savedPhotos = [],
  } = { catId: null },
) {
  const isNew = catId === null;
  const initial = { ...fields, ...proposedFields };
  if (proposedFields.birthDate) delete initial.birthYear;
  if (proposedFields.birthYear) delete initial.birthDate;
  // An unanswered variety belongs to the stored diet, not the proposed brand.
  if (proposedFields.foodBrand && !proposedFields.foodDetail) delete initial.foodDetail;
  const card = element('div', 'cat-card');
  const requested = new Set(
    requestedFields.map((key) => (key === 'birthYear' ? 'birthDate' : key)),
  );
  const optional = new Set(
    optionalFields
      .map((key) => (key === 'birthYear' ? 'birthDate' : key))
      .filter((key) => !isNew && !requested.has(key)),
  );
  const canEdit = (key) => isNew || requested.has(key) || optional.has(key);
  const proofRequested =
    requested.has('vaccineEvidence') || VACCINES.some((key) => requested.has(key));
  const hasOptionalFields =
    FIELDS.some(([key]) => optional.has(key)) ||
    optional.has('profilePhoto') ||
    (!proofRequested && optional.has('vaccineEvidence'));
  const hasPublicFields =
    FIELDS.some(([key]) => canEdit(key)) ||
    canEdit('profilePhoto') ||
    canEdit('vaccineEvidence') ||
    savedPhotos.length;
  if (catStatus === 'CLOSED' || (!isNew && !hasPublicFields)) {
    const header = element('h2', 'closed-card');
    header.append(
      element('span', '', fields.name || copy.catDetails),
      ' ',
      element(
        'span',
        'cat-state cat-state--complete',
        catStatus === 'CLOSED' ? copy.closed : copy.noOutstanding,
      ),
    );
    card.append(header);
    cats.append(card);
    return;
  }
  const disclosure = element('details');
  const fallbackTitle = isNew ? copy.newCatTitle(++newCatNumber) : copy.catDetails;
  const summary = element('summary');
  const title = element('span', '', initial.name || fallbackTitle);
  summary.append(title);
  const draftState = element('span');
  draftState.setAttribute('aria-live', 'polite');
  const content = element('div', 'cat-content');
  const primaryFields = element('div', isNew ? 'cat-sections' : 'fields');
  const other = hasOptionalFields ? element('details', 'optional-fields') : undefined;
  const otherFields = other && element('div', 'fields');
  const sections = new Map();
  if (isNew) {
    content.append(element('p', 'cat-request', copy.newCatIntro));
    for (const [group, heading] of Object.entries(copy.sections)) {
      const section = element('section', 'cat-section');
      const fields = element('div', 'fields');
      section.append(element('h2', '', heading), fields);
      primaryFields.append(section);
      sections.set(group, fields);
    }
  }
  const sectionFor = (key) => {
    if (isNew) return sections.get(SECTION_BY_FIELD.get(key));
    return optional.has(key) ? otherFields : primaryFields;
  };
  const inputs = new Map();
  const foodGroups = new Map();
  let foodBrandContext;

  for (const field of FIELDS) {
    const key = field[0];
    if (!canEdit(key)) continue;
    const options = () => {
      if (key !== 'foodDetail') return catalogOptions[key] ?? [];
      const brand = inputs.get('foodBrand');
      const brandId = brand ? brand.option?.id : optionIds.foodBrand;
      return foodVarieties.filter((variety) => variety.brandId === brandId);
    };
    const catalog = CATALOG_FIELDS.has(key) ? { options, id: optionIds[key] } : undefined;
    const ui = createField(field, initial, isNew, catalog);
    const section = sectionFor(key);
    if (key === 'foodBrand' || key === 'foodDetail') {
      let foodFields = foodGroups.get(section);
      if (!foodFields) {
        foodFields = element('div', 'fields food-fields');
        foodGroups.set(section, foodFields);
        section.append(foodFields);
      }
      const brandInput = inputs.get('foodBrand');
      if (
        key === 'foodDetail' &&
        brandInput?.control.parentElement !== foodFields &&
        (initial.foodBrand || brandInput)
      ) {
        const brandLabel = element('p', 'hint food-context', copy.currentFoodBrand);
        foodBrandContext = element('strong', '', initial.foodBrand);
        brandLabel.hidden = !initial.foodBrand;
        brandLabel.append(foodBrandContext);
        foodFields.append(brandLabel);
      }
      foodFields.append(ui.control);
    } else {
      section.append(ui.control);
      if (isNew && key === 'breed') {
        section.append(educationalHelp('identity', copy.identityHelpTitle, copy.identityHelpBody));
      }
    }
    inputs.set(key, ui);
  }
  const brand = inputs.get('foodBrand');
  const variety = inputs.get('foodDetail');
  const initialBrand = { name: initial.foodBrand ?? '', id: optionIds.foodBrand };
  const readBrand = () => (brand ? { name: brand.read(), id: brand.option?.id } : initialBrand);
  const initialVariety = { value: initial.foodDetail ?? '', id: optionIds.foodDetail };
  let brandWasCleared = false;
  const varietyFallback = () =>
    !brandWasCleared && sameCatalogIdentity(readBrand(), initialBrand)
      ? initialVariety
      : { value: '' };
  if (brand && variety) {
    let lastBrand = initialBrand;
    brand.clearButton.addEventListener('click', () => {
      brandWasCleared = true;
    });
    function updateVariety() {
      if (foodBrandContext) {
        const name = brand.read().trim() || fields.foodBrand || '';
        foodBrandContext.textContent = name;
        foodBrandContext.parentElement.hidden = !name;
      }
      const nextBrand = readBrand();
      if (sameCatalogIdentity(lastBrand, nextBrand)) {
        variety.refreshOptions(varietyFallback());
        return;
      }
      lastBrand = nextBrand;
      const { value, id } = varietyFallback();
      variety.restore(value, id);
    }
    brand.input.addEventListener('input', updateVariety);
    brand.input.addEventListener('change', updateVariety);
  }
  inputs.get('name')?.input.addEventListener('input', ({ target }) => {
    title.textContent = target.value.trim() || fields.name || fallbackTitle;
    const pendingContext = content.querySelector('.pending-cat-context');
    if (pendingContext) pendingContext.textContent = copy.pendingCatContext(title.textContent);
  });

  const savedPortrait = savedPhotos.find(({ frame }) => frame);
  const photos = savedPhotos
    .filter(({ frame }) => !frame)
    .map(({ id }, index) => ({ id, number: index + 1, keep: true }));
  const canUploadProof = proofRequested || canEdit('vaccineEvidence');
  const evidence =
    canUploadProof || photos.length
      ? createAttachments(photos, isNew, canUploadProof, proofRequested)
      : undefined;
  const portrait =
    canEdit('profilePhoto') || savedPortrait
      ? createPortrait(savedPortrait, isNew, canEdit('profilePhoto'), !canUploadProof)
      : undefined;
  if (portrait) sectionFor('profilePhoto').append(portrait.control);
  if (evidence) {
    // When a vaccine is requested, keep the evidence beside the requested dates.
    const evidenceSection = proofRequested ? primaryFields : sectionFor('vaccineEvidence');
    evidenceSection.append(evidence.attachments);
  }
  if (
    !isNew &&
    [...requested].some((key) => fields[key] || (key === 'birthDate' && fields.birthYear))
  ) {
    content.append(element('p', 'cat-request hint', copy.blankKeepsValue));
  }
  if (primaryFields.hasChildNodes()) content.append(primaryFields);
  if (other) {
    other.append(element('summary', '', copy.optionalFields));
    if ([...optional].some((key) => fields[key] || (key === 'birthDate' && fields.birthYear))) {
      other.append(element('p', 'cat-request hint', copy.blankKeepsValue));
    }
    other.append(otherFields);
    other.open =
      Object.keys(proposedFields).some((key) =>
        optional.has(key === 'birthYear' ? 'birthDate' : key),
      ) ||
      Boolean(savedPortrait && optional.has('profilePhoto')) ||
      (photos.length > 0 && !proofRequested && optional.has('vaccineEvidence'));
    content.append(other);
  }

  const entry = {
    catId,
    draftId: isNew ? (draftId ?? crypto.randomUUID()) : undefined,
    revision,
    requested,
    proofRequested,
    fields,
    initial,
    proposedFields,
    optionIds,
    title,
    inputs,
    photos,
    fileInput: evidence?.fileInput,
    newFiles: evidence?.newFiles ?? (() => []),
    rejectedFiles: evidence?.rejectedFiles ?? (() => []),
    rejectEvidence: evidence?.rejectFile,
    portrait,
    refreshCatalogOptions() {
      for (const [key, field] of inputs) {
        field.refreshOptions?.(key === 'foodDetail' ? varietyFallback() : undefined);
      }
    },
    releasePhotos: () => {
      evidence?.releasePhotos();
      portrait?.release();
    },
  };
  const pending = outstandingFields ?? missingFor(submissionCard(entry)).fields;
  const hasPending = pending.length > 0;
  if (!isNew && pending.length > 1) {
    content.prepend(element('p', 'cat-request', copy.requestedData(title.textContent)));
  }
  if (hasPending && (!isNew || revision > 0)) {
    summary.append(' ', element('span', 'cat-state cat-state--pending', copy.outstanding));
  }
  summary.append(' ', draftState);
  const savedBadge =
    catStatus === 'SUBMITTED' || revision > 0
      ? element('span', 'cat-state cat-state--submitted', copy.underReview)
      : hasPending
        ? null
        : element('span', 'cat-state cat-state--complete', copy.noOutstanding);
  const unsentBadge = element('span', 'cat-state cat-state--dirty', copy.unsent);
  function refreshDraftState() {
    entry.dirty =
      submissionCard(entry).changed ||
      [...inputs.values()].some(({ input }) => input.validity.badInput);
    const badge = entry.dirty ? unsentBadge : savedBadge;
    if (draftState.firstElementChild !== badge) {
      draftState.replaceChildren(...(badge ? [badge] : []));
      refreshActions();
    }
  }
  refreshDraftState();
  content.addEventListener('input', refreshDraftState);
  content.addEventListener('change', refreshDraftState);
  disclosure.open =
    hasPending ||
    (isNew && revision === 0) ||
    Boolean(other?.open) ||
    (catStatus === 'NO_REQUESTS' && hasOptionalFields);
  disclosure.append(summary, content);
  card.append(disclosure);
  if (isNew && revision === 0) {
    const remove = element('button', 'secondary remove-cat', copy.removeCat);
    remove.type = 'button';
    function refreshRemoval() {
      remove.hidden =
        entry.newFiles().length > 0 ||
        !!portrait.file() ||
        [...inputs.values()].some(
          (field) =>
            field.hasEnteredValue?.() ??
            Boolean(field.read().trim() || field.input.validity.badInput),
        );
    }
    refreshRemoval();
    content.addEventListener('input', refreshRemoval);
    content.addEventListener('change', refreshRemoval);
    remove.addEventListener('click', () => {
      refreshRemoval();
      if (remove.hidden) return;
      if (card.contains(errorInput)) showError('');
      for (const input of validationErrors.keys()) {
        if (card.contains(input)) clearValidationError(input);
      }
      entry.releasePhotos();
      cards.splice(cards.indexOf(entry), 1);
      card.remove();
      refreshActions();
      addCat.focus();
    });
    card.append(remove);
  }
  cards.push(entry);
  cats.append(card);
  refreshActions();
  return entry;
}

function setCatalogOptions(invitation) {
  catalogOptions = {
    foodBrand: invitation.brands ?? invitation.foodBrands ?? [],
    ...invitation.catalogOptions,
  };
  foodVarieties = invitation.foodVarieties ?? [];
}

function setDateLimits(range, refreshAfterMs) {
  const changed = range?.min !== vaccineDateRange?.min || range?.max !== vaccineDateRange?.max;
  vaccineDateRange = range;
  if (changed) {
    for (const input of cats.querySelectorAll('input[type=date]')) dateLimits(input);
    refreshMarkedFields();
  }
  if (Number.isFinite(refreshAfterMs)) {
    clearTimeout(dateLimitsTimer);
    dateLimitsTimer = setTimeout(() => {
      if (!form.hidden && token) void refreshInvitation().catch(() => {});
    }, refreshAfterMs + 1);
  }
}

function displayDate(isoDate) {
  return dateFormat.format(new Date(isoDate + 'T00:00:00Z'));
}

function vaccineDateError() {
  const { min, max } = vaccineDateRange;
  return copy.invalidVaccineDate(displayDate(min), displayDate(max));
}

function changedVaccines({ card, fields }) {
  return VACCINES.filter((key) => fields[key] && fields[key] !== card.initial[key]);
}

function includesDateChange(entries) {
  return entries.some(({ card, fields }) =>
    DATE_FIELDS.some((key) => fields[key] && fields[key] !== card.initial[key]),
  );
}

function refreshInvitation() {
  invitationRequest ??= request('/api/intake/request')
    .then(async (latest) => {
      if (unavailableStatus(latest.status)) {
        endAccess();
        return;
      }
      if (!latest.ok) throw new Error('Request failed');
      const invitation = await latest.json();
      setDateLimits(invitation.vaccineDateRange, invitation.dateLimitsRefreshAfterMs);
      return invitation;
    })
    .finally(() => {
      invitationRequest = undefined;
    });
  return invitationRequest;
}

async function load() {
  if (!token) {
    endAccess();
    return;
  }
  retry.hidden = true;
  showStatus(copy.loading);
  try {
    const response = await request('/api/intake/request');
    if (unavailableStatus(response.status)) {
      endAccess();
      return;
    }
    if (!response.ok) throw new Error('Request failed');
    const invitation = await response.json();
    clearCards();
    expiresAt = Date.parse(invitation.expiresAt);
    showError('');
    stale = false;
    unconfirmedSubmission = undefined;
    editable.disabled = false;
    allowNewCats = invitation.allowNewCats === true;
    setCatalogOptions(invitation);
    setDateLimits(invitation.vaccineDateRange, invitation.dateLimitsRefreshAfterMs);
    for (const cat of invitation.cats) addCard(cat);
    if (cards.length === 0 && allowNewCats) addCard();
    refreshActions();
    showStatus('');
    form.hidden = false;
  } catch {
    showStatus(copy.loadError);
    retry.textContent = copy.retry;
    retry.hidden = false;
  }
}

function submissionCard(card) {
  const fields = {};
  const optionIds = {};
  let changed = false;
  for (const [key, field] of card.inputs) {
    if (key === 'birthDate') {
      const originalKey = card.fields.birthYear ? 'birthYear' : 'birthDate';
      const initialKey = card.initial.birthYear ? 'birthYear' : 'birthDate';
      const entered = field.read().trim();
      const activeKey = entered ? field.input.name : originalKey;
      const value = entered || card.fields[originalKey] || '';
      const initialValue = card.initial[initialKey] ?? '';
      if (value !== initialValue || (value && activeKey !== initialKey)) changed = true;
      if (value && (activeKey !== originalKey || value !== card.fields[originalKey])) {
        fields[activeKey] = value;
      }
      continue;
    }
    const original = card.fields[key]?.trim() ?? '';
    const entered = field.read().trim();
    const newVarietyBrand = key === 'foodDetail' && Boolean(fields.foodBrand);
    const value = entered || (newVarietyBrand ? '' : original);
    const initial = card.initial[key]?.trim() ?? '';
    const unchanged = sameFieldValue(key, value, initial);
    const option = field.option;
    const initialId = card.optionIds[key];
    // The invitation shows the proposed selection in place of the stored one.
    const originalId = Object.hasOwn(card.proposedFields, key) ? undefined : initialId;
    const choiceChanged = option
      ? option.id !== initialId
      : initialId && (entered ? field.requiresChoice?.() : initialId !== originalId);
    if (!unchanged || choiceChanged) changed = true;
    const newSelection = option && option.id !== originalId;
    if (value && (!sameFieldValue(key, value, original) || newSelection || newVarietyBrand)) {
      fields[key] = option?.name ?? (unchanged ? initial : value);
      if (option) optionIds[key] = option.id;
    }
  }
  const files = card.newFiles();
  const portrait = card.portrait?.file();
  const removePortrait = card.portrait?.removed();
  const retainedPhotoIds = card.photos.filter((photo) => photo.keep).map((photo) => photo.id);
  return {
    card,
    fields,
    optionIds,
    files,
    portrait,
    retainedPhotoIds,
    removePortrait,
    changed:
      changed ||
      !!portrait ||
      removePortrait ||
      files.length > 0 ||
      retainedPhotoIds.length !== card.photos.length,
  };
}

function validationIssues(drafts) {
  const issues = new Map();
  let totalBytes = 0;
  for (const draft of drafts) {
    const { card, fields, files, retainedPhotoIds, changed } = draft;
    const required = card.catId === null && (changed || card.revision === 0);
    const vaccines = changedVaccines(draft);
    const foodBrand = card.inputs.get('foodBrand');
    const varietyBrandChanged =
      foodBrand &&
      !sameCatalogIdentity(
        { name: foodBrand.read(), id: foodBrand.option?.id },
        { name: card.initial.foodBrand ?? '', id: card.optionIds.foodBrand },
      );
    for (const [key, field] of card.inputs) {
      const { input } = field;
      const value = field.read().trim();
      const { badInput, rangeUnderflow, rangeOverflow, valid } = input.validity;
      if (badInput) {
        issues.set(input, copy.invalidDate);
        continue;
      }
      if (required && input.required && !value) {
        issues.set(input, copy.required);
        continue;
      }
      if (!changed && !required) continue;
      // A date already recorded under the previous clock is not a new answer.
      if (PROFILE_DATE_FIELDS.includes(input.name) && value === card.fields[input.name]) continue;
      if (field.textLimit && fields[key]?.length > field.textLimit) {
        issues.set(input, copy.textTooLong(field.textLimit));
        continue;
      }
      if (
        input.name === 'birthYear' &&
        value &&
        (!valid ||
          Number(value) < MIN_BIRTH_YEAR ||
          Number(value) > Number(vaccineDateRange?.max.slice(0, 4)))
      ) {
        issues.set(input, copy.invalidBirthYear);
        continue;
      }
      if (vaccineDateRange && vaccines.includes(key) && (rangeUnderflow || rangeOverflow)) {
        issues.set(input, vaccineDateError());
        continue;
      }
      if (value && !VACCINES.includes(key) && !valid) {
        const message =
          rangeUnderflow || rangeOverflow
            ? copy.invalidDateRange(displayDate(input.min), displayDate(input.max))
            : copy.invalidField;
        issues.set(input, message);
        continue;
      }
      if (
        field.requiresChoice?.() &&
        (card.optionIds[key] ||
          (fields[key] &&
            ((key === 'foodDetail' && varietyBrandChanged) ||
              !sameFieldValue(key, value, card.initial[key] ?? ''))))
      ) {
        issues.set(input, copy.selectMatchingOption);
      }
    }
    const brand = foodBrand?.input;
    if (
      brand &&
      (changed || required) &&
      fields.foodDetail &&
      !fields.foodBrand &&
      !card.fields.foodBrand &&
      !issues.has(brand)
    ) {
      issues.set(brand, copy.brandNeeded);
    }
    const portrait = card.portrait?.file();
    if (required && !portrait && !card.portrait?.saved) {
      issues.set(card.portrait.input, copy.portraitNeeded);
    }
    if (!changed && !required) continue;
    if (portrait) {
      totalBytes += portrait.size;
      const error = card.portrait.error();
      if (error) issues.set(card.portrait.input, error);
      else if (totalBytes > MAX_TOTAL_BYTES) issues.set(card.portrait.input, TOTAL_PHOTO_ERROR);
    }
    const count = files.length + retainedPhotoIds.length;
    const photoError =
      photoLimitError(files, retainedPhotoIds.length) || card.rejectedFiles().join(' ');
    totalBytes += files.reduce((bytes, file) => bytes + file.size, 0);
    if (photoError) {
      issues.set(card.fileInput, photoError);
    } else if (card.fileInput && (required || VACCINES.some((key) => fields[key])) && count === 0) {
      issues.set(card.fileInput, copy.evidenceNeeded);
    } else if (files.length && totalBytes > MAX_TOTAL_BYTES) {
      issues.set(card.fileInput, TOTAL_PHOTO_ERROR);
    }
  }
  return issues;
}

function clearValidationError(input) {
  const error = validationErrors.get(input);
  if (!error) return;
  if (error.contains(validationAdvisory)) validationAdvisory.remove();
  removeFieldError(input, error);
  validationErrors.delete(input);
}

function updateValidationErrors(issues, markAll = false) {
  validationAdvisory.remove();
  for (const [input, error] of validationErrors) {
    if (!issues.has(input)) clearValidationError(input);
    else if (error.textContent !== issues.get(input)) error.textContent = issues.get(input);
  }
  if (!markAll || !issues.size) return;
  for (const [input, message] of issues) {
    if (validationErrors.has(input)) continue;
    const error = element('span', 'field-error', message);
    error.id = 'validation-' + ++labelNumber;
    attachFieldError(input, error);
    validationErrors.set(input, error);
  }
  const first = [...form.querySelectorAll('[aria-invalid="true"]')].find((input) =>
    validationErrors.has(input),
  );
  const error = validationErrors.get(first);
  error.prepend(validationAdvisory);
  focusWithMessage(first, error);
}

function refreshMarkedFields() {
  if (validationErrors.size) updateValidationErrors(validationIssues(cards.map(submissionCard)));
}

form.addEventListener('input', refreshMarkedFields);
form.addEventListener('change', refreshMarkedFields);

function hasProposal({ card, fields, files, retainedPhotoIds }) {
  return (
    !!card.portrait?.file() ||
    !!card.portrait?.saved ||
    Object.keys(fields).length > 0 ||
    files.length > 0 ||
    retainedPhotoIds.length > 0
  );
}

function missingFor({ card, fields, files, retainedPhotoIds }) {
  const missing = [];
  const isNew = card.catId === null;
  for (const [key, label] of FIELDS) {
    if (card.requested.has(key) || (isNew && OPTIONAL_FIELDS.has(key))) {
      const answered = fields[key] || (key === 'birthDate' && fields.birthYear);
      if (!answered) missing.push([key, label]);
    }
  }
  if (card.requested.has('profilePhoto') && !card.portrait?.file() && !card.portrait?.saved) {
    missing.push(['profilePhoto', copy.portraitLabel]);
  }
  if (card.proofRequested && files.length + retainedPhotoIds.length === 0) {
    missing.push(['vaccineEvidence', copy.evidenceLabel]);
  }
  return { card, fields: missing };
}

function hasRemoteCard(card) {
  return card.catId !== null || card.revision > 0;
}

function currentCat(invitation, card) {
  return invitation.cats.find((cat) =>
    card.catId === null
      ? cat.catId === null && cat.draftId === card.draftId
      : cat.catId === card.catId,
  );
}

function unansweredFor(missing, invitation) {
  const { card, changed } = missing;
  if (!invitation || changed || !hasRemoteCard(card)) return missing;
  const current = currentCat(invitation, card);
  if (!current || current.status === 'CLOSED') return { ...missing, fields: [] };
  if (!current.outstandingFields) return missing;
  return {
    ...missing,
    fields: missing.fields.filter(([key]) => current.outstandingFields.includes(key)),
  };
}

function hasStaleEdits(invitation, entries) {
  return entries.some(({ card }) => {
    const current = currentCat(invitation, card);
    if (!hasRemoteCard(card) && !current) return !invitation.allowNewCats;
    return !current || current.status === 'CLOSED' || (current.revision ?? 0) !== card.revision;
  });
}

function showStale(message = copy.stale) {
  stale = true;
  showStatus(message);
  retry.textContent = copy.loadLatest;
  retry.hidden = false;
  if (!retry.disabled) focusWithMessage(retry, status);
  refreshActions();
}

function showUnconfirmedSubmission(entries) {
  unconfirmedSubmission = entries;
  showStatus(copy.submissionError);
  retry.textContent = copy.checkSubmission;
  retry.hidden = false;
  focusWithMessage(retry, status);
}

async function checkUnconfirmedSubmission() {
  if (sending || !unconfirmedSubmission) return;
  sending = true;
  retry.disabled = true;
  showStatus(copy.checkingSubmission);
  try {
    const invitation = await refreshInvitation();
    if (!invitation) return;
    if (hasStaleEdits(invitation, unconfirmedSubmission)) {
      showStale(copy.submissionChanged);
      return;
    }
    unconfirmedSubmission = undefined;
    retry.hidden = true;
    showStatus(copy.submissionStillUnconfirmed);
    status.focus();
  } catch {
    showStatus(copy.submissionCheckFailed);
  } finally {
    sending = false;
    retry.disabled = false;
    editable.disabled = Boolean(unconfirmedSubmission);
    refreshActions();
    if (!retry.hidden) focusWithMessage(retry, status);
  }
}

function multipart(entries) {
  const body = new FormData();
  const updates = entries.map(
    ({ card, fields, optionIds, files, portrait, retainedPhotoIds, removePortrait }, index) => {
      const photoKeys = files.map((photo, position) => {
        const key = 'photo-' + index + '-' + position;
        body.append(key, photo);
        return key;
      });
      const portraitKey = portrait && 'portrait-' + index;
      if (portrait) body.append(portraitKey, portrait);
      return {
        catId: card.catId,
        draftId: card.draftId,
        revision: card.revision,
        fields,
        ...(Object.keys(optionIds).length ? { optionIds } : {}),
        retainedPhotoIds,
        photoKeys,
        ...(portrait ? { portraitKey, portraitFrame: card.portrait.frame() } : {}),
        ...(removePortrait ? { removePortrait: true } : {}),
      };
    },
  );
  body.append(
    'submission',
    new Blob([JSON.stringify({ cats: updates })], { type: 'application/json' }),
  );
  return body;
}

function markSubmittedPhoto(entries, photo, reason) {
  const { catIndex, evidenceIndex } = photo;
  if (!Number.isInteger(catIndex) || catIndex < 0) return false;
  const draft = entries[catIndex];
  if (!draft || !cards.includes(draft.card)) return false;
  if (evidenceIndex == null) {
    const { card, portrait } = draft;
    return Boolean(
      portrait && card.portrait.rejectFile(portrait, copy.rejectedPhoto(portrait.name, reason)),
    );
  }
  if (!Number.isInteger(evidenceIndex) || evidenceIndex < 0) return false;
  const file = draft.files[evidenceIndex];
  return Boolean(file && draft.card.rejectEvidence(file, copy.rejectedPhoto(file.name, reason)));
}

async function refreshCatalogConflict(response, entries) {
  const conflict = await response.json().catch(() => null);
  if (conflict?.code !== 'CAT_INTAKE_CATALOG_CHANGED') return false;
  announceSubmissionPhase(copy.checkingSubmission);
  try {
    const latest = await request('/api/intake/request');
    if (unavailableStatus(latest.status)) {
      endAccess();
      return true;
    }
    if (!latest.ok) throw new Error('Request failed');
    setCatalogOptions(await latest.json());
    for (const card of cards) card.refreshCatalogOptions();
    const fieldKey = conflict.field;
    const affected = entries.filter(({ fields }) => Object.hasOwn(fields, fieldKey));
    const entry =
      affected.find(({ card, optionIds }) => {
        const field = card.inputs.get(fieldKey);
        return field?.requiresChoice?.() || (optionIds[conflict.field] && !field?.option);
      }) ?? affected[0];
    editable.disabled = false;
    showError(copy.catalogChanged, entry?.card.inputs.get(fieldKey)?.input);
  } catch {
    showError(copy.catalogRefreshError);
  }
  return true;
}

addCat.addEventListener('click', () => {
  if (allowNewCats && cards.length < MAX_CATS) addCard().inputs.get('name').input.focus();
});

function showPartialSubmission(missing, body, entries, returnFocus) {
  if (!watchDialogExpiry()) return;
  partialCats.replaceChildren();
  for (const { card, fields } of missing) {
    const item = element('li');
    const requested = element('ul');
    for (const [, label] of fields) requested.append(element('li', '', label));
    item.append(element('strong', '', card.title.textContent), requested);
    partialCats.append(item);
  }
  const [{ card, fields }] = missing;
  partialSubmission = {
    body,
    entries,
    returnFocus,
    catTitle: card.title,
    firstPending:
      card.inputs.get(fields[0][0])?.input ??
      (fields[0][0] === 'vaccineEvidence' ? card.fileInput : card.portrait?.input) ??
      send,
  };
  partialDialog.showModal();
}

function closePartialSubmission() {
  if (!partialDialog.open) return;
  clearTimeout(dialogExpiryTimer);
  partialSubmission = undefined;
  partialDialog.close();
}

function revealPendingField(input, catTitle) {
  openContainingDetails(input);
  const labelId = input.getAttribute('aria-labelledby')?.split(' ')[0];
  const label = labelId ? document.getElementById(labelId) : input.labels?.[0];
  cats.querySelector('.pending-cat-context')?.remove();

  if (label) {
    const control = visibleControl(input);
    const viewportTop = window.visualViewport?.offsetTop ?? 0;
    const viewportBottom = viewportTop + (window.visualViewport?.height ?? window.innerHeight);
    const scrollToFit = () =>
      Math.min(
        label.getBoundingClientRect().top - viewportTop,
        Math.max(0, control.getBoundingClientRect().bottom - viewportBottom),
      );
    if (catTitle.getBoundingClientRect().top < viewportTop + scrollToFit()) {
      label.prepend(
        element('span', 'pending-cat-context', copy.pendingCatContext(catTitle.textContent)),
      );
    }

    const offset = scrollToFit();
    if (offset) window.scrollBy({ top: offset, behavior: 'instant' });
  }
  input.focus({ preventScroll: true });
}

document.querySelector('#complete-partial').addEventListener('click', () => {
  if (!partialSubmission) return;
  const { firstPending, catTitle } = partialSubmission;
  closePartialSubmission();
  revealPendingField(firstPending, catTitle);
});
partialDialog.addEventListener('cancel', (event) => {
  event.preventDefault();
  const returnFocus = partialSubmission?.returnFocus;
  closePartialSubmission();
  returnFocus?.focus({ preventScroll: true });
});
document.querySelector('#send-partial').addEventListener('click', () => {
  if (!partialSubmission) return;
  const { body, entries } = partialSubmission;
  closePartialSubmission();
  void submitDraft(body, entries, { hasProposals: true, recheckDateLimits: true }).finally(
    clearSubmissionFeedback,
  );
});

function announceSubmissionPhase(message) {
  clearTimeout(submitFeedbackTimer);
  if (submitStatus.textContent === message) return;
  submitFeedbackTimer = setTimeout(() => {
    sendLabel.textContent = message;
    submitStatus.textContent = message;
    send.dataset.pending = '';
  }, SUBMISSION_FEEDBACK_DELAY_MS);
}

function clearSubmissionFeedback() {
  clearTimeout(submitFeedbackTimer);
  sendLabel.textContent = copy.send;
  submitStatus.textContent = '';
  delete send.dataset.pending;
}

async function checkInvitationBeforeSend(errorMessage) {
  sending = true;
  editable.disabled = true;
  announceSubmissionPhase(copy.checkingSubmission);
  try {
    return await refreshInvitation();
  } catch {
    showError(errorMessage);
  } finally {
    sending = false;
    editable.disabled = false;
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  if (
    sending ||
    stale ||
    unconfirmedSubmission ||
    partialDialog.open ||
    photoViewer.open ||
    cards.length === 0
  )
    return;
  const active = document.activeElement;
  void prepareSubmission(form.contains(active) ? active : send).finally(clearSubmissionFeedback);
});

async function prepareSubmission(returnFocus) {
  showError('');
  showStatus('');
  const drafts = cards.map(submissionCard);
  const entries = drafts.filter(({ changed }) => changed);
  const hasProposals = entries.some(hasProposal);
  let invitation;
  if (includesDateChange(drafts)) {
    invitation = await checkInvitationBeforeSend(copy.dateLimitsRefreshError);
    if (!invitation) return;
  }
  const issues = validationIssues(drafts);
  updateValidationErrors(issues, true);
  if (issues.size) return;
  if (!entries.length) {
    showError(copy.noNewData);
    return;
  }
  const missing = drafts
    .map((draft) => ({ ...missingFor(draft), changed: draft.changed }))
    .filter(({ fields }) => fields.length);
  if (
    !invitation &&
    hasProposals &&
    missing.some(({ card, changed }) => !changed && hasRemoteCard(card))
  ) {
    invitation = await checkInvitationBeforeSend(copy.pendingRefreshError);
    if (!invitation) return;
  }
  if (invitation && hasStaleEdits(invitation, entries)) {
    showStale();
    return;
  }
  const body = multipart(entries);
  const unanswered = missing
    .map((item) => unansweredFor(item, invitation))
    .filter(({ fields }) => fields.length);
  if (hasProposals && unanswered.length) {
    showPartialSubmission(unanswered, body, entries, returnFocus);
    return;
  }
  await submitDraft(body, entries, { hasProposals });
}

async function submitDraft(body, entries, { hasProposals, recheckDateLimits = false }) {
  sending = true;
  editable.disabled = true;
  try {
    if (recheckDateLimits && includesDateChange(entries)) {
      announceSubmissionPhase(copy.checkingSubmission);
      const invitation = await refreshInvitation().catch(() => {
        showError(copy.dateLimitsRefreshError);
      });
      if (!invitation) return;
      if (hasStaleEdits(invitation, entries)) {
        showStale();
        return;
      }
      editable.disabled = false;
      const issues = validationIssues(entries);
      if (issues.size) {
        updateValidationErrors(issues, true);
        return;
      }
      editable.disabled = true;
    }
    announceSubmissionPhase(copy.sending);
    const response = await request('/api/intake/submissions', { method: 'POST', body }).catch(
      () => {
        showUnconfirmedSubmission(entries);
      },
    );
    if (!response) return;
    if (response.ok) {
      closeForm(
        hasProposals
          ? entries.length === 1
            ? copy.catReceipt(entries[0].card.title.textContent)
            : copy.receipt
          : copy.withdrawn,
        copy.backToForm,
      );
      focusWithMessage(retry, status);
    } else if (unavailableStatus(response.status)) {
      endAccess();
    } else if (response.status === 409) {
      if (!(await refreshCatalogConflict(response, entries))) {
        showStale();
      }
    } else if (response.status === 413) {
      showError(copy.payloadTooLarge(MAX_TOTAL_MIB));
    } else if (response.status === 429) {
      const problem = await response.json().catch(() => null);
      showError(
        problem?.code === 'DEMO_PHOTO_UPLOAD_LIMIT_REACHED'
          ? copy.demoPhotoLimit
          : copy.rateLimited,
      );
    } else if (response.status === 400 || response.status === 415 || response.status === 422) {
      const problem = await response.json().catch(() => null);
      const photoProblem = photoRejection(problem?.code);
      if (problem?.code === 'CAT_INTAKE_VACCINE_DATE_OUT_OF_RANGE') {
        setDateLimits(problem.vaccineDateRange);
        editable.disabled = false;
        const issues = validationIssues(entries);
        const rejected = entries[problem.catIndex]?.card.inputs.get(problem.field)?.input;
        if (rejected && !issues.has(rejected)) issues.set(rejected, vaccineDateError());
        if (issues.size) updateValidationErrors(issues, true);
        else showError(vaccineDateError());
      } else if (photoProblem) {
        if (problem.photo == null) {
          showError(
            problem.code === 'CAT_PHOTO_FILE_TOO_LARGE'
              ? copy.payloadTooLarge(MAX_TOTAL_MIB)
              : photoProblem,
          );
        } else if (markSubmittedPhoto(entries, problem.photo, photoProblem)) {
          editable.disabled = false;
          updateValidationErrors(validationIssues(cards.map(submissionCard)), true);
        } else {
          showError(copy.invalidSubmission);
        }
      } else {
        showError(copy.invalidSubmission);
      }
    } else {
      showUnconfirmedSubmission(entries);
    }
  } catch {
    showError(copy.pendingRefreshError);
  } finally {
    sending = false;
    editable.disabled = Boolean(unconfirmedSubmission);
    refreshActions();
  }
}

retry.addEventListener('click', () =>
  unconfirmedSubmission && !stale ? checkUnconfirmedSubmission() : load(),
);
void load();
