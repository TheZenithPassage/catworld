import {
  afterRenderEffect,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatMenu, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import { MatDialog } from '@angular/material/dialog';
import { AuthSessionService } from '../../core/auth/auth-session.service';
import { Guidance, HelpPreferences, Welcome } from './guidance';
import { HelpTopic } from './guidance.translations';

@Component({
  selector: 'app-section-help',
  imports: [MatButton, MatMenu, MatMenuItem, MatMenuTrigger],
  template: ` <button
      #origin
      mat-stroked-button
      type="button"
      class="help-entry"
      [matMenuTriggerFor]="options"
      (menuOpened)="refreshPreference()"
    >
      <span matButtonIcon class="help-symbol" aria-hidden="true">?</span>{{ copy().help }}
    </button>
    <mat-menu #options="matMenu">
      @if (welcome(); as greeting) {
        <button mat-menu-item type="button" (click)="start('welcome')">{{ greeting.menu }}</button>
      }
      @if (intro().length) {
        <button mat-menu-item type="button" (click)="start('tour')">
          {{ manualTour() ?? welcome()?.start ?? copy().intro }}
        </button>
      }
      @if (!manualTour() || intro().length > 1) {
        <button mat-menu-item type="button" (click)="start('markers')">{{ copy().points }}</button>
      }
      @if (taskLabel()) {
        <button mat-menu-item type="button" (click)="task.emit()">{{ taskLabel() }}</button>
      }
      @if (user()) {
        <button mat-menu-item type="button" (click)="suppress(!disabled())">
          {{ disabled() ? copy().enable : copy().disable }}
        </button>
      }
    </mat-menu>`,
  styles: `
    :host {
      display: inline-flex;
      vertical-align: middle;
    }
    .help-symbol {
      margin-inline-end: 0.4rem;
      display: grid;
      place-items: center;
      width: 1.1rem;
      height: 1.1rem;
      border-radius: 50%;
      border: 1.5px solid currentColor;
    }
  `,
})
export class SectionHelp {
  readonly section = input.required<string>();
  readonly intro = input<readonly HelpTopic[]>([]);
  readonly welcome = input<Welcome>();
  readonly manualTour = input<string>();
  readonly ready = input(true);
  readonly taskLabel = input<string>();
  readonly task = output<void>();
  private readonly origin = viewChild.required('origin', { read: ElementRef<HTMLButtonElement> });
  private readonly guidance = inject(Guidance);
  private readonly preferences = inject(HelpPreferences);
  private readonly auth = inject(AuthSessionService);
  private readonly dialog = inject(MatDialog, { optional: true });
  readonly copy = this.guidance.text;
  readonly disabled = signal(false);
  private opened = false;

  constructor() {
    afterRenderEffect(() => {
      const username = this.user();
      if (
        this.opened ||
        !username ||
        !!this.manualTour() ||
        !this.ready() ||
        !this.intro().length ||
        this.dialog?.openDialogs?.length
      )
        return;
      this.opened = true;
      if (this.preferences.firstVisit(username, this.section()))
        this.start(this.welcome() ? 'welcome' : 'tour', true);
    });
    const host = inject(ElementRef<HTMLElement>).nativeElement;
    inject(DestroyRef).onDestroy(() => {
      if (host.contains(this.guidance.presentation()?.origin ?? null)) this.guidance.close(false);
    });
  }

  user(): string {
    return this.auth.authenticated?.()?.username ?? '';
  }
  refreshPreference(): void {
    this.disabled.set(this.preferences.disabled(this.user()));
  }
  suppress(disabled: boolean): void {
    this.preferences.setDisabled(this.user(), disabled);
    this.refreshPreference();
  }
  start(mode: 'welcome' | 'tour' | 'markers', automatic = false): void {
    this.opened = true;
    const label = this.taskLabel();
    this.guidance.begin(
      {
        origin: this.origin().nativeElement,
        topics: this.intro(),
        welcome: this.welcome(),
        automatic,
        disable: (value) => this.suppress(value),
        task: label ? { label, start: () => this.task.emit() } : undefined,
      },
      mode,
    );
  }
}
