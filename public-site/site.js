import { showGuide } from '/guide-preview/guide.js';

async function publishedContent() {
  try {
    const response = await fetch('/published/site.json', { cache: 'no-store' });
    if (response.ok && response.status !== 204) return await response.json();
  } catch {
    // The static welcome and starter guide are also usable before the first publication.
  }
}

const [saved, defaults] = await Promise.all([
  publishedContent(),
  fetch('/guide-preview/defaults.json').then(response => response.json()),
]);

const content = {
  descriptor: document.querySelector('#descriptor').textContent,
  introduction: document.querySelector('h1').textContent + '\n' + document.querySelector('.welcome p').textContent,
  placeTitle: document.querySelector('.gallery h2').textContent,
  placeDescription: document.querySelector('.gallery p').textContent,
  photos: [],
  ...saved,
  guide: saved?.guide ?? defaults,
};

const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
function mediaUrl(image, album, still) {
  if (!uuid.test(image.id)) return;
  const path = album ? 'photos' : 'illustrations';
  const extension = !album && !still && image.format === 'gif' ? 'gif' : 'jpg';
  return '/published/' + path + '/' + image.id + '.' + extension;
}

showGuide(content, mediaUrl);
