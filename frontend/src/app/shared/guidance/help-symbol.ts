import { Component, input } from '@angular/core';

@Component({
  selector: 'app-help-symbol',
  host: { 'aria-hidden': 'true' },
  template: `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" focusable="false">
      @if (outlined()) {
        <circle cx="12" cy="12" r="11" stroke-width="1.75" />
      }
      <path
        d="M8 9.25C8.25 7.1 9.9 5.85 12.1 5.85S16 7.1 16 9.15C16 12.1 12 12.05 12 14.35"
        stroke-width="2.35"
        stroke-linecap="round"
      />
      <circle cx="12" cy="18.05" r="1.55" fill="currentColor" stroke="none" />
    </svg>
  `,
  styles: `
    :host {
      display: block;
      flex: none;
      width: 1.125rem;
      height: 1.125rem;
      pointer-events: none;
    }
    svg {
      display: block;
      width: 100%;
      height: 100%;
    }
  `,
})
export class HelpSymbol {
  readonly outlined = input(false);
}
