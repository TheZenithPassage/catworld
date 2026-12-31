import { Location } from '@angular/common';
import { DestroyRef, effect, inject, Injectable } from '@angular/core';
import { NavigationStart, Router } from '@angular/router';
import { filter } from 'rxjs';

import type { StayQuoteDraft } from '../../features/stays/models/stay-quote.model';
import { AuthSessionService } from '../auth/auth-session.service';
import {
  CatCreationDraft,
  CREATION_FLOW_QUERY_PARAM,
  CreationFlowFrames,
  CreationFlowHop,
  CreationFlowId,
  CreationFlowRoot,
  StayCreationDraft,
} from './creation-flow.models';

const STAY_QUOTE_PATH = '/stays/quote';
const STAY_BOOKING_PATH = '/stays/new';
const STAY_QUOTE_HISTORY_KEY = 'stayQuoteFlowId';

interface StayQuoteOrigin {
  url: string;
  draft: StayQuoteDraft;
  showBreakdown: boolean;
}

interface ActiveCreationFlow {
  id: CreationFlowId;
  root: CreationFlowRoot;
  session: ReturnType<AuthSessionService['authenticated']>;
  frames: Partial<CreationFlowFrames>;
  expectedHop: CreationFlowHop | null;
  arrivedAt: string | null;
  quoteOrigin?: StayQuoteOrigin;
}

@Injectable({ providedIn: 'root' })
export class CreationFlowService {
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly authSession = inject(AuthSessionService);
  private readonly destroyRef = inject(DestroyRef);
  private activeFlow: ActiveCreationFlow | null = null;

  constructor() {
    const subscription = this.router.events
      .pipe(filter((event): event is NavigationStart => event instanceof NavigationStart))
      .subscribe((event) => this.handleNavigation(event));
    this.destroyRef.onDestroy(() => subscription.unsubscribe());

    effect(() => {
      const session = this.authSession.authenticated();
      if (this.activeFlow && this.activeFlow.session !== session) this.clear();
    });
  }

  start(root: CreationFlowRoot): CreationFlowId {
    return this.startFlow(root).id;
  }

  startStayFromQuote(draft: StayQuoteDraft, showBreakdown: boolean): CreationFlowId {
    const url = this.router.url;
    const flow = this.startFlow('stay', { url, draft, showBreakdown });
    const state = this.location.getState() as Record<string, unknown> | null;
    // History retains the identity of this entry while the authenticated draft stays in memory.
    this.location.replaceState(url, '', { ...state, [STAY_QUOTE_HISTORY_KEY]: flow.id });
    return flow.id;
  }

  returnToStayQuote(flowId: string | null): boolean {
    const flow = this.currentFlow;
    if (!flow?.quoteOrigin || flow.id !== flowId) return false;
    this.expectHop(flow.id, STAY_BOOKING_PATH, STAY_QUOTE_PATH);
    void this.router.navigateByUrl(flow.quoteOrigin.url, { replaceUrl: true });
    return true;
  }

  consumeStayQuote(): StayQuoteOrigin | null {
    const flow = this.currentFlow;
    if (flow?.arrivedAt !== STAY_QUOTE_PATH || !flow.quoteOrigin) return null;
    this.clear(flow.id);
    return flow.quoteOrigin;
  }

  has(flowId: string | null): flowId is CreationFlowId {
    return flowId !== null && this.currentFlow?.id === flowId;
  }

  root(flowId: string): CreationFlowRoot | null {
    const flow = this.currentFlow;
    return flow?.id === flowId ? flow.root : null;
  }

  captureCat(flowId: CreationFlowId, draft: CatCreationDraft): boolean {
    return this.capture(flowId, 'cat', draft);
  }

  captureStay(flowId: CreationFlowId, draft: StayCreationDraft): boolean {
    return this.capture(flowId, 'stay', { ...draft, catIds: [...draft.catIds] });
  }

  consumeCat(flowId: string, at = '/cats/new'): CatCreationDraft | null {
    return this.consume(flowId, 'cat', at);
  }

