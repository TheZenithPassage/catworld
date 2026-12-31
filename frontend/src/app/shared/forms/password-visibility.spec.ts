import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { I18nService } from '../../core/i18n/i18n.service';
import { PasswordVisibility } from './password-visibility';

@Component({
  imports: [PasswordVisibility],
  template: `
    <form>
      <label for="fixture-password">Password</label>
      <input #password id="fixture-password" type="password" autocomplete="current-password" />
      <button [appPasswordVisibility]="password" [passwordVisibilityDisabled]="blocked()"></button>
    </form>
  `,
})
class TestForm {
  readonly blocked = signal(false);
}

function renderForm() {
  const fixture = TestBed.createComponent(TestForm);
  fixture.detectChanges();
  const form: HTMLFormElement = fixture.nativeElement.querySelector('form');
  const field = form.querySelector('input')!;
  const toggle = form.querySelector('button')!;
  return { fixture, form, field, toggle };
}

describe('Password visibility', () => {
  it('reveals the same field on request and re-masks it before submit handlers run', () => {
    const { fixture, form, field, toggle } = renderForm();
    TestBed.inject(I18nService).language.set('es');
    fixture.detectChanges();
    expect(field.type).toBe('password');
    expect(toggle.type).toBe('button');
    expect(toggle.getAttribute('aria-label')).toBe('Mostrar contraseña');
    expect(toggle.getAttribute('aria-controls')).toBe(field.id);
    expect(toggle.getAttribute('aria-pressed')).toBe('false');

    field.value = 'Fixture only';
    field.setSelectionRange(2, 5);
    toggle.click();
    fixture.detectChanges();
    expect(form.querySelector('input')).toBe(field);
    expect(field.type).toBe('text');
    expect(field.value).toBe('Fixture only');
    expect([field.selectionStart, field.selectionEnd]).toEqual([2, 5]);
    expect(field.autocomplete).toBe('current-password');
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(toggle.title).toBe('Ocultar contraseña');

    let submittedType: string | undefined;
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      submittedType = field.type;
    });
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(submittedType).toBe('password');
    expect(field.type).toBe('password');
    expect(field.value).toBe('Fixture only');
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
  });

  it('clears the reveal on tab changes and leaves it hidden after the field is enabled again', () => {
    const { fixture, field, toggle } = renderForm();
    TestBed.inject(I18nService).language.set('en');
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-label')).toBe('Show password');

    toggle.click();
    document.dispatchEvent(new Event('visibilitychange'));
    expect(field.type).toBe('password');

    toggle.click();
    fixture.componentInstance.blocked.set(true);
    fixture.detectChanges();
    expect(field.type).toBe('password');
    expect(toggle.disabled).toBe(true);

    fixture.componentInstance.blocked.set(false);
    fixture.detectChanges();
    expect(field.type).toBe('password');
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    expect(toggle.disabled).toBe(false);
  });
});
