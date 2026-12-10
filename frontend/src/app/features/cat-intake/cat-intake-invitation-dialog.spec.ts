import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';

import { I18nService } from '../../core/i18n/i18n.service';
import { CatIntakeInvitationDialog } from './cat-intake-invitation-dialog';

describe('CatIntakeInvitationDialog', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [CatIntakeInvitationDialog],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: MAT_DIALOG_DATA,
          useValue: { ownerId: 'owner-1', ownerName: 'Ana', stayId: 'stay-1' },
        },
        { provide: MatDialogRef, useValue: {} },
      ],
    });
    TestBed.inject(I18nService).language.set('es');
  });

  it('generates one link for two cats with distinct requests and the new-cat choice', () => {
    const fixture = TestBed.createComponent(CatIntakeInvitationDialog);
    const http = TestBed.inject(HttpTestingController);
    http.expectOne('/api/cat-intake/invitations/eligible?ownerId=owner-1&stayId=stay-1').flush({
      cats: [
        {
          catId: 'cat-1',
          catName: 'Milo',
          requestedFields: ['lastRabiesDate', 'vaccineEvidence'],
          updateFields: ['color'],
          outstandingFields: [],
        },
        {
          catId: 'cat-2',
          catName: 'Luna',
          requestedFields: [],
          updateFields: ['personality'],
          outstandingFields: [],
        },
      ],
    });
    http.expectOne('/api/cat-intake/invitations/active?ownerId=owner-1').flush(null);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;

    expect(root.textContent).toContain('Milo');
    expect(root.textContent).toContain('Luna');
    root.querySelector<HTMLButtonElement>('[data-update-fields="cat-2"]')!.click();
    fixture.detectChanges();
    root.querySelector<HTMLInputElement>('input[name="cat-2-personality"]')!.click();
    const newCats = root.querySelector<HTMLInputElement>('input[name="allowNewCats"]')!;
    expect(newCats.checked).toBe(false);
    newCats.click();
    fixture.detectChanges();

    root.querySelector<HTMLButtonElement>('button[mat-flat-button]')!.click();
    const request = http.expectOne({ method: 'POST', url: '/api/cat-intake/invitations' });
    expect(request.request.body).toEqual({
      ownerId: 'owner-1',
      stayId: 'stay-1',
      allowNewCats: true,
      requests: [
        { catId: 'cat-1', fields: ['lastRabiesDate', 'vaccineEvidence'] },
        { catId: 'cat-2', fields: ['personality'] },
      ],
    });
    request.flush({
      id: 'invite-1',
      url: 'https://fichas.catworld.com.ar/#private',
      expiresAt: '2026-11-26T13:00:00Z',
    });
    http.expectOne('/api/cat-intake/invitations/eligible?ownerId=owner-1&stayId=stay-1').flush({
      cats: [
        {
          catId: 'cat-1',
          catName: 'Milo',
          requestedFields: ['lastRabiesDate', 'vaccineEvidence'],
          updateFields: ['color'],
          outstandingFields: ['lastRabiesDate', 'vaccineEvidence'],
          pendingReviewId: 'pending-1',
        },
      ],
    });
    fixture.detectChanges();
    expect(root.querySelector<HTMLInputElement>('input[readonly]')?.value).toBe(
      'https://fichas.catworld.com.ar/#private',
    );
    expect(root.textContent).toContain('Sin responder en el enlace vigente');
    expect(root.textContent).toContain('Envío pendiente de revisión');
    http.verify();
  });

  it('keeps link generation disabled for an empty selection even with a registered cat', () => {
    const fixture = TestBed.createComponent(CatIntakeInvitationDialog);
    const http = TestBed.inject(HttpTestingController);
    http.expectOne('/api/cat-intake/invitations/eligible?ownerId=owner-1&stayId=stay-1').flush({
      cats: [
        {
          catId: 'cat-1',
          catName: 'Milo',
          requestedFields: [],
          updateFields: ['color'],
          outstandingFields: [],
        },
      ],
    });
    http.expectOne('/api/cat-intake/invitations/active?ownerId=owner-1').flush(null);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const issue = root.querySelector<HTMLButtonElement>('button[mat-flat-button]')!;

    expect(issue.disabled).toBe(true);
    issue.click();
    http.expectNone({ method: 'POST', url: '/api/cat-intake/invitations' });
    http.verify();
  });
});
