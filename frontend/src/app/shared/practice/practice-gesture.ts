import type { PopoverDOM } from 'driver.js';
import type { PracticeGesture } from '../../core/practice/lesson';

const svg = 'http://www.w3.org/2000/svg';
// Cancelling exit recreates the stage but keeps the instruction. A new
// attempt supplies a fresh gesture, with no history in browser storage.
const seen = new WeakSet<PracticeGesture>();

export function showPracticeGesture(
  cue: PracticeGesture,
  popover: PopoverDOM,
  target: HTMLElement | null,
  reduced: boolean,
) {
  if (seen.has(cue)) return;
  seen.add(cue);
  if (reduced) return;

  const document = popover.wrapper.ownerDocument;
  const art = document.createElementNS(svg, 'svg');
  art.setAttribute('aria-hidden', 'true');
  art.setAttribute('focusable', 'false');
  art.classList.add('practice-gesture', 'practice-gesture-' + cue.kind);

  function layer(name: string, parent: SVGElement = art) {
    const part = document.createElementNS(svg, 'use');
    part.setAttribute('href', 'practice-cats.svg#' + name);
    part.classList.add('gesture-' + name);
    parent.append(part);
    return part;
  }

  if (cue.kind === 'point') {
    const anchor = target && cue.reference(target);
    if (!anchor?.isConnected || !target) return;
    const area = target.getBoundingClientRect();
    const reference = anchor.getBoundingClientRect();
    // The paw sits in the free part of the same line, outside the number.
    // Attach to the live reference so that it follows any calendar scroll.
    const space = reference.left - area.left;
    if (!reference.height || space < reference.height * 2 || reference.top < 0) return;
    art.setAttribute('viewBox', '0 0 72 42');
    layer('point');
    anchor.append(art);
  } else if (cue.kind === 'wave') {
    const mark = popover.wrapper.querySelector('.practice-stage-mark');
    if (!mark) return;
    art.setAttribute('viewBox', '0 0 54 68');
    layer('wave');
    mark.append(art);
  } else {
    // Use spare room next to the action. Never grow the card or shrink the button.
    const footer = popover.footer.getBoundingClientRect();
    const action = popover.nextButton.getBoundingClientRect();
    if (!footer.height || action.left - footer.left < 2.4 * footer.height) return;
    art.setAttribute('viewBox', '0 0 154 84');
    if (cue.kind === 'together') {
      layer('tabby');
      layer('tuxedo');
    } else {
      layer('cushion');
      const head = document.createElementNS(svg, 'g');
      art.append(head);
      layer('ear', head);
      layer('face', head);
      layer('eye', head);
      if (cue.kind === 'rest') layer('eye', head).setAttribute('x', '-33');
      layer('paws');
    }
    popover.footer.prepend(art);
  }
  return art;
}
