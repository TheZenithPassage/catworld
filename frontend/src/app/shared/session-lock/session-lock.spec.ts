import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { I18nService } from '../../core/i18n/i18n.service';
import { SessionLockComponent } from './session-lock';

describe('SessionLockComponent', () => {
  let fixture: ComponentFixture<SessionLockComponent>;
  let dialog: HTMLDialogElement;
  const dialogPrototype = HTMLDialogElement.prototype;
  const nativeDialog = typeof dialogPrototype.showModal === 'function';

  beforeAll(() => {
    if (!nativeDialog) {
      // jsdom does not implement the modal dialog lifecycle.
      Object.defineProperties(dialogPrototype, {
        showModal: {
          configurable: true,
          value: function (this: HTMLDialogElement) {
            this.open = true;
          },
        },
        close: {
          configurable: true,
          value: function (this: HTMLDialogElement) {
            this.open = false;
          },
        },
      });
    }
  });

  afterAll(() => {
    if (!nativeDialog) {
      Reflect.deleteProperty(dialogPrototype, 'showModal');
      Reflect.deleteProperty(dialogPrototype, 'close');
    }
  });

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [SessionLockComponent] }).compileComponents();
    TestBed.inject(I18nService).language.set('es');
    fixture = TestBed.createComponent(SessionLockComponent);
    fixture.componentRef.setInput('remainingSeconds', 301);
    fixture.componentRef.setInput('pending', false);
    fixture.componentRef.setInput('problem', null);
    show('active');
    dialog = (fixture.nativeElement as HTMLElement).querySelector('dialog')!;
  });

  afterEach(() => {
    fixture.destroy();
    localStorage.removeItem('catworld.language');
  });

  function show(state: 'active' | 'warning' | 'locked'): void {
    fixture.componentRef.setInput('state', state);
    fixture.detectChanges();
  }

  function submit(): void {
    const form = dialog.querySelector('form')!;
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  }

  it('moves from the warning to the same modal lock and suspends the editor keyboard', () => {
    expect(dialog.open).toBe(false);
    show('warning');
    expect(dialog.open).toBe(true);
    expect(document.activeElement).toBe(dialog.querySelector('h2'));
    expect(dialog.querySelector('[role="timer"]')?.textContent).toBe('5:01');

    const underlyingEditor = vi.fn();
    document.addEventListener('keydown', underlyingEditor, { once: true });
    const escape = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Escape' });
    dialog.querySelector('h2')!.dispatchEvent(escape);
    document.removeEventListener('keydown', underlyingEditor);
    expect(escape.defaultPrevented).toBe(true);
    expect(underlyingEditor).not.toHaveBeenCalled();

    show('locked');
    expect(dialog.open).toBe(true);
    expect(document.activeElement).toBe(dialog.querySelector('h2'));
    const cancel = new Event('cancel', { cancelable: true });
    dialog.dispatchEvent(cancel);
    expect(cancel.defaultPrevented).toBe(true);
    show('active');
    expect(dialog.open).toBe(false);
  });

  it('continues only when requested and keeps the warning usable after a failed renewal', () => {
    const keepWorking = vi.fn();
    fixture.componentInstance.continueWorking.subscribe(keepWorking);
    show('warning');
    const button = dialog.querySelector('button')!;
    expect(button.textContent?.trim()).toBe('Seguir trabajando');
    expect(keepWorking).not.toHaveBeenCalled();
    button.click();
    fixture.componentRef.setInput('pending', true);
    fixture.detectChanges();
    button.click();
    expect(keepWorking).toHaveBeenCalledTimes(1);

    fixture.componentRef.setInput('pending', false);
    fixture.componentRef.setInput('problem', 'unavailable');
    fixture.detectChanges();
    expect(dialog.querySelector('[role="alert"]')?.textContent).toContain('Volvé a intentarlo');
    button.click();
    expect(keepWorking).toHaveBeenCalledTimes(2);
  });

  it('clears credentials after submission and discard, and focuses the field for a retry', () => {
    TestBed.inject(I18nService).language.set('en');
    const unlock = vi.fn();
    const signOut = vi.fn();
    fixture.componentInstance.unlock.subscribe(unlock);
    fixture.componentInstance.signOut.subscribe(signOut);
    show('locked');
    const field = dialog.querySelector('input')!;
    expect(dialog.textContent).toContain('Your work is kept only in this tab.');

    submit();
    fixture.detectChanges();
    expect(unlock).not.toHaveBeenCalled();
    expect(dialog.querySelector('[role="alert"]')?.textContent).toContain('Enter your password.');

    field.value = ' sample password ';
    dialog.querySelector<HTMLButtonElement>('button[type="submit"]')!.focus();
    submit();
    expect(unlock).toHaveBeenCalledExactlyOnceWith(' sample password ');
    expect(field.value).toBe('');
    fixture.componentRef.setInput('pending', true);
    fixture.detectChanges();
    expect(field.readOnly).toBe(true);

    fixture.componentRef.setInput('pending', false);
    fixture.componentRef.setInput('problem', 'invalid');
    fixture.detectChanges();
    expect(document.activeElement).toBe(field);
    expect(field.getAttribute('aria-invalid')).toBe('true');

    field.value = 'another attempt';
    expect(dialog.querySelector('footer')?.textContent).toContain('discard any unsaved changes');
    dialog.querySelector<HTMLButtonElement>('footer button')!.click();
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(field.value).toBe('');
  });
});
