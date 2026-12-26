// Supporting facts are read-only. Keep these out of Driver's allowedElements,
// which also admits clicks, submissions and keyboard focus.
const svg = 'http://www.w3.org/2000/svg';
const maskId = 'practice-readable-context';

export function visibleContext(elements: HTMLElement[], viewport: DOMRect): DOMRect[] {
  const regions: DOMRect[] = [];
  for (const element of elements) {
    const box = element.getBoundingClientRect();
    if (!box.width || !box.height || getComputedStyle(element).visibility === 'hidden') continue;
    const clip = element.closest('mat-dialog-content')?.getBoundingClientRect();
    const left = Math.max(box.left, viewport.left, clip?.left ?? viewport.left);
    const top = Math.max(box.top, viewport.top, clip?.top ?? viewport.top);
    const right = Math.min(box.right, viewport.right, clip?.right ?? viewport.right);
    const bottom = Math.min(box.bottom, viewport.bottom, clip?.bottom ?? viewport.bottom);
    if (right <= left || bottom <= top) continue;
    // Consecutive rows or a heading and its count read as one surface.
    const previous = regions.at(-1);
    if (
      previous &&
      previous.left === left &&
      previous.right === right &&
      top >= previous.top &&
      top - previous.bottom <= 16
    ) {
      previous.height = Math.max(previous.height, bottom - previous.top);
    } else {
      regions.push(new DOMRect(left, top, right - left, bottom - top));
    }
  }
  return regions;
}

/** Reuse Driver's overlay, including the reference above Material dialogs.
 * The white mask preserves normal dimming. Darker areas transmit less of
 * the dimming layer, without punching a second interactive-looking hole. */
export function showContext(path: SVGPathElement, regions: DOMRect[]) {
  const overlay = path.ownerSVGElement!;
  let mask = overlay.querySelector<SVGMaskElement>('#' + maskId);
  if (!regions.length) {
    mask?.remove();
    path.style.removeProperty('mask');
    return;
  }
  if (!mask) {
    mask = document.createElementNS(svg, 'mask');
    mask.id = maskId;
    mask.style.visibility = 'visible';
    const backdrop = document.createElementNS(svg, 'rect');
    backdrop.setAttribute('width', '100%');
    backdrop.setAttribute('height', '100%');
    backdrop.setAttribute('fill', 'white');
    mask.append(backdrop);
    overlay.append(mask);
    path.style.mask = 'var(--practice-context-mask, url(#' + maskId + '))';
  }
  while (mask.childElementCount > regions.length + 1) mask.lastElementChild!.remove();
  for (const [index, box] of regions.entries()) {
    let rect = mask.children.item(index + 1);
    if (!rect) {
      rect = document.createElementNS(svg, 'rect');
      rect.setAttribute('fill', '#333');
      rect.setAttribute('rx', '6');
      mask.append(rect);
    }
    rect.setAttribute('x', String(box.left - 5));
    rect.setAttribute('y', String(box.top - 4));
    rect.setAttribute('width', String(box.width + 10));
    rect.setAttribute('height', String(box.height + 8));
  }
}

/** Try the preferred position first, then the free edges around the evidence.
 * When space is tight the action takes priority over background information. */
export function avoidContext(
  card: DOMRect,
  viewport: DOMRect,
  target: DOMRect,
  regions: DOMRect[],
) {
  const gap = 12;
  function overlap(x: number, y: number, box: DOMRect, margin = gap) {
    const width = Math.min(x + card.width, box.right + margin) - Math.max(x, box.left - margin);
    const height = Math.min(y + card.height, box.bottom + margin) - Math.max(y, box.top - margin);
    if (width <= 0 || height <= 0) return 0;
    return (width * height) / ((box.width + margin * 2) * (box.height + margin * 2));
  }
  let best = { x: card.x, y: card.y, cost: Infinity };
  function consider(left: number, top: number) {
    const x =
      viewport.width - card.width <= 2 * gap
        ? viewport.left + (viewport.width - card.width) / 2
        : Math.max(viewport.left + 8, Math.min(left, viewport.right - card.width - 8));
    const y = Math.max(viewport.top + 8, Math.min(top, viewport.bottom - card.height - 8));
    const covered = regions.reduce((sum, box) => sum + overlap(x, y, box), 0);
    // Even a single record can take up most of a short screen. Prefer a
    // slight loss of margin to covering that record with the instruction.
    const obscured = overlap(x, y, target, 0);
    const cost =
      (obscured ? (1 + obscured) * (regions.length + 1) : 0) + covered + overlap(x, y, target);
    if (cost < best.cost) best = { x, y, cost };
  }
  consider(card.x, card.y);
  for (const box of [target, ...regions]) {
    if (best.cost === 0) break;
    consider(card.x, box.bottom + gap);
    consider(card.x, box.top - card.height - gap);
    consider(box.left - card.width - gap, card.y);
    consider(box.right + gap, card.y);
  }
  // A move below a field can still land on a button at the end of its row.
  // Try the free part of that row at the new height before accepting overlap.
  const row = best.y;
  if (best.cost && row !== card.y) {
    for (const box of regions) {
      consider(box.left - card.width - gap, row);
      consider(box.right + gap, row);
    }
  }
  return best;
}
