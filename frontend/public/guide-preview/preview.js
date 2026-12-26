import { setupTheme, showGuide } from './guide.js';

setupTheme();

let media = {};
const pendingMedia = new Map();

// Only this same-origin editor frame accepts unpublished content and temporary blob URLs.
window.addEventListener('message', (event) => {
  if (event.origin !== location.origin || event.source !== parent || parent === window) return;

  if (event.data?.type === 'catworld-preview-media') {
    const { id, url } = event.data;
    const resolve = pendingMedia.get(id);
    if (!resolve) return;
    pendingMedia.delete(id);
    media[id] = url;
    resolve(url);
    return;
  }

  if (event.data?.type !== 'catworld-preview') return;
  const { content, tab, pending = [] } = event.data;
  media = event.data.media;
  pendingMedia.clear();
  for (const id of pending) {
    media[id] = new Promise((resolve) => pendingMedia.set(id, resolve));
  }
  showGuide(content, (image, album, still) => media[image.id + (still ? '-still' : '')], {
    previewTab: tab,
  });
});