  consumeStay(flowId: string, at = STAY_BOOKING_PATH): StayCreationDraft | null {
    const draft = this.consume(flowId, 'stay', at);
    return draft ? { ...draft, catIds: [...draft.catIds] } : null;
  }

  expectHop(flowId: CreationFlowId, from: string, to: string): boolean {
    const flow = this.currentFlow;
    if (flow?.id !== flowId) return false;
    flow.expectedHop = { from, to };
    flow.arrivedAt = null;
    return true;
  }

  clear(flowId?: string): void {
    if (flowId === undefined || this.activeFlow?.id === flowId) this.activeFlow = null;
  }

  // The visible editor can be parked by the router. Its parent drafts live here
  // and must stay apart from any other creation flow opened in the meantime.
  suspend(): () => void {
    const saved = this.currentFlow;
    this.clear();
    return () => {
      if (saved && saved.session === this.authSession.authenticated()) this.activeFlow = saved;
    };
  }

  private startFlow(root: CreationFlowRoot, quoteOrigin?: StayQuoteOrigin): ActiveCreationFlow {
    const flow: ActiveCreationFlow = {
      id: this.createId(),
      root,
      session: this.authSession.authenticated(),
      frames: {},
      expectedHop: null,
      arrivedAt: null,
      quoteOrigin,
    };
    this.activeFlow = flow;
    return flow;
  }

  private capture<K extends keyof CreationFlowFrames>(
    flowId: CreationFlowId,
    kind: K,
    draft: CreationFlowFrames[K],
  ): boolean {
    const flow = this.currentFlow;
    if (flow?.id !== flowId) return false;
    flow.frames[kind] = draft;
    return true;
  }

  private consume<K extends keyof CreationFlowFrames>(
    flowId: string,
    kind: K,
    at: string,
  ): CreationFlowFrames[K] | null {
    const flow = this.currentFlow;
    if (flow?.id !== flowId || flow.arrivedAt !== at) return null;
    const draft = flow.frames[kind] as CreationFlowFrames[K] | undefined;
    if (!draft) return null;
    delete flow.frames[kind];
    flow.arrivedAt = null;
    return draft;
  }

  private handleNavigation(event: NavigationStart): void {
    const flow = this.currentFlow;
    // NavigationStart precedes the guard that keeps a locked editor in place.
    if (!flow || this.authSession.idle.locked()) return;
    if (this.isQuoteReturn(flow, event)) {
      flow.expectedHop = null;
      flow.arrivedAt = STAY_QUOTE_PATH;
      return;
    }

    const tree = this.router.parseUrl(event.url);
    const flowId = tree.queryParams[CREATION_FLOW_QUERY_PARAM];
    const path = `/${tree.root.children['primary']?.segments.map((segment) => segment.path).join('/') ?? ''}`;
    const expectedHop = event.navigationTrigger === 'imperative' && flow.expectedHop?.to === path;
    const returningToBooking =
      event.navigationTrigger === 'popstate' &&
      path === STAY_BOOKING_PATH &&
      flow.quoteOrigin &&
      flow.frames.stay;
    if (flowId !== flow.id || (!expectedHop && !returningToBooking)) {
      this.clear();
      return;
    }

    flow.expectedHop = null;
    flow.arrivedAt = path;
  }

  private isQuoteReturn(flow: ActiveCreationFlow, event: NavigationStart): boolean {
    if (event.url !== flow.quoteOrigin?.url) return false;
    return (
      (event.navigationTrigger === 'popstate' &&
        event.restoredState?.[STAY_QUOTE_HISTORY_KEY] === flow.id) ||
      (event.navigationTrigger === 'imperative' && flow.expectedHop?.to === STAY_QUOTE_PATH)
    );
  }

  private get currentFlow(): ActiveCreationFlow | null {
    return this.activeFlow?.session === this.authSession.authenticated() ? this.activeFlow : null;
  }

  private createId(): CreationFlowId {
    const value = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
    return value as CreationFlowId;
  }
}
