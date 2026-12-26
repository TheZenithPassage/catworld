import { Component, inject, input, output } from '@angular/core';
import { MatCheckbox } from '@angular/material/checkbox';
import { Choice } from '../../../../shared/forms/choice.directive';
import { I18nService } from '../../../../core/i18n/i18n.service';
import {
  STAY_STATUS_FILTER_OPTIONS,
  StayStatus,
  StayStatusVisibility,
} from '../../utils/stay-status.util';

@Component({
  selector: 'app-stay-status-filters',
  imports: [MatCheckbox, Choice],
  host: { role: 'group' },
  template: `
    @for (option of options; track option.status) {
      <mat-checkbox
        cwChoice
        class="status-filter"
        [attr.data-stay-status]="option.status"
        [attr.data-practice]="'stay-status-' + option.status"
        [checked]="visibility()[option.status]"
        (change)="visibilityChange.emit({ status: option.status, checked: $event.checked })"
      >
        <span class="cw-choice-label">{{ text().stays.status[option.status] }}</span>
      </mat-checkbox>
    }
  `,
  styleUrl: './stay-status-filters.scss',
})
export class StayStatusFilters {
  readonly visibility = input.required<StayStatusVisibility>();
  readonly visibilityChange = output<{ status: StayStatus; checked: boolean }>();
  readonly options = STAY_STATUS_FILTER_OPTIONS;
  readonly text = inject(I18nService).text;
}
