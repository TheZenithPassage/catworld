import { setupTheme, showGuide } from './guide.js';

setupTheme();

// Only this same-origin editor frame accepts unpublished content and temporary blob URLs.
window.addEventListener('message', (event) => {
  if (event.origin !== location.origin || event.source !== parent || parent === window) return;
  if (event.data?.type !== 'catworld-preview') return;
  const { content, media, tab } = event.data;
  showGuide(content, (image, album, still) => media[image.id + (still ? '-still' : '')], {
    previewTab: tab,
  });
});
