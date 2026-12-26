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

async function publishedContent() {
  try {
    const response = await fetch('/published/site.json', { cache: 'no-store' });
    if (response.ok && response.status !== 204) return await response.json();
  } catch {
    // The static welcome and starter guide are also usable before the first publication.
  }
}

async function starterGuide() {
  try {
    const response = await fetch('/guide-preview/defaults.json');
    if (response.ok) return await response.json();
  } catch {
    // Keep the welcome, premises and contact available if the starter guide cannot be read.
  }
}

const saved = await publishedContent();
const content = {
  descriptor: document.querySelector('#descriptor').textContent,
  introduction: document.querySelector('h1').textContent + '\n' + document.querySelector('.welcome p').textContent,
  placeTitle: document.querySelector('.gallery h2').textContent,
  placeDescription: document.querySelector('.gallery p').textContent,
  photos: [],
  ...saved,
  guide: saved?.guide ?? (await starterGuide()),
};

const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
function mediaUrl(image, album, still) {
  if (!uuid.test(image.id)) return;
  const path = album ? 'photos' : 'illustrations';
  const extension = !album && !still && image.format === 'gif' ? 'gif' : 'jpg';
  return '/published/' + path + '/' + image.id + '.' + extension;
}

function enableFooter(footer, tab) {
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

showGuide(content, mediaUrl, { enableFooter });
