async function showPublishedContent() {
  let content;
  try {
    const response = await fetch('/published/site.json', { cache: 'no-store' });
    if (!response.ok) return;
    content = await response.json();
  } catch {
    // The static introduction, Instagram and contact are available on their own.
    return;
  }
  if (!content || typeof content !== 'object') return;

  for (const element of document.querySelectorAll('[data-site-text]')) {
    const text = content[element.dataset.siteText];
    if (typeof text === 'string' && text.trim()) element.textContent = text;
  }

  if (typeof content.introduction === 'string' && content.introduction.trim()) {
    const [title, ...lines] = content.introduction.trim().split(/\r\n?|\n/);
    const description = document.getElementById('intro-description');
    document.getElementById('intro-title').textContent = title;
    description.textContent = lines.join('\n').trim();
    description.hidden = !description.textContent;
  }

  if (!Array.isArray(content.photos)) return;
  const photos = document.getElementById('place-photos');
  for (const photo of content.photos) {
    if (!photo || typeof photo.id !== 'string' ||
        !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(photo.id)) {
      continue;
    }
    const image = document.createElement('img');
    image.alt = typeof photo.alt === 'string' ? photo.alt : '';
    image.loading = 'lazy';
    image.decoding = 'async';
    image.addEventListener('error', () => image.remove(), { once: true });
    const source = '/published/photos/' + photo.id + '.jpg';
    if (!photos.childElementCount) showHeroPhoto(source, image.alt);
    image.src = source;
    photos.append(image);
  }
}

function showHeroPhoto(source, alt) {
  const media = document.getElementById('hero-media');
  const image = document.createElement('img');
  image.alt = alt;
  image.fetchPriority = 'high';
  image.addEventListener('load', () => image.classList.add('photo-ready'), { once: true });
  image.addEventListener('error', () => {
    media.hidden = true;
  }, { once: true });
  image.src = source;
  media.querySelector('.hero-frame').append(image);
  media.hidden = false;
}

function showInstagramProfile() {
  const feed = document.getElementById('instagram-feed');
  if (!feed) return;
  const embed = feed.querySelector('.profile-embed');
  const script = document.createElement('script');

  function showProfileLink() {
    stopWatching();
    feed.remove();
  }

  function stopWatching() {
    observer.disconnect();
    clearTimeout(deadline);
    script.removeEventListener('error', showProfileLink);
  }

  const observer = new ResizeObserver(([entry]) => {
    if (entry.contentRect.height === 0) return;
    stopWatching();
    feed.querySelector('.profile-placeholder').remove();
    embed.inert = false;
  });
  const deadline = setTimeout(showProfileLink, 8000);
  script.addEventListener('error', showProfileLink);
  observer.observe(embed);
  script.src = document.getElementById('instagram-script-source').href;
  document.head.append(script);
}

void showPublishedContent();
showInstagramProfile();
