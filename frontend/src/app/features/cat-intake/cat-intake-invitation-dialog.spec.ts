import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { vi } from 'vitest';

import { STAFF_SESSION_URL } from '../../core/auth/auth-api.service';
import { AuthSessionService } from '../../core/auth/auth-session.service';
import { BACKGROUND_READ } from '../../core/auth/background-read';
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
    expect(root.textContent).toContain('Todavía sin responder');
    expect(root.textContent).toContain('Envío pendiente de revisión');
    http.verify();
  });

  it('checks eligibility again after unlocking and retries without resetting the chosen fields', async () => {
    const fixture = TestBed.createComponent(CatIntakeInvitationDialog);
    const dialog = fixture.componentInstance;
    const http = TestBed.inject(HttpTestingController);
    const eligible = '/api/cat-intake/invitations/eligible?ownerId=owner-1&stayId=stay-1';
    const active = '/api/cat-intake/invitations/active?ownerId=owner-1';
    const cat = {
      catId: 'cat-1',
      catName: 'Milo',
      requestedFields: ['lastRabiesDate'],
      updateFields: ['color', 'personality'],
    };
    http.expectOne(eligible).flush({ cats: [cat] });
    http.expectOne(active).flush({ id: 'old', allowNewCats: false });
    dialog.setSelected('cat-1', 'lastRabiesDate', false);
    dialog.setSelected('cat-1', 'color', true);
    dialog.setSelected('cat-1', 'personality', true);
    dialog.link.set('local-only');
    const auth = TestBed.inject(AuthSessionService);
    const user = { accountId: 'operator', username: 'operator', role: 'ADMIN' } as const;
    auth.login(user, 'token', { user, csrfToken: 'token', idleRemainingMillis: 0 });
    const returning = auth.revalidate();
    http
      .expectOne(STAFF_SESSION_URL)
      .flush({ user, csrfToken: 'token', idleRemainingMillis: null });
    await returning;
    expect(dialog.canIssue()).toBe(false);
    const pending = http.expectOne(eligible);
    expect(pending.request.context.get(BACKGROUND_READ)).toBe(true);
    http.expectOne(active).flush(null);
    pending.flush(null, { status: 503, statusText: 'Offline' });
    dialog.issue();
    dialog.revoke();
    http.expectNone((req) => req.method !== 'GET');
    dialog.load();
    http.expectOne(eligible).flush({ cats: [{ ...cat, updateFields: ['color'] }] });
    http.expectOne(active).flush(null);
    expect(dialog.selected()['cat-1']).toEqual(['color']);
    expect(dialog.link()).toBeNull();
    expect(dialog.canIssue()).toBe(true);
    http.verify();
  });

  it('does not expose a late invitation if another one replaced it while locked', async () => {
    const fixture = TestBed.createComponent(CatIntakeInvitationDialog);
    const dialog = fixture.componentInstance;
    const http = TestBed.inject(HttpTestingController);
    const eligible = '/api/cat-intake/invitations/eligible?ownerId=owner-1&stayId=stay-1';
    const active = '/api/cat-intake/invitations/active?ownerId=owner-1';
    http.expectOne(eligible).flush({ cats: [] });
    http.expectOne(active).flush(null);
    dialog.allowNewCats.set(true);
    dialog.issue();
    const sent = http.expectOne({ method: 'POST', url: '/api/cat-intake/invitations' });
    const copied = vi.spyOn(dialog, 'copyLink');
    const auth = TestBed.inject(AuthSessionService);
    const user = { accountId: 'operator', username: 'operator', role: 'ADMIN' } as const;
    auth.login(user, 'token', { user, csrfToken: 'token', idleRemainingMillis: 0 });
    const returning = auth.revalidate();
    http
      .expectOne(STAFF_SESSION_URL)
      .flush({ user, csrfToken: 'token', idleRemainingMillis: null });
    await returning;
    sent.flush({ id: 'old', url: 'https://example.test/old', expiresAt: '2026-12-29T11:00:00Z' });
    expect(copied).not.toHaveBeenCalled();
    expect(dialog.canIssue()).toBe(false);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('input[readonly]')).toBeNull();
    http.expectOne(eligible).flush({ cats: [] });
    http.expectOne(active).flush({ id: 'replacement', allowNewCats: false });
    expect(dialog.active()?.id).toBe('replacement');
    expect(dialog.link()).toBeNull();
    expect(dialog.canIssue()).toBe(true);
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
