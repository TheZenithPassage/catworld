import { HttpClient } from '@angular/common/http';
import {
  Component,
  DestroyRef,
  afterEveryRender,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog, MatDialogState } from '@angular/material/dialog';
import { NavigationError, Router, Scroll } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthSessionService } from '../../core/auth/auth-session.service';
import { I18nService } from '../../core/i18n/i18n.service';
import type { Exercise, Instruction, LessonContext, Target } from '../../core/practice/lesson';
import { PracticeAccess, JourneyStart, SCENARIO_URL } from '../../core/practice/practice-access';
import { PracticeHistory, PracticeScope } from '../../core/practice/practice-history';
import { EntityDetailDialog } from '../entity-detail/entity-detail-dialog';
import { recoveryIndex, studyPath } from './practice-catalog';
import { PracticeCard, PracticeStage } from './practice-stage';
import { PracticeWelcome, WelcomeMode } from './practice-welcome';

function visible(name: string): HTMLElement | null {
  for (const node of document.querySelectorAll<HTMLElement>(
    '[data-practice="' + CSS.escape(name) + '"]',
  )) {
    if (node.getClientRects().length && getComputedStyle(node).visibility !== 'hidden') return node;
  }
  return null;
}

function resolveTarget(target: Target) {
  return typeof target === 'string' ? visible(target) : (target() ?? null);
}

const messages = {
  es: {
    next: 'Continuar',
    more: 'Para encontrar la próxima sección, abrí «Más».',
    navigate: (name: string) => 'Entrá en «' + name + '» desde el menú.',
    first:
      'Ya sabés cómo organizar las visitas en el calendario. Ahora vamos a preparar un presupuesto sin reservar un lugar todavía.',
    finish: 'Finalizar el tutorial',
    title: '¡Terminaste el tutorial!',
    summary:
      'Ya practicaste cómo organizar las reservas, preparar cada visita y llevar el control de lo que paga cada familia.',
    partial: 'Ya recorriste las tareas que siguen a la sección que elegiste.',
    help: 'Cuando necesites repasar algo, abrí Ayuda. Los signos de pregunta junto a los controles te explican para qué sirven. También podés ocultarlos desde ese menú.',
  },
  en: {
    next: 'Continue',
    more: 'Open “More” to find the next section.',
    navigate: (name: string) => 'Open “' + name + '” from the menu.',
    first:
      'You’ve seen how to organise visits in the calendar. Now let’s prepare a quote without reserving a place yet.',
    finish: 'Finish tutorial',
    title: 'You’ve finished the tutorial!',
    summary:
      'You’ve practised organising bookings, preparing for each stay and keeping track of payments from families.',
    partial: 'You’ve worked through the activities following your chosen section.',
    help: 'Open Help to practise again. The question marks beside controls explain what they do. You can also hide them from that menu.',
  },
};

