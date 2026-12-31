import { Directive } from '@angular/core';

@Directive({
  selector: 'mat-checkbox[cwChoice]',
  host: { class: 'cw-choice', '(touchend)': 'onTouchEnd($event)' },
})
export class Choice {
  onTouchEnd(event: TouchEvent): void {
    if (!event.cancelable || event.touches.length || event.changedTouches.length !== 1) return;

    // Browsers can redirect a tap in the gap to the nearest label. Suppress
    // only the synthetic click outside this choice, leaving scrolling native.
    const surface = event.currentTarget as HTMLElement;
    const { clientX, clientY } = event.changedTouches[0];
    const hit = surface.ownerDocument.elementFromPoint(clientX, clientY);
    if (!surface.contains(hit)) event.preventDefault();
  }
}
