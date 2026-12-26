import { Component, inject } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatDialogModule } from '@angular/material/dialog';
import { StayGuide } from '../../../../core/creation-flow/stay-guide';

@Component({
  selector: 'app-stay-saved-dialog',
  imports: [MatButton, MatDialogModule],
  template: `
    <h2 mat-dialog-title>{{ copy().saved }}</h2>
    <mat-dialog-content>{{ copy().savedBody }}</mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" [mat-dialog-close]="false">{{ copy().back }}</button>
      <button mat-flat-button type="button" [mat-dialog-close]="true">{{ copy().view }}</button>
    </mat-dialog-actions>
  `,
})
export class StaySavedDialog {
  readonly copy = inject(StayGuide).text;
}
