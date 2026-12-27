import { setupTheme, showGuide } from '/guide-preview/guide.js';

const themeKey = 'catworld.guide.theme';
let preference;
try {
  const saved = localStorage.getItem(themeKey);
  if (saved === 'light' || saved === 'dark') preference = saved;
} catch {
  // Follow the device when this browser blocks storage.
}
setupTheme(preference, theme => {
  try {
    localStorage.setItem(themeKey, theme);
  } catch {
    // The selection still applies to all tabs during this visit.
  }
});

const fallback = {
  descriptor: document.querySelector('#descriptor').textContent,
  introduction: document.querySelector('h1').textContent + '\n' + document.querySelector('.welcome p').textContent,
  placeTitle: document.querySelector('.gallery h2').textContent,
  placeDescription: document.querySelector('.gallery p').textContent,
  photos: [],
};

async function loadJson(url, options) {
  try {
    const response = await fetch(url, { ...options, signal: AbortSignal.timeout?.(8000) });
    if (response.ok && response.status !== 204) return await response.json();
  } catch {
    // The local guide and published welcome can each be used without the other.
  }
}

async function publishedContent() {
  const saved = await loadJson('/published/site.json', { cache: 'no-store' });
  return {
    ...fallback,
    ...saved,
    guide: saved?.guide ?? (await loadJson('/guide-preview/defaults.json')),
  };
}

const content = publishedContent();

const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
function mediaUrl(image, album, still) {
  if (!uuid.test(image.id)) return;
  const path = album ? 'photos' : 'illustrations';
  const extension = !album && !still && image.format === 'gif' ? 'gif' : 'jpg';
  return '/published/' + path + '/' + image.id + '.' + extension;
}

function enableFooter(footer, tab) {
  // On touchscreens a press can precede both focus and :active.
  footer.onpointerdown = (event) => {
    if (event.pointerType === 'touch') footer.dataset.pressing = '';
  };
  footer.onpointerup = footer.onpointercancel = () => {
    delete footer.dataset.pressing;
  };
  const credit = footer.querySelector('.credit');
  credit.href = 'https://www.linkedin.com/in/allegaeon/';
  credit.target = '_blank';
  credit.rel = 'noopener noreferrer';
  credit.setAttribute('aria-label', 'N. Sanchez en LinkedIn (se abre en otra pestaña)');

  const share = footer.querySelector('.share');
  const status = footer.querySelector('[role="status"]');
  const url = new URL('/' + tab.hash, location.origin).href;
  share.disabled = false;
  share.onclick = async () => {
    status.replaceChildren();
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Cat World · ' + tab.label, url });
        return;
      } catch (error) {
        if (error.name === 'AbortError' || !footer.isConnected) return;
      }
    }

    try {
      await navigator.clipboard.writeText(url);
      status.textContent = 'Enlace copiado.';
    } catch {
      const field = document.createElement('input');
      field.readOnly = true;
      field.value = url;
      field.setAttribute('aria-label', 'Enlace de ' + tab.label);
      status.append('Copiá el enlace para compartirlo.', field);
      if (document.activeElement === share) field.select();
    }

    // Sharing may finish after the visitor has moved on.
    const active = document.activeElement;
    if (active !== share && active !== document.body && !status.contains(active)) return;
    const { top, bottom } = share.getBoundingClientRect();
    if (bottom > 0 && top < window.innerHeight) status.scrollIntoView({ block: 'nearest' });
  };
}

function appendHomeMemories(sections) {
  let leaveMemories;
  let generation = 0;

  function showMemories() {
    const current = ++generation;
    import('./memories.js')
      .then(({ appendMemories }) => {
        if (generation === current && sections.isConnected) {
          leaveMemories = appendMemories(sections);
        }
      })
      .catch(() => {
        // The guide is available without the optional gallery.
      });
  }

  function hideMemories() {
    generation++;
    leaveMemories?.();
    leaveMemories = undefined;
    // History restoration can preserve the rendered covers despite HTTP no-store.
    sections.querySelector(':scope > .memories')?.remove();
  }

  function restoreMemories(event) {
    if (event.persisted) showMemories();
  }

  window.addEventListener('pagehide', hideMemories);
  window.addEventListener('pageshow', restoreMemories);
  showMemories();
  return () => {
    window.removeEventListener('pagehide', hideMemories);
    window.removeEventListener('pageshow', restoreMemories);
    hideMemories();
  };
}

const reviewsUrl = 'https://www.google.com/maps/place/CAT+WORLD/@-38.0307709,-57.5816237,17z/data=!4m8!3m7!1s0x9584df1c8d85a52b:0xd6f0a79da2fe4bb9!8m2!3d-38.0307709!4d-57.5816237!9m1!1b1!16s%2Fg%2F11vjhq0r4x';
const readingContact = document.querySelector('header a.contact[href]');
showGuide(content, mediaUrl, {
  enableFooter,
  reviewsUrl,
  readingContact,
  appendHome: appendHomeMemories,
});
