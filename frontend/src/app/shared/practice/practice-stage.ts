import { DOCUMENT } from '@angular/common';
import {
  Component,
  DestroyRef,
  NgZone,
  ViewEncapsulation,
  afterRenderEffect,
  inject,
  input,
  output,
} from '@angular/core';
import { driver, type Popover, type PopoverDOM } from 'driver.js';
import { I18nService } from '../../core/i18n/i18n.service';
import { avoidContext, showContext, visibleContext } from './practice-context';
import { practiceMotion } from './practice-motion';

export interface PracticeCard {
  title?: string;
  body: string;
  target?: HTMLElement | null;
  interactive?: boolean;
  action?: string;
  animation?: 'success' | 'intro' | 'panorama' | 'finish';
  onHighlighted?: () => void;
  keepVisible?: () => HTMLElement[];
  /** Resolve the supporting evidence again after scrolling or a layout change. */
  context?: () => (HTMLElement | null | undefined)[];
  extraTargets?: HTMLElement[];
  /** A linked editor may need only the part of the task that belongs to its field. */
  fieldHints?: Readonly<Record<string, string>>;
}

export const practiceChrome = {
  es: { label: 'Modo práctica', leave: 'Salir de la práctica' },
  en: { label: 'Practice mode', leave: 'Leave practice' },
};

export const practiceFrame = { stagePadding: 4, stageRadius: 12 };

const dialogContainer = 'mat-dialog-container, cdk-dialog-container';
const cdkDialog = '.cdk-overlay-popover:has(' + dialogContainer + ')';
const svgNamespace = 'http://www.w3.org/2000/svg';
const cutoutId = 'practice-stage-cutout';

@Component({
  selector: 'app-practice-stage',
  template: '',
  styleUrls: ['./driver.scss', './practice-stage.scss'],
  // Driver creates the overlay and popover outside the component host.
  encapsulation: ViewEncapsulation.None,
})
export class PracticeStage {
  readonly card = input.required<PracticeCard>();
  readonly advance = output<void>();
  readonly leave = output<void>();

