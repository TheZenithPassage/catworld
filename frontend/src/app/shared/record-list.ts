import { afterNextRender, DestroyRef, Directive, ElementRef, inject } from '@angular/core';

/** A scroll container captures sticky headers even when there is nothing to scroll. */
@Directive({ selector: '[cwRecordList]' })
export class RecordList {
  constructor() {
    const region = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroy = inject(DestroyRef);
    afterNextRender(() => {
      const table = region.querySelector('table');
      if (!table || typeof ResizeObserver === 'undefined') return;

      const observer = new ResizeObserver(() => {
        region.classList.toggle('fits', table.offsetWidth <= region.clientWidth);
      });
      observer.observe(region);
      observer.observe(table);
      destroy.onDestroy(() => observer.disconnect());
    });
  }
}
