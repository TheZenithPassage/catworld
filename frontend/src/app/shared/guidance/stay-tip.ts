import { Component, computed, inject, input, output } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { AuthSessionService } from '../../core/auth/auth-session.service';
import { StayGuide } from '../../core/creation-flow/stay-guide';
import { Guidance } from './guidance';
import { TaskGuide } from './task-guide';

@Component({
  selector: 'app-stay-tip',
  imports: [TaskGuide],
  styles: [':host { display: contents; }'],
  template: `
    @if (related() && fromStay) {
      <p>{{ copy().savingRelated }}</p>
    }
    @if (guide.step(); as step) {
      <app-task-guide
        [area]="area()"
        [step]="related() ?? step"
        [title]="message().title"
        [body]="message().body"
        [note]="!related() && step === 'owner' ? copy().savingRelated : undefined"
        [exitLabel]="copy().exit"
        [index]="related() ? 0 : guide.index()"
        [count]="related() ? 1 : guide.steps.length"
        (move)="move.emit($event)"
        (exit)="guide.finish()"
      />
    }
  `,
})
export class StayTip {
  private readonly params = inject(ActivatedRoute).snapshot.queryParamMap;
  readonly fromStay =
    this.params.get('returnTo') === '/stays/new' || this.params.get('catReturnTo') === '/stays/new';
  readonly guide = inject(StayGuide);
  private readonly help = inject(Guidance).text;
  readonly copy = this.guide.text;
  private readonly demo = !!inject(AuthSessionService).authenticated?.()?.demoGeneration;
  readonly area = input.required<HTMLElement>();
  readonly related = input<'newCat' | 'newOwner'>();
  readonly pricing = input(false);
  readonly move = output<-1 | 1>();
  readonly message = computed(() => {
    const related = this.related();
    if (related) return { title: this.help().accompany, body: this.copy()[related] };
    const step = this.guide.step();
    if (!step || step === 'save') return { title: this.copy().save, body: this.copy().review };
    const topic = this.help().topics[step === 'price' && this.pricing() ? 'agreement' : step];
    if (step === 'owner')
      return {
        title: topic.title,
        body: topic.body + ' ' + (this.demo ? this.copy().demo : this.copy().real),
      };
    return topic;
  });
}