  private readonly document = inject(DOCUMENT);
  private readonly window = this.document.defaultView!;
  private readonly zone = inject(NgZone);
  private readonly i18n = inject(I18nService);
  private readonly motion = this.window.matchMedia('(prefers-reduced-motion: reduce)');
  private readonly topLayer = this.document.createElement('div');
  private readonly listeners = new AbortController();
  private readonly panelChanges = new MutationObserver(() => this.refresh());
  private readonly surfaceSize =
    typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => this.refresh());
  private observed: Element[] = [];
  private readingArea?: HTMLElement;
  private readonly spotlight = driver({
    allowClose: false,
    allowScroll: true,
    allowKeyboardControl: false,
    overlayClickBehavior: 'none',
    overlayColor: 'var(--practice-overlay-fill, rgb(25 13 24 / 68%))',
    overlayOpacity: 1,
    duration: practiceMotion.spotlight,
    ...practiceFrame,
    popoverOffset: 12,
    focus: 'none',
    scrollIntoView: { block: 'nearest', inline: 'nearest' },
    onPopoverRender: (popover) => this.renderChrome(popover),
    onPopoverPositioned: (popover) => this.position(popover),
  });
  private step?: PracticeCard;
  private popover?: PopoverDOM;
  private target: HTMLElement | null = null;
  private dialogLayer: Element | null = null;
  private raisedCard?: HTMLElement;
  private changingLayer = false;
  private highlighted?: () => void;
  private previewTimer?: number;
  private text = practiceChrome.es;

  constructor() {
    afterRenderEffect(() => {
      const step = this.card();
      const text = practiceChrome[this.i18n.language()];
      this.zone.runOutsideAngular(() => this.show(step, text));
    });
    inject(DestroyRef).onDestroy(() => {
      this.listeners.abort();
      this.panelChanges.disconnect();
      this.surfaceSize?.disconnect();
      this.reserveReadingSpace();
      this.window.clearTimeout(this.previewTimer);
      this.spotlight.destroy();
      this.topLayer.remove();
      this.document.body.classList.remove(
        'practice-stage-active',
        'practice-stage-raised',
        'practice-stage-between',
      );
    });
  }

  private show(step: PracticeCard, text: typeof practiceChrome.es): void {
    this.window.clearTimeout(this.previewTimer);
    this.previewTimer = undefined;
    const element = step.animation !== 'finish' ? (step.target ?? null) : null;
    if (element && !element.isConnected) {
      this.suspend();
      return;
    }
    // A task can identify an input directly. Its visual picker belongs to the same field.
    const field = element?.closest<HTMLElement>('mat-form-field');
    const target = field?.querySelector('app-temporal-picker') ? field : element;
    const previous = this.step;
    const origin = this.target;
    const sameSurface =
      origin?.isConnected &&
      target &&
      origin.closest(dialogContainer) === target.closest(dialogContainer);
    const move =
      !previous ||
      this.target !== target ||
      !!previous.interactive !== !!step.interactive ||
      previous.animation !== step.animation;
    // Let the changed screen register before moving to an off-screen result.
    // The timer only moves the spotlight. It can never complete an instruction.
    if (
      previous?.interactive &&
      step.context &&
      sameSurface &&
      target &&
      target !== origin &&
      !this.motion.matches &&
      !this.inView(target)
    ) {
      this.previewTimer = this.window.setTimeout(() => {
        this.previewTimer = undefined;
        this.present(step, text, target, move, false);
      }, practiceMotion.resultPreview);
      return;
    }
    const glide = !!(
      sameSurface &&
      origin !== target &&
      this.inView(origin) &&
      this.inView(target)
    );
    this.present(step, text, target, move, glide);
  }

  private inView(element: HTMLElement): boolean {
    const rect = element.getBoundingClientRect();
    return (
      !!rect.width &&
      !!rect.height &&
      rect.right > 0 &&
      rect.left < this.window.innerWidth &&
      rect.top < this.window.innerHeight &&
      rect.bottom > 0
    );
  }

  private get readingResult() {
    return !!this.step?.context && !this.step.animation && !this.step.keepVisible;
  }

  private present(
    step: PracticeCard,
    text: typeof practiceChrome.es,
    target: HTMLElement | null,
    move: boolean,
    glide: boolean,
  ): void {
    if (target && !target.isConnected) return this.suspend();
    const previous = this.step;
    this.step = step;
    if (this.target !== target || previous?.extraTargets !== step.extraTargets) {
      this.panelChanges.disconnect();
      for (const root of [target, ...(step.extraTargets ?? [])]) {
        if (!root?.isConnected) continue;
        this.panelChanges.observe(root, {
          attributes: true,
          attributeFilter: ['aria-controls', 'aria-expanded'],
          subtree: true,
        });
      }
    }
    this.target = target;
    this.text = text;
    this.highlighted = step.onHighlighted;

    if (!previous) this.activate();
    const popover = this.popoverCopy(step);
    if (!move) {
      this.spotlight.updatePopover(popover);
      this.updateChrome();
      this.refresh();
      return;
    }

    const readingResult = this.readingResult;
    const bottomPadding =
      Number.parseFloat(
        this.window.getComputedStyle(this.document.documentElement).scrollPaddingBottom,
      ) || 0;
    const available = this.window.innerHeight - bottomPadding;
    const large =
      target && target.clientHeight >= (readingResult ? available : this.window.innerHeight / 2);
    if (large && !step.interactive) {
      const bounds = target.getBoundingClientRect();
      const scrollable = target.closest('mat-dialog-content')?.getBoundingClientRect();
      if (
        bounds.top >= (scrollable?.bottom ?? this.window.innerHeight) ||
        bounds.bottom <= (scrollable?.top ?? 0)
      ) {
        target.scrollIntoView({ block: 'start', inline: 'nearest' });
      }
    }
    // Transitions across surfaces have no shared origin. Driver must start at
    // the new element, never at the zero rectangle of a detached element.
    this.changingLayer = true;
    if (previous && !glide) this.suspend();
    this.reserveReadingSpace();
    this.spotlight.setConfig({
      ...this.spotlight.getConfig(),
      animate: glide && !this.motion.matches,
      smoothScroll: !!step.context && !this.motion.matches,
    });
    this.spotlight.highlight({
      element: target ?? undefined,
      // A whole-surface explanation can already be in view even if its bottom
      // edge extends off screen. Scrolling to it would hide the page heading.
      scrollIntoView: step.interactive || !large ? { block: 'nearest', inline: 'nearest' } : false,
      disableActiveInteraction: !step.interactive,
      allowedElements: () => this.allowedElements(),
      onHighlighted: () => {
        // Driver can position the new popover synchronously, before its SVG
        // has caught up. Reveal both only after the current cutout is drawn.
        if (this.target !== target) return;
        this.changingLayer = false;
        this.raiseAboveDialog();
        this.refresh();
      },
      popover: {
        ...popover,
        // Prefer the space after the current controls so that earlier answers
        // remain visible. Driver flips when there is too little space below.
        side: step.interactive ? 'bottom' : 'top',
        align: 'center',
        onNextClick: () => this.zone.run(() => this.advance.emit()),
        onCloseClick: () => this.zone.run(() => this.leave.emit()),
      },
    });
    // Driver freezes an immediately enclosing scroll container, even with allowScroll.
    target?.parentElement?.classList.remove('driver-active-element-parent-no-scroll');
    if (
      target &&
      (step.interactive || (readingResult && !large)) &&
      !target.closest(dialogContainer)
    ) {
      if (target.getBoundingClientRect().bottom > available) {
        // On phones, the fixed navigation takes part of the layout viewport.
        target.scrollIntoView({
          block: 'end',
          inline: 'nearest',
          behavior: step.context && !this.motion.matches ? 'smooth' : 'instant',
        });
      }
    }
    this.raiseAboveDialog();
  }

  private activate(): void {
    this.document.body.classList.add('practice-stage-active');
    this.topLayer.className = 'practice-stage-layer';
    const { signal } = this.listeners;
    for (const type of ['pointerdown', 'click', 'auxclick', 'contextmenu']) {
      this.document.addEventListener(type, this.guardPointer, { capture: true, signal });
    }
    this.document.addEventListener('keydown', this.guardKey, { capture: true, signal });
    this.document.addEventListener('keydown', this.localTab, { signal });
    this.document.addEventListener('submit', this.guardSubmit, { capture: true, signal });
    this.document.addEventListener('focusin', this.guardFocus, { capture: true, signal });
    this.document.addEventListener('toggle', this.dialogToggled, { capture: true, signal });
    this.document.addEventListener('transitionend', this.refresh, { signal });
    this.document.addEventListener('animationend', this.refresh, { signal });
    this.document.addEventListener('transitioncancel', this.refresh, { signal });
    this.document.addEventListener('animationcancel', this.refresh, { signal });
    this.window.visualViewport?.addEventListener('resize', this.refresh, { signal });
    this.window.visualViewport?.addEventListener('scroll', this.refresh, { signal });
    this.motion.addEventListener(
      'change',
      () => {
        this.spotlight.setConfig({ ...this.spotlight.getConfig(), animate: !this.motion.matches });
      },
      { signal },
    );
  }

  private suspend(): void {
    this.document.body.classList.add('practice-stage-between');
  }

  private hasAnchor() {
    if (!this.target) return true;
    const box = this.target.getBoundingClientRect();
    return this.target.isConnected && box.width > 0 && box.height > 0;
  }

  private readonly refresh = () => {
    if (!this.hasAnchor()) return this.suspend();
    this.spotlight.refresh();
  };

  private readonly dialogToggled = (event: Event) => {
    if (event.target instanceof Element && event.target.matches('.cdk-overlay-popover')) {
      this.raiseAboveDialog();
      this.refresh();
    }
  };

  private popoverCopy(step: PracticeCard): Popover {
    return {
      title: this.escapeHtml(step.title ?? ''),
      description: this.escapeHtml(step.body),
      showButtons: step.action ? ['close', 'next'] : ['close'],
      nextBtnText: this.escapeHtml(step.action ?? ''),
      closeBtnLabel: this.text.leave,
      popoverClass: ['practice-stage-card', step.animation && 'practice-stage-' + step.animation]
        .filter(Boolean)
        .join(' '),
    };
  }

  private escapeHtml(value: string): string {
    const span = this.document.createElement('span');
    span.textContent = value;
    return span.innerHTML;
  }

  private renderChrome(popover: PopoverDOM): void {
    this.popover = popover;
    popover.wrapper.style.setProperty(
      '--practice-acknowledgement',
      practiceMotion.acknowledgement + 'ms',
    );
    const bar = this.document.createElement('div');
    bar.className = 'practice-stage-bar';
    const label = this.document.createElement('span');
    label.className = 'practice-stage-label';
    bar.append(label, popover.closeButton);
    popover.wrapper.prepend(bar);
    popover.wrapper.tabIndex = -1;
    popover.title.setAttribute('role', 'heading');
    popover.title.setAttribute('aria-level', '2');
    popover.closeButton.type = 'button';
    popover.nextButton.type = 'button';

    if (this.step?.animation === 'intro' || this.step?.animation === 'finish') {
      const mark = this.document.createElement('img');
      mark.src = 'catworld-mark.svg';
      mark.alt = '';
      mark.className = 'practice-stage-mark';
      popover.title.before(mark);
    }
    this.updateChrome();
    this.fitViewport(popover.wrapper);
  }

  private updateChrome(): void {
    const popover = this.popover;
    if (!popover) return;
    const summary = !!this.step?.keepVisible && !!this.step.action && !this.step.title;
    popover.wrapper.classList.toggle('practice-stage-summary', summary);
    if (summary && popover.description.parentElement === popover.wrapper) {
      // Reflow the summary without overriding Driver's control of popover visibility.
      const message = this.document.createElement('div');
      message.className = 'practice-stage-message';
      popover.description.before(message);
      message.append(popover.description, popover.footer);
    }
    popover.wrapper.querySelector('.practice-stage-label')!.textContent = this.text.label;
    popover.closeButton.textContent = this.text.leave;
    if (!this.step?.body) popover.description.textContent = '';
    if (this.step?.title) {
      popover.wrapper.setAttribute('aria-labelledby', popover.title.id);
      popover.wrapper.removeAttribute('aria-label');
    } else {
      popover.wrapper.removeAttribute('aria-labelledby');
      popover.wrapper.setAttribute('aria-label', this.text.label);
    }
  }

  private position(popover: PopoverDOM): void {
    if (popover !== this.popover) return;
    if (!this.hasAnchor()) return this.suspend();
    // Let a sliding panel or a scaling dialog settle before anchoring to
    // its contents. Animations inside the task do not delay the guide.
    const pane = this.target?.closest('.cdk-overlay-pane');
    const surface = this.target?.closest('.mat-mdc-dialog-surface');
    if (
      [pane, surface].some((node) =>
        node
          ?.getAnimations?.()
          .some(
            (animation) =>
              animation.playState === 'running' &&
              animation.effect?.getTiming().iterations !== Infinity,
          ),
      )
    )
      return this.suspend();
    if (!this.changingLayer) this.document.body.classList.remove('practice-stage-between');
    const { wrapper } = popover;
    this.raiseAboveDialog();
    const panel = this.linkedPanels()[0];
    // Allow an auxiliary dialog to present the current instruction in its own scroll area.
    const prompt = panel?.querySelector<HTMLElement>('[data-practice-instruction]');
    if (prompt) {
      const hint =
        this.step?.fieldHints?.[prompt.dataset['practiceInstruction'] ?? ''] ??
        this.step?.body ??
        '';
      if (prompt.textContent !== hint) prompt.textContent = hint;
    }
    // A centered dialog can move its controls as it loads, even when the
    // controls keep their size and reduced motion suppresses transitions.
    const dialog = this.target?.closest(dialogContainer);
    const context = (this.step?.context?.() ?? []).filter(
      (node): node is HTMLElement =>
        !!node?.isConnected &&
        node !== this.target &&
        (!dialog || node.closest(dialogContainer) === dialog),
    );
    const observed = [panel, dialog, ...context].filter((node): node is Element => !!node);
    if (
      observed.length !== this.observed.length ||
      observed.some((node, i) => node !== this.observed[i])
    ) {
      this.surfaceSize?.disconnect();
      for (const element of observed) this.surfaceSize?.observe(element);
      this.observed = observed;
    }
    wrapper.ariaDetailsElements = context;
    const position = this.fitViewport(wrapper, panel?.getBoundingClientRect());
    const { viewport, target, above, below, dock } = position;
    const regions = visibleContext(context, viewport);
    const path = this.document.querySelector<SVGPathElement>('.driver-overlay path');
    if (path) showContext(path, regions);
    const bounds = wrapper.getBoundingClientRect();
    const fitsAbove = above >= bounds.height + 22;
    let x = bounds.left;
    let y = bounds.top;
    if (!target) {
      x = viewport.left + (viewport.width - bounds.width) / 2;
      y = viewport.top + (viewport.height - bounds.height) / 2;
    } else if (
      this.step?.animation === 'panorama' ||
      (this.step?.keepVisible && fitsAbove) ||
      (this.step?.animation === 'intro' &&
        (fitsAbove || target.height < bounds.height || target.width < bounds.width * 1.5))
    ) {
      // On short or narrow screens the grid would disappear behind a centered card.
      x = target.left + (target.width - bounds.width) / 2;
      y = target.top - bounds.height - 14;
    } else if (dock) {
      x = target.left + (target.width - bounds.width) / 2;
      y = above > below ? viewport.top + above - bounds.height - 12 : viewport.bottom - below + 12;
    } else if (!this.step?.interactive && target.height > viewport.height / 2 && !fitsAbove) {
      // When the card must sit inside a large highlight, leave the result in
      // view. Read the current elements again if the page reflows.
      x = target.left + (target.width - bounds.width) / 2;
      y = target.top + (target.height - bounds.height) / 2;
      const results = this.step
        ?.keepVisible?.()
        .map((item) => item.getBoundingClientRect())
        .filter((rect) => rect.right > x && rect.left < x + bounds.width);
      if (results?.some((rect) => rect.bottom > y && rect.top < y + bounds.height)) {
        const before = Math.min(...results.map((rect) => rect.top)) - bounds.height - 14;
        const after = Math.max(...results.map((rect) => rect.bottom)) + 14;
        if (before >= viewport.top + 8) y = before;
        else if (after + bounds.height <= target.bottom - 8) y = after;
        else y = viewport.top + 8;
      }
    }
    const firstResult = context.find((element) => element.closest('mat-dialog-content'));
    const readingArea = firstResult?.closest<HTMLElement>('mat-dialog-content');
    const area = readingArea?.getBoundingClientRect();
    const headerAction = area && target && target.bottom <= area.top;
    const footerAction = area && target && target.top >= area.bottom;
    const pinned = !!(headerAction || footerAction) && !panel;
    if (pinned && readingArea && area) {
      // Dock below the readable rows when the action is in a fixed header.
      // A footer action already has the card directly above it.
      if (dock && headerAction) {
        y = viewport.bottom - bounds.height - 8;
        x = viewport.left + (viewport.width - bounds.width) / 2;
      }
      const entering = this.readingArea !== readingArea;
      this.reserveReadingSpace(readingArea, dock ? y : viewport.bottom);
      if (entering && firstResult) {
        const result = firstResult.getBoundingClientRect();
        const bottom = Math.min(area.bottom, dock ? y : viewport.bottom);
        const delta =
          Math.min(0, result.top - area.top - 8) ||
          Math.max(0, Math.min(result.bottom - bottom + 8, result.top - area.top - 8));
        if (delta)
          readingArea.scrollBy({
            top: delta,
            behavior: this.motion.matches ? 'instant' : 'smooth',
          });
      }
    } else {
      this.reserveReadingSpace();
    }
    if (target && regions.length && !panel && !(pinned && dock)) {
      ({ x, y } = avoidContext(
        new DOMRect(x, y, bounds.width, bounds.height),
        viewport,
        target,
        regions,
      ));
    }
    const left = this.clamp(x, viewport.left, viewport.width, bounds.width);
    const top = this.clamp(y, viewport.top, viewport.height, bounds.height);
    if (left !== bounds.left) {
      wrapper.style.left = left + 'px';
      wrapper.style.right = 'auto';
    }
    if (top !== bounds.top) {
      wrapper.style.top = top + 'px';
      wrapper.style.bottom = 'auto';
    }

    const active = this.document.activeElement;
    if (!this.isInScope(active)) {
      wrapper.focus({ preventScroll: true });
    }
    if (!this.changingLayer) {
      const callback = this.highlighted;
      this.highlighted = undefined;
      callback?.();
    }
  }

  private reserveReadingSpace(content?: HTMLElement, top = 0) {
    if (content !== this.readingArea) {
      this.readingArea?.classList.remove('practice-reading-area');
      this.readingArea?.style.removeProperty('--practice-inset');
      this.readingArea = content;
    }
    if (content) {
      const inset = Math.max(0, content.getBoundingClientRect().bottom - top + 12);
      content.classList.add('practice-reading-area');
      content.style.setProperty('--practice-inset', inset + 'px');
    }
  }

  private fitViewport(wrapper: HTMLElement, panel?: DOMRect) {
    const visual = this.window.visualViewport;
    const viewport = new DOMRect(
      visual?.offsetLeft ?? 0,
      visual?.offsetTop ?? 0,
      visual?.width ?? this.window.innerWidth,
      visual?.height ?? this.window.innerHeight,
    );
    const target = this.visibleTarget(viewport);
    const hasPanel = !!panel?.height;
    const above = Math.max(
      0,
      Math.min(target?.top ?? viewport.bottom, hasPanel ? panel.top : viewport.bottom) -
        viewport.top,
    );
    const below = Math.max(
      0,
      viewport.bottom -
        Math.max(target?.bottom ?? viewport.top, hasPanel ? panel.bottom : viewport.top),
    );
    wrapper.style.setProperty('--practice-viewport-width', viewport.width + 'px');
    const beside =
      target &&
      Math.max(target.left - viewport.left, viewport.right - target.right) >=
        wrapper.offsetWidth + 20;
    const inDialog = !!this.target?.closest(dialogContainer);
    const room = Math.max(above, below) - 20;
    const dock =
      !!target &&
      (hasPanel ||
        (!beside && (inDialog || this.step?.interactive || (this.readingResult && room >= 72))));
    // Let the card scroll on a short phone viewport, leaving room for the control
    // or the visible part of a group in a scrollable summary.
    const limit = dock ? Math.max(72, room) : viewport.height;
    wrapper.style.setProperty(
      '--practice-viewport-height',
      Math.min(viewport.height - 16, limit) + 'px',
    );
    return { viewport, target, above, below, dock };
  }

  private visibleTarget(viewport: DOMRect): DOMRect | undefined {
    const bounds = this.target?.getBoundingClientRect();
    if (!bounds) return;
    const content = this.target?.closest('mat-dialog-content')?.getBoundingClientRect();
    const min = Math.max(viewport.top, content?.top ?? viewport.top);
    const max = Math.min(viewport.bottom, content?.bottom ?? viewport.bottom);
    const top = Math.max(min, Math.min(bounds.top, max));
    const bottom = Math.max(top, Math.min(bounds.bottom, max));
    return new DOMRect(bounds.left, top, bounds.width, bottom - top);
  }

  private clamp(start: number, offset: number, size: number, length: number): number {
    const margin = 8;
    return Math.max(offset + margin, Math.min(start, offset + size - length - margin));
  }

  private raiseAboveDialog(): void {
    const path = this.document.querySelector('.driver-overlay path');
    if (path && path.id !== cutoutId) {
      path.id = cutoutId;
      path.after(this.cutoutReference('practice-stage-outline'));
    }
    if (!('showPopover' in this.topLayer)) return;
    const layers = this.document.querySelectorAll(cdkDialog);
    const dialog = layers.item(layers.length - 1);
    const wrapper = this.popover?.wrapper;
    if (!dialog) {
      this.dialogLayer = null;
      this.raisedCard?.removeAttribute('popover');
      this.raisedCard = undefined;
      this.topLayer.remove();
      this.document.body.classList.remove('practice-stage-raised');
      return;
    }

    // Driver owns the original path and returns its SVG to the body on every update.
    // Reference that live path from the browser's top layer without moving it.
    if (!this.topLayer.isConnected) {
      if (!this.topLayer.firstChild) {
        const svg = this.document.createElementNS(svgNamespace, 'svg');
        svg.setAttribute('aria-hidden', 'true');
        svg.append(this.cutoutReference(), this.cutoutReference('practice-stage-outline'));
        this.topLayer.append(svg);
      }
      this.topLayer.setAttribute('popover', 'manual');
      this.document.body.append(this.topLayer);
      this.topLayer.showPopover();
    } else if (dialog !== this.dialogLayer) {
      this.topLayer.hidePopover();
      this.topLayer.showPopover();
    }
    this.document.body.classList.toggle('practice-stage-raised', !!path);
    if (wrapper?.isConnected && (dialog !== this.dialogLayer || wrapper !== this.raisedCard)) {
      if (wrapper === this.raisedCard) wrapper.hidePopover();
      // The first Material dialog may have hidden the existing body-level card.
      wrapper.removeAttribute('aria-hidden');
      wrapper.setAttribute('popover', 'manual');
      wrapper.showPopover();
      this.raisedCard = wrapper;
    }
    this.dialogLayer = dialog;
  }

  private cutoutReference(className?: string): SVGUseElement {
    const reference = this.document.createElementNS(svgNamespace, 'use');
    reference.setAttribute('href', '#' + cutoutId);
    if (className) reference.classList.add(className);
    return reference;
  }

  private allowedElements(): HTMLElement[] {
    if (!this.step?.interactive) return [];
    return [
      ...(this.step.extraTargets ?? []).filter((element) => element.isConnected),
      ...this.linkedPanels(),
    ];
  }

  private linkedPanels(): HTMLElement[] {
    if (!this.step?.interactive || !this.target?.isConnected) return [];
    const selector = '[aria-expanded="true"][aria-controls]';
    const controls = [this.target, ...(this.step?.extraTargets ?? [])].flatMap((element) => [
      ...(element.matches(selector) ? [element] : []),
      ...element.querySelectorAll<HTMLElement>(selector),
    ]);
    return controls.flatMap((control) =>
      (control.getAttribute('aria-controls') ?? '').split(/\s+/).flatMap((id) => {
        const panel = this.document.getElementById(id)?.closest<HTMLElement>('.cdk-overlay-pane');
        return panel && !panel.contains(control) ? [panel] : [];
      }),
    );
  }

  private isInScope(node: EventTarget | null): boolean {
    if (!(node instanceof Node)) return false;
    if (this.popover?.wrapper.contains(node)) return true;
    if (this.previewTimer !== undefined) return false;
    return (
      !!this.step?.interactive &&
      (!!this.target?.contains(node) || this.allowedElements().some((root) => root.contains(node)))
    );
  }

  private readonly guardSubmit = (event: SubmitEvent) => {
    // Enter inside a field can activate a different button, outside this instruction.
    if (this.isInScope(event.submitter ?? event.target)) return;
    // The shared dialog header delegates to its editor using requestSubmit().
    if (
      !event.submitter &&
      event.target instanceof HTMLFormElement &&
      Array.from(event.target.elements).some(
        (node) =>
          node instanceof HTMLButtonElement &&
          node.type === 'submit' &&
          !node.disabled &&
          this.isInScope(node),
      )
    )
      return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };

  private readonly guardPointer = (event: Event) => {
    if (this.isInScope(event.target)) return;
    // Leave scrollbar and touch panning available. Their eventual click cannot
    // activate an unrelated control or dismiss an open dialog.
    if (event.type === 'pointerdown') {
      event.stopImmediatePropagation();
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
  };

  private readonly guardFocus = (event: FocusEvent) => {
    // Material can autofocus after its enter animation, including on nested dialogs.
    if (
      (!this.dialogLayer &&
        !this.target?.closest(dialogContainer) &&
        !this.temporalControl(event.relatedTarget)) ||
      this.isInScope(event.target)
    )
      return;
    this.popover?.wrapper.focus({ preventScroll: true });
  };

  private temporalControl(node: EventTarget | null) {
    return node instanceof Element && !!node.closest('app-temporal-picker');
  }

  private readonly localTab = (event: KeyboardEvent) => {
    // Driver traps Tab at window level even with allowKeyboardControl off. Keep the
    // field's segment navigation and the linked dialog's own CDK focus trap.
    if (event.key !== 'Tab' || !this.isInScope(event.target)) return;
    if (
      this.temporalControl(event.target) ||
      this.linkedPanels().some(
        (panel) =>
          event.target instanceof Node &&
          panel.contains(event.target) &&
          panel.querySelector(dialogContainer),
      )
    )
      event.stopPropagation();
  };

  private readonly guardKey = (event: KeyboardEvent) => {
    if (
      this.readingArea &&
      ['PageDown', 'PageUp'].includes(event.key) &&
      this.isInScope(event.target) &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey
    ) {
      const area = this.readingArea;
      const visible =
        area.clientHeight - parseFloat(area.style.getPropertyValue('--practice-inset'));
      event.preventDefault();
      area.scrollBy({ top: Math.max(1, visible * 0.85) * (event.key === 'PageDown' ? 1 : -1) });
      return;
    }
    if (event.key === 'Escape') {
      if (
        event.defaultPrevented ||
        (this.step?.interactive &&
          this.isInScope(event.target) &&
          !(event.target instanceof Node && this.popover?.wrapper.contains(event.target)) &&
          this.linkedPanels().length)
      ) {
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) this.zone.run(() => this.leave.emit());
    } else if (event.key !== 'Tab' && !this.isInScope(event.target)) {
      event.stopImmediatePropagation();
      if (event.key === 'Enter' || event.key === ' ') event.preventDefault();
    }
  };
}