@Component({
  selector: 'app-practice-journey',
  imports: [PracticeStage, PracticeWelcome],
  template: `
    @if (cover(); as mode) {
      <app-practice-welcome
        [mode]="mode"
        [fullTutorial]="start().scope === 'full'"
        [persistent]="history.persistent()"
        [nextSection]="nextSection()"
        (leave)="leave(mode)"
        (stay)="back()"
        (decline)="exit(false)"
        (resume)="mode === 'section' ? carryOn() : recover(false)"
        (restart)="restart()"
        (retry)="recover(false)"
      />
    } @else if (card(); as current) {
      <app-practice-stage [card]="current" (advance)="advance()" (leave)="leave(null)" />
    } @else {
      <app-practice-welcome mode="preparing" (leave)="leave(null)" />
    }
  `,
})
export class PracticeJourney {
  readonly start = input.required<JourneyStart>();
  protected readonly history = inject(PracticeHistory);
  private readonly access = inject(PracticeAccess);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthSessionService);
  private readonly dialogs = inject(MatDialog);
  private readonly http = inject(HttpClient);
  private readonly locale = inject(I18nService);
  private readonly accountId = this.auth.getAccountId()!;
  private readonly admin = this.auth.hasRole('ADMIN');
  private readonly language = this.locale.language();
  private readonly text = messages[this.language];
  private readonly lifetime = inject(DestroyRef);
  protected readonly card = signal<PracticeCard | null>(null);
  protected readonly cover = signal<WelcomeMode | null>(null);
  protected readonly nextSection = signal('');
  private readonly changes = new MutationObserver(() => this.refresh());
  private readonly listeners = new AbortController();
  private list: Exercise[] = [];
  private index = 0;
  private desk?: Record<string, string>;
  private continuing = false;
  private running = false;
  private exiting = false;
  private previous: WelcomeMode | null = null;
  private version = 0;
  private frame = 0;
  private missingTimer?: number;
  private instruction?: Instruction;
  private presented = false;
  private recovering = false;
  private displayed?: PracticeCard;
  private completeStep?: () => void;
  private previousRoutes: string[] = [];

  constructor() {
    const { signal } = this.listeners;
    for (const event of [
      'input',
      'change',
      'click',
      'keyup',
      'transitionend',
      'animationend',
      'toggle',
    ]) {
      document.addEventListener(event, this.refresh, { capture: true, signal });
    }
    window.addEventListener('resize', this.refresh, { signal });
    this.changes.observe(document.body, { subtree: true, childList: true });
    this.router.events.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (event instanceof NavigationError && !this.exiting) this.fail('error');
      // Route restoration can reset the page after Driver revealed its first
      // result. Correct only that handoff, never the operator's own scrolling.
      if (event instanceof Scroll && this.displayed?.context) {
        const card = this.displayed;
        queueMicrotask(() => {
          const target = card.target;
          if (this.displayed !== card || this.cover() || !target?.isConnected) return;
          const bounds = target.getBoundingClientRect();
          if (bounds.top < 0 || bounds.bottom > window.innerHeight) {
            target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          }
        });
      }
    });
    this.access.mutations.pipe(takeUntilDestroyed()).subscribe((result) => {
      const match = this.instruction?.saved;
      if (
        !this.presented ||
        !match ||
        this.exiting ||
        result.method !== match.method ||
        !match.path.test(result.path)
      )
        return;
      if (!match.accept || match.accept(result.body)) this.completeStep?.();
    });
    this.lifetime.onDestroy(() => {
      this.version++;
      this.listeners.abort();
      this.changes.disconnect();
      this.stopStep();
      cancelAnimationFrame(this.frame);
    });
    afterEveryRender(() => this.refresh());
    effect(() => {
      const start = this.start();
      if (this.access.interrupted() && !this.exiting) {
        this.fail('expired');
      } else if (!this.running && !this.exiting) {
        this.running = true;
        this.continuing = !!start.continuing;
        this.list = studyPath(this.admin, start.scope, this.continuing);
        this.index = recoveryIndex(this.list, start.date, start.saved);
        if (this.list.length && this.index === this.list.length) void this.exit(true);
        else void this.walk();
      }
    });
  }

  private scope(): PracticeScope {
    return this.start().scope;
  }
  private async scenario(scenario: string) {
    return firstValueFrom(
      this.http.post<Record<string, string>>(SCENARIO_URL, {
        scenario,
        referenceDate: this.start().date,
      }),
    );
  }

  private async walk() {
    const version = ++this.version;
    try {
      if (!this.list.length) return void this.exit(false);
      for (; this.index < this.list.length; this.index++) {
        if (version !== this.version) return;
        const task = this.list[this.index];
        const start = this.start();
        this.history.save(this.accountId, {
          scope: start.scope,
          episode: task.episode,
          pending: task.id,
          referenceDate: start.date,
          continuing: this.continuing,
        });
        // The introduction refers to the previous result. It needs no new records.
        // Keep the calendar visible while the next exercise is prepared.
        const fromCalendar =
          this.index === 0 &&
          task.section === 'quote' &&
          !task.optional &&
          !start.saved &&
          (start.scope === 'full' || start.scope === 'calendar');
        const introduction =
          fromCalendar &&
          this.explain({
            title: task.title[this.language],
            body: this.text.first,
            presentation: 'intro',
          });
        this.desk ??= await this.scenario('desk');
        if (version !== this.version) return;
        const records =
          task.scenario && task.scenario !== 'desk' ? await this.scenario(task.scenario) : {};
        if (version !== this.version) return;
        const ctx: LessonContext = {
          data: { ...this.desk, ...records },
          es: this.language === 'es',
          admin: this.admin,
          date: start.date,
          find: visible,
          url: () => this.router.url,
        };
        const url = task.route(ctx);
        if (introduction) await introduction;
        if (version !== this.version) return;
        await this.visit(task, url);
        if (version !== this.version) return;
        for (const step of task.steps(ctx)) {
          await this.explain(step);
          if (version !== this.version) return;
        }
      }
      if (version !== this.version) return;
      if (this.scope() === 'full' || this.continuing) {
        this.access.allow(['/calendar']);
        await this.router.navigateByUrl('/calendar', { replaceUrl: true });
        if (version !== this.version) return;
        await this.explain({
          title: this.text.title,
          body: (this.continuing ? this.text.partial : this.text.summary) + ' ' + this.text.help,
          action: this.text.finish,
          presentation: 'finish',
          gesture: { kind: 'wave' },
        });
        if (version === this.version) await this.exit(true);
      } else {
        const next = this.next();
        if (next) this.nextSection.set(next.title[this.language]);
        this.cover.set('section');
      }
    } catch {
      if (version === this.version) this.fail(this.access.interrupted() ? 'expired' : 'error');
    }
  }

  private next() {
    const all = studyPath(this.admin, 'full');
    const index = all.indexOf(this.list[this.list.length - 1]);
    return this.scope().startsWith('task:') || index < 0 ? undefined : all[index + 1];
  }

  carryOn() {
    const next = this.next();
    if (!next) return this.exit(true);
    this.continuing = true;
    this.list = studyPath(this.admin, this.scope(), true);
    this.index = this.list.indexOf(next);
    if (this.index < 0) return this.exit(true);
    this.cover.set(null);
    return this.walk();
  }

  private async visit(task: Exercise, url: string) {
    const path = url.split('?')[0];
    const current = () => this.router.url.split('?')[0];
    if (task.navigate && current() !== path && current() !== '/practice') {
      const dest = 'nav:' + path;
      const more = 'nav-more';
      const link = () => visible(dest);
      // The same route may move in or out of More as the window changes size.
      await this.explain(
        {
          title: task.title[this.language],
          body: this.text.navigate(link()?.getAttribute('aria-label') || task.title[this.language]),
          target: () => link() ?? visible(more),
          routes: [path],
          done: () => current() === path,
        },
        (step) => {
          const node = link();
          const label = node?.getAttribute('aria-label') || node?.textContent?.trim();
          return { ...step, body: label ? this.text.navigate(label) : this.text.more };
        },
      );
    }
    this.previousRoutes = [];
    this.access.allow([path]);
    if (this.router.url !== url && !(await this.router.navigateByUrl(url, { replaceUrl: true })))
      throw new Error('Practice navigation failed');
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  }

  private describe?: (step: Instruction) => Instruction;
  private setupDone = false;
  private explain(step: Instruction, describe?: (step: Instruction) => Instruction) {
    if (this.exiting || this.lifetime.destroyed) return Promise.reject();
    this.instruction = step;
    this.describe = describe;
    const paths = [this.router.url.split('?')[0], ...(step.routes ?? [])];
    this.access.allow([...this.previousRoutes, ...paths]);
    this.previousRoutes = step.routes ?? [];
    return new Promise<void>((resolve) => {
      this.completeStep = () => {
        this.stopStep();
        resolve();
      };
      if (step.presentation === 'intro' && !step.target && !this.cover()) this.render(step);
      else this.refresh();
    });
  }

  private stopStep() {
    this.presented = false;
    this.recovering = false;
    this.instruction = undefined;
    this.displayed = undefined;
    this.setupDone = false;
    this.completeStep = undefined;
    this.describe = undefined;
    window.clearTimeout(this.missingTimer);
    this.missingTimer = undefined;
  }

  private readonly refresh = () => {
    if (!this.instruction || this.frame || this.exiting || this.cover()) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      if (!this.instruction || this.exiting || this.cover()) return;
      try {
        this.render(this.instruction);
      } catch {
        this.fail('error');
      }
    });
  };

  private render(step: Instruction) {
    if (this.auth.idle.state() === 'locked') {
      window.clearTimeout(this.missingTimer);
      this.missingTimer = undefined;
      return;
    }
    const recovery = step.recovery;
    const recoveryTarget = recovery && resolveTarget(recovery.target);
    const recovering = recoveryTarget ? recovery : undefined;
    // Keep the focus on recovery until the retry returns. The normal controls
    // can still be in the DOM while the result they need is being calculated.
    if (!recovering && this.recovering && recovery?.pending && resolveTarget(recovery.pending))
      return;
    this.recovering = !!recovering;
    if (step.skipIf?.() || (!recovering && this.presented && step.done?.())) {
      this.completeStep?.();
      return;
    }
    if (!recovering && !this.setupDone) this.setupDone = step.setup?.() !== false;
    const target = recoveryTarget ?? (step.target ? resolveTarget(step.target) : null);
    if (!recovering && (!this.setupDone || (step.target && !target?.isConnected))) {
      if (step.optional && !step.done && !step.saved) {
        this.completeStep?.();
        return;
      }
      this.missingTimer ??= window.setTimeout(() => {
        this.missingTimer = undefined;
        if (!this.cover() && !this.exiting && step === this.instruction) this.fail('error');
      }, 10000);
      return;
    }
    window.clearTimeout(this.missingTimer);
    this.missingTimer = undefined;
    const copy: Instruction = recovering ?? this.describe?.(step) ?? step;
    const extraTargets =
      copy.extra?.map(resolveTarget).filter((node): node is HTMLElement => !!node?.isConnected) ??
      [];
    const old = this.displayed;
    if (
      old &&
      old.target === target &&
      old.body === copy.body &&
      old.extraTargets?.length === extraTargets.length &&
      extraTargets.every((node, i) => old.extraTargets![i] === node)
    )
      return;
    if (!recovering) this.presented = true;
    const interactive = !!(recovering || step.done || step.saved);
    const context = copy.context;
    this.displayed = {
      title: copy.title,
      body: copy.body,
      target,
      context: context && (() => context.map(resolveTarget)),
      extraTargets,
      interactive,
      // Only a displayed instruction establishes a new objective. A skipped
      // action or a route change inside this lesson never introduces one.
      objective: this.list[this.index]?.episode ?? 'finish',
      presentation: copy.presentation,
      gesture: copy.gesture,
      action: interactive ? undefined : (step.action ?? this.text.next),
    };
    this.card.set(this.displayed);
  }

  advance() {
    if (
      this.presented &&
      this.displayed?.action &&
      !this.instruction?.done &&
      !this.instruction?.saved &&
      !this.cover()
    )
      this.completeStep?.();
  }

  private fail(mode: WelcomeMode) {
    this.version++;
    this.stopStep();
    this.access.allow([]);
    this.cover.set(mode);
  }

  restart() {
    if (this.cover() === 'restart') return this.recover(true);
    this.previous = this.cover();
    this.cover.set('restart');
    return;
  }

  back() {
    this.cover.set(this.previous);
    if (!this.previous) this.refresh();
  }

  leave(mode: WelcomeMode | null) {
    if (mode === 'exit' || mode === 'section') return this.exit(mode === 'section');
    this.previous = mode;
    this.cover.set('exit');
    return;
  }

  async recover(restart: boolean) {
    await this.exit(false, restart);
  }

  async exit(completed: boolean, restart?: boolean) {
    if (this.exiting) return;
    this.exiting = true;
    this.version++;
    this.stopStep();
    await this.closePracticeDialogs();
    if (this.lifetime.destroyed || this.auth.getAccountId() !== this.accountId) return;
    if (!(await this.access.returnToLanding())) {
      this.exiting = false;
      this.fail('error');
      return;
    }
    if (this.lifetime.destroyed || this.auth.getAccountId() !== this.accountId) return;
    if (completed) this.history.complete(this.accountId, this.scope());
    else this.history.pause(this.accountId);
    await this.access.release(this.accountId);
    if (this.lifetime.destroyed || this.auth.getAccountId() !== this.accountId) return;
    if (restart !== undefined) this.access.retryPractice(this.scope(), restart);
    else this.access.finish(completed && !this.access.replay);
  }

  private async closePracticeDialogs(): Promise<void> {
    await Promise.all(
      this.dialogs.openDialogs
        .filter(
          ({ componentInstance }) =>
            !(componentInstance instanceof EntityDetailDialog) ||
            componentInstance.openedInPractice,
        )
        .map((ref) => {
          const closed = firstValueFrom(ref.afterClosed(), { defaultValue: undefined });
          if (ref.getState() === MatDialogState.OPEN) {
            if (ref.componentInstance instanceof EntityDetailDialog)
              ref.componentInstance.closeImmediately();
            else ref.close();
          }
          return closed;
        }),
    );
  }
}
