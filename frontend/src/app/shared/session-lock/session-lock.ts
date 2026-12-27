import {
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { MatButton } from '@angular/material/button';

import { I18nService } from '../../core/i18n/i18n.service';
import { PasswordRetryNotice } from '../forms/password-retry-notice';
import { PasswordVisibility } from '../forms/password-visibility';

@Component({
  selector: 'app-session-lock',
  imports: [MatButton, PasswordRetryNotice, PasswordVisibility],
  host: { '[attr.data-state]': 'state()' },
  templateUrl: './session-lock.html',
  styleUrl: './session-lock.scss',
})
export class SessionLockComponent {
  readonly state = input.required<'active' | 'warning' | 'locked'>();
  readonly remainingSeconds = input.required<number>();
  readonly pending = input.required<boolean>();
  readonly problem = input.required<'invalid' | 'unavailable' | null>();
  readonly passwordRetrySeconds = input(0);

  readonly continueWorking = output<void>();
  readonly unlock = output<string>();
  readonly signOut = output<void>();

  private readonly i18n = inject(I18nService);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly heading = viewChild<ElementRef<HTMLHeadingElement>>('heading');
  private readonly passwordField = viewChild<ElementRef<HTMLInputElement>>('passwordField');

  protected readonly text = computed(() => this.i18n.text().auth.sessionLock);
  protected readonly login = computed(() => this.i18n.text().auth.login);
  protected readonly missingPassword = signal(false);
  protected readonly submittedAction = signal<'unlock' | 'signOut' | null>(null);
  protected readonly remaining = computed(() => {
    const seconds = Math.max(0, Math.ceil(this.remainingSeconds()));
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  });
  protected readonly errorMessage = computed(() => {
    if (this.pending()) return null;
    if (this.missingPassword()) return this.login().errors.passwordRequired;
    const problem = this.problem();
    return problem ? this.text()[problem] : null;
  });

  constructor() {
    afterRenderEffect({
      write: () => {
        const dialog = this.dialog().nativeElement;
        if (this.state() === 'active') {
          if (dialog.open) dialog.close();
          this.missingPassword.set(false);
          this.submittedAction.set(null);
          return;
        }
        if (!dialog.open) dialog.showModal();
        dialog.scrollTop = 0;
        this.heading()?.nativeElement.focus({ preventScroll: true });
      },
    });
    afterRenderEffect({
      write: () => {
        const problem = this.problem();
        if (
          this.state() !== 'locked' ||
          this.pending() ||
          (!problem && !this.passwordRetrySeconds()) ||
          this.submittedAction() !== 'unlock'
        ) {
          return;
        }
        this.submittedAction.set(null);
        const password = this.passwordField()?.nativeElement;
        password?.focus();
        password?.form?.scrollIntoView?.({ block: 'nearest' });
      },
    });
  }

  protected keepWorking(): void {
    if (!this.pending()) this.continueWorking.emit();
  }

  protected submitPassword(event: Event, field: HTMLInputElement): void {
    event.preventDefault();
    event.stopPropagation();
    if (this.pending() || this.passwordRetrySeconds()) return;
    const password = field.value;
    if (!password) {
      this.missingPassword.set(true);
      field.focus();
      return;
    }
    field.value = '';
    this.missingPassword.set(false);
    this.submittedAction.set('unlock');
    this.unlock.emit(password);
  }

  protected discard(field: HTMLInputElement): void {
    if (this.pending()) return;
    field.value = '';
    this.missingPassword.set(false);
    this.submittedAction.set('signOut');
    this.signOut.emit();
  }

  protected containKey(event: KeyboardEvent): void {
    event.stopPropagation();
    if (event.key === 'Escape') event.preventDefault();
  }
}
