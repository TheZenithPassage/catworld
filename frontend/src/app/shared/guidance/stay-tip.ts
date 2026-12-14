import { Component, ElementRef, afterNextRender, computed, inject, input } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { MatButton } from '@angular/material/button';
import { AuthSessionService } from '../../core/auth/auth-session.service';
import { StayGuide, StayStep } from '../../core/creation-flow/stay-guide';
import { Guidance } from './guidance';

@Component({
  selector: 'app-stay-tip',
  imports: [MatButton],
  template: `
    @if (guide.step()) {
      <aside tabindex="-1" aria-live="polite">
        @if (related(); as record) {
          <p>{{ copy()[record] }}</p>
          <p>{{ copy().savingRelated }}</p>
        } @else {
          <h3>{{ message().title }}</h3>
          <p>{{ message().body }}</p>
          @if (guide.step() === 'owner') {
            <p>{{ demo ? copy().demo : copy().real }} {{ copy().savingRelated }}</p>
          }
        }
        <div>
          <button mat-button type="button" (click)="guide.finish()">{{ copy().exit }}</button>
          @if (previous(); as prior) {
            <button mat-button type="button" (click)="guide.step.set(prior)">
              {{ help().back }}
            </button>
          }
          @if (next(); as following) {
            <button
              mat-stroked-button
              type="button"
              [disabled]="!ready()"
              (click)="guide.step.set(following)"
            >
              {{ help().next }}
            </button>
          }
        </div>
      </aside>
    } @else if (related() && fromStay) {
      <p>{{ copy().savingRelated }}</p>
    }
  `,
  styles: `
    :host {
      grid-column: 1/-1;
    }
    :host(:empty) {
      display: none;
    }
    aside {
      color: var(--color-text);
      border: 1px solid var(--color-border-strong);
      border-inline-start: 4px solid var(--color-primary);
      border-radius: var(--radius-md);
      background: var(--color-surface-alt);
      padding: 0.9rem;
      scroll-margin-block: 1rem;
    }
    h3 {
      margin: 0 0 0.35rem;
      font: 600 1.15rem/1.2 var(--font-display, Georgia);
      color: var(--color-text-heading);
    }
    p {
      margin: 0 0 0.45rem;
      line-height: 1.45;
    }
    div {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.4rem;
    }
    button {
      padding-inline: 0.55rem;
      min-width: 0;
    }
    button:first-child {
      margin-inline-end: auto;
    }
    aside:focus {
      outline: none;
    }
  `,
})
export class StayTip {
  private readonly params = inject(ActivatedRoute).snapshot.queryParamMap;
  readonly fromStay =
    this.params.get('returnTo') === '/stays/new' || this.params.get('catReturnTo') === '/stays/new';
  readonly guide = inject(StayGuide);
  readonly help = inject(Guidance).text;
  readonly copy = this.guide.text;
  readonly demo = !!inject(AuthSessionService).authenticated?.()?.demoGeneration;
  readonly next = input<StayStep>();
  readonly previous = input<StayStep>();
  readonly ready = input(true);
  readonly related = input<'newCat' | 'newOwner'>();
  readonly pricing = input(false);
  readonly message = computed(() => {
    const step = this.guide.step();
    if (!step || step === 'save') return { title: this.copy().save, body: this.copy().review };
    return this.help().topics[step === 'price' && this.pricing() ? 'agreement' : step];
  });
  constructor() {
    const host = inject(ElementRef<HTMLElement>).nativeElement;
    afterNextRender(() => {
      const tip = host.querySelector('aside');
      if (!tip || document.activeElement?.matches('input, textarea, select')) return;
      tip.scrollIntoView?.({ block: 'start', behavior: 'instant' });
      tip.focus({ preventScroll: true });
    });
  }
}
