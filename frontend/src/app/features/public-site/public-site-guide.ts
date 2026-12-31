export const GUIDE_TABS = ['home', 'packing', 'arrival'] as const;
export const GUIDE_ARTWORK = [
  'over',
  'together',
  'door',
  'meal',
  'book',
  'carrier',
  'peek',
] as const;
export const GUIDE_TITLE_MAX = 200;
export const GUIDE_TEXT_MAX = 3000;

export type GuideTab = (typeof GUIDE_TABS)[number];
export type GuideArtwork = (typeof GUIDE_ARTWORK)[number];

export interface GuideImage {
  id: string;
  format: 'jpg' | 'gif';
}

export interface GuideCopy {
  title: string;
  text?: string | null;
}

export interface GuidePresentation extends GuideCopy {
  text: string;
  art?: GuideArtwork | '' | null;
  image?: GuideImage | null;
}

export type GuideSection =
  | { kind: 'gallery' }
  | { kind: 'faq' | 'things'; items: GuidePresentation[] }
  | ({ kind: 'feature' } & GuidePresentation);

export interface SiteGuide {
  home: GuideSection[];
  packing: GuideCopy & { sections: GuideSection[] };
  arrival: GuideCopy & { sections: GuideSection[] };
}

export function guideSections(guide: SiteGuide, tab: GuideTab): GuideSection[] {
  return tab === 'home' ? guide.home : guide[tab].sections;
}

export function guideImages(guide: SiteGuide): GuideImage[] {
  const images = new Map<string, GuideImage>();
  for (const tab of GUIDE_TABS) {
    for (const section of guideSections(guide, tab)) {
      if (section.kind === 'gallery') continue;
      const entries = section.kind === 'feature' ? [section] : section.items;
      for (const { image } of entries) {
        if (image) images.set(image.id, image);
      }
    }
  }
  return [...images.values()];
}

export function updatePublishedGuide(draft: SiteGuide, published: SiteGuide): SiteGuide {
  // Publication preserves ordering and assigns final media IDs. Keep edited rows open in place.
  const updated: SiteGuide = { ...published, home: [] };
  for (const tab of GUIDE_TABS) {
    const previous = guideSections(draft, tab);
    const sections = guideSections(published, tab).map((section, index) => {
      const current = previous[index];
      if (section.kind !== current?.kind) return section;
      if (section.kind === 'feature' && current.kind === 'feature') {
        return Object.assign(current, section, { art: section.art, image: section.image });
      }
      if ('items' in section && 'items' in current) {
        current.items = section.items.map((item, itemIndex) => {
          const currentItem = current.items[itemIndex];
          return currentItem
            ? Object.assign(currentItem, item, { art: item.art, image: item.image })
            : item;
        });
      }
      return current;
    });
    if (tab === 'home') updated.home = sections;
    else updated[tab] = { ...published[tab], sections };
  }
  return updated;
}
