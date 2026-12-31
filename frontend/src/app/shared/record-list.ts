import { afterNextRender, DestroyRef, Directive, ElementRef, inject } from '@angular/core';

/** A scroll container captures sticky headers even when there is nothing to scroll. */
@Directive({ selector: '[cwRecordList]' })
export class RecordList {
  constructor() {
    const region = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroy = inject(DestroyRef);
    const revealFocusedAction = (event: FocusEvent) => {
      const target = event.target;
      const header = region.querySelector('thead');
      if (
        !(target instanceof HTMLElement) ||
        !target.matches('tbody :is(button, a, select)') ||
        !header
      )
        return;
      const action = target.getBoundingClientRect();
      const heading = header.getBoundingClientRect();
      if (heading.bottom > 0 && action.top < heading.bottom && action.bottom > heading.top) {
        target.scrollIntoView({ block: 'start', inline: 'nearest', behavior: 'instant' });
      }
    };
    region.addEventListener('focusin', revealFocusedAction);
    destroy.onDestroy(() => region.removeEventListener('focusin', revealFocusedAction));
    afterNextRender(() => {
      const table = region.querySelector('table');
      if (!table || typeof ResizeObserver === 'undefined') return;

      const fit = () => {
        region.classList.toggle('fits', table.offsetWidth <= region.clientWidth);
      };
      // Fitting removes the height cap as well as the scrollbar. Apply the
      // initial layout before measuring a row and defer subsequent size
      // changes until the observer has finished delivering notifications.
      fit();
      let frame = 0;
      const observer = new ResizeObserver(() => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(fit);
      });
      observer.observe(region);
      observer.observe(table);
      destroy.onDestroy(() => {
        observer.disconnect();
        cancelAnimationFrame(frame);
      });
    });
  }
}
