import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { animationFrameScheduler, auditTime, fromEvent } from 'rxjs';

// Watch once for the administration, including forms in the overlay container.
export function keepFocusedFieldVisible(window: Window): void {
  const viewport = window.visualViewport;
  let height = viewport?.height ?? window.innerHeight;
  fromEvent(viewport ?? window, 'resize')
    .pipe(auditTime(0, animationFrameScheduler), takeUntilDestroyed())
    .subscribe(() => {
      const previous = height;
      height = viewport?.height ?? window.innerHeight;
      // Leave scrolling, pinch zoom and closing the keyboard to the browser.
      if (height >= previous || (viewport && viewport.scale !== 1)) return;

      const input = window.document.activeElement;
      if (!input?.matches('input, textarea, select')) return;
      const field = input.closest('mat-form-field');
      if (!field) return;

      // A dialog can move the input behind its header even inside the viewport.
      const content = field.closest('mat-dialog-content')?.getBoundingClientRect();
      const offset = viewport?.offsetTop ?? 0;
      const top = Math.max(offset, content?.top ?? offset);
      const bottom = Math.min(offset + height, content?.bottom ?? offset + height);
      const rect = input.getBoundingClientRect();
      if (rect.top >= top && rect.bottom <= bottom) return;
      const target = field.getBoundingClientRect().height <= bottom - top ? field : input;
      target.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    });
}
