import { Component, contentChild, inject } from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { MatPaginator } from '@angular/material/paginator';

import { I18nService } from '../../core/i18n/i18n.service';

// Fixed-size result lists keep one Material controller and one page event at every width.
@Component({
  selector: 'app-paginator-layout',
  imports: [MatIconButton],
  template: `
    <div class="standard"><ng-content select="mat-paginator" /></div>
    @let page = paginator();
    @let labels = text().entityDetail.paginator;
    <div class="compact">
      <span aria-live="polite">{{ labels.range(page.pageIndex, page.pageSize, page.length) }}</span>
      <div>
        @if (page.showFirstLastButtons) {
          <button
            type="button"
            mat-icon-button
            [aria-label]="labels.firstPage"
            [disabled]="page.disabled || !page.hasPreviousPage()"
            (click)="page.firstPage()"
          >
            «
          </button>
        }
        <button
          type="button"
          mat-icon-button
          [aria-label]="labels.previousPage"
          [disabled]="page.disabled || !page.hasPreviousPage()"
          (click)="page.previousPage()"
        >
          ‹
        </button>
        <button
          type="button"
          mat-icon-button
          [aria-label]="labels.nextPage"
          [disabled]="page.disabled || !page.hasNextPage()"
          (click)="page.nextPage()"
        >
          ›
        </button>
        @if (page.showFirstLastButtons) {
          <button
            type="button"
            mat-icon-button
            [aria-label]="labels.lastPage"
            [disabled]="page.disabled || !page.hasNextPage()"
            (click)="page.lastPage()"
          >
            »
          </button>
        }
      </div>
    </div>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
      container-type: inline-size;
    }
    .compact {
      display: none;
      text-align: center;
      font-size: 0.875rem;
      font-variant-numeric: tabular-nums;
      color: var(--color-text-muted);
      gap: 0.3rem;
      padding-top: 0.5rem;
    }
    .compact > div {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
    }
    button {
      font: 500 1.5rem/1 var(--font-body);
    }
    @container (max-width: 22rem) {
      .standard {
        display: none;
      }
      .compact {
        display: grid;
      }
    }
  `,
})
export class PaginatorLayout {
  readonly paginator = contentChild.required(MatPaginator);
  readonly text = inject(I18nService).text;
}
