import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Subject, throwError } from 'rxjs';
import { vi } from 'vitest';

import { AuthSessionService } from '../../../../core/auth/auth-session.service';
import { StayApiService } from '../../services/stay-api.service';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { StayCancellationDialog, StayCancellationDialogData } from './stay-cancellation-dialog';

describe('StayCancellationDialog', () => {
  const data: StayCancellationDialogData = {
    stayId: 'stay-1',
    catNames: ['Milo', 'Nina'],
    ownerName: 'Ada Lovelace',
    startAt: '2030-01-01T10:00:00',
    endAt: '2030-01-03T10:00:00',
  };
  const api = { cancelStay: vi.fn() };
  const resumed = new Subject<void>();
  const dialogRef = { close: vi.fn(), disableClose: false };

  beforeEach(() => {
    vi.clearAllMocks();
    dialogRef.disableClose = false;
  });

  afterEach(() => TestBed.resetTestingModule());

  async function render() {
    await TestBed.configureTestingModule({
      imports: [StayCancellationDialog],
      providers: [
        provideNoopAnimations(),
        { provide: MAT_DIALOG_DATA, useValue: data },
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: StayApiService, useValue: api },
        { provide: AuthSessionService, useValue: { sessionResumed: resumed } },
      ],
    }).compileComponents();
    TestBed.inject(I18nService).language.set('en');
    const fixture = TestBed.createComponent(StayCancellationDialog);
    fixture.detectChanges();
    return fixture;
  }

  function action(fixture: ComponentFixture<StayCancellationDialog>, label: string) {
    const buttons = (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(
      'mat-dialog-actions button',
    );
    const button = Array.from(buttons).find((candidate) => candidate.textContent.trim() === label);
    expect(button).toBeDefined();
    return button!;
  }

  it('dismisses without sending a cancellation request', async () => {
    const fixture = await render();

    action(fixture, 'Keep stay').click();

    expect(api.cancelStay).not.toHaveBeenCalled();
    expect(dialogRef.close).toHaveBeenCalledWith(false);
    expect(fixture.nativeElement.textContent).toContain('Milo, Nina (Ada Lovelace)');
    expect(fixture.nativeElement.textContent).toContain(
      'will be marked as cancelled and will remain in the history',
    );
  });

  it('locks duplicate submission and closes positively only after success', async () => {
    const pending = new Subject<void>();
    api.cancelStay.mockReturnValue(pending);
    const fixture = await render();
    const confirm = action(fixture, 'Cancel stay');

    confirm.click();
    confirm.click();
    fixture.detectChanges();

    expect(api.cancelStay).toHaveBeenCalledTimes(1);
    expect(api.cancelStay).toHaveBeenCalledWith('stay-1');
    expect(dialogRef.disableClose).toBe(true);
    expect(confirm.disabled).toBe(true);
    expect(dialogRef.close).not.toHaveBeenCalled();

    pending.next();
    pending.complete();

    expect(dialogRef.close).toHaveBeenCalledWith(true);
  });

  it('lets a pending cancellation finish but requires a fresh check for an ambiguous result after unlocking', async () => {
    const pending = new Subject<void>();
    api.cancelStay.mockReturnValue(pending);
    const fixture = await render();
    action(fixture, 'Cancel stay').click();
    resumed.next();
    expect(dialogRef.close).not.toHaveBeenCalled();
    pending.error(new Error('Lost reply'));
    fixture.componentInstance.confirm();
    expect(api.cancelStay).toHaveBeenCalledTimes(1);
    expect(dialogRef.close).toHaveBeenCalledWith('recheck');
  });

  it('explains a no-longer-reserved rejection and rechecks without retrying', async () => {
    api.cancelStay.mockReturnValueOnce(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: 'Only a reserved stay can be cancelled',
          }),
      ),
    );
    const fixture = await render();
    action(fixture, 'Cancel stay').click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain(
      'The stay was not cancelled because it is no longer reserved',
    );
    expect(fixture.nativeElement.textContent).toContain('Milo, Nina (Ada Lovelace)');
    expect(fixture.nativeElement.textContent).not.toContain('Retry cancellation');
    fixture.componentInstance.confirm();
    expect(api.cancelStay).toHaveBeenCalledTimes(1);
    action(fixture, 'Check status').click();
    expect(dialogRef.close).toHaveBeenCalledWith('recheck');
  });

  it('retains the generic retry for a different conflict', async () => {
    api.cancelStay.mockReturnValueOnce(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: 'Another conflict',
          }),
      ),
    );
    const fixture = await render();
    action(fixture, 'Cancel stay').click();
    fixture.detectChanges();
    expect(action(fixture, 'Retry cancellation').disabled).toBe(false);
  });

  it('keeps a failed cancellation open and retryable', async () => {
    api.cancelStay.mockReturnValueOnce(throwError(() => new Error('failed')));
    const fixture = await render();
    const confirm = action(fixture, 'Cancel stay');

    confirm.click();
    fixture.detectChanges();

    expect(dialogRef.close).not.toHaveBeenCalled();
    expect(dialogRef.disableClose).toBe(false);
    expect(confirm.disabled).toBe(false);
    expect(confirm.textContent).toContain('Retry cancellation');
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain(
      'We couldn’t cancel the stay. Try again.',
    );
  });
});
