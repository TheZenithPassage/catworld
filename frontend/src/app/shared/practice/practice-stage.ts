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
import type { PracticeGesture, PracticePresentation } from '../../core/practice/lesson';
import { avoidContext, showContext, visibleContext } from './practice-context';
import { showPracticeGesture } from './practice-gesture';
import { practiceMotion } from './practice-motion';

export interface PracticeCard {
  title?: string;
  body: string;
  target?: HTMLElement | null;
  /** Center the introduction when the highlighted area remains recognizable around it. */
  centerOnArea?: boolean;
  interactive?: boolean;
  action?: string;
  presentation?: PracticePresentation;
  gesture?: PracticeGesture;
  /** Shared by the instructions that teach a single task, across controls and dialogs. */
  objective?: string;
  onHighlighted?: () => void;
  /** When explaining an overview, make room for these results inside it. */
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
  styleUrls: [
    './driver.scss',
    './practice-layer.scss',
    './practice-stage.scss',
    './practice-overview.scss',
    './practice-gesture.scss',
  ],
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
  private readonly linkedExit = this.document.createElement('button');
  private readonly listeners = new AbortController();
  private readonly panelChanges = new MutationObserver(() => this.refresh());
  private readonly surfaceSize =
    typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver((entries) => {
          const workspace = this.interactiveWorkspace;
          const content = this.dialogResultArea;
          if (
            entries.some(
              ({ target }) =>
                target === workspace || target === content || (content && target === this.target),
            )
          ) {
            this.frameTarget();
          }
          this.refresh();
        });
  private observed: Element[] = [];
  private readingArea?: HTMLElement;
  private readonly spotlight = driver({
    allowClose: false,
    allowScroll: true,
    allowKeyboardControl: false,
    overlayClickBehavior: 'none',
    overlayColor: 'var(--practice-overlay-fill, var(--practice-backdrop))',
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
  private frameAfterPageScroll = false;
  private highlighted?: () => void;
  private previewTimer?: number;
  private retirement?: Animation;
  private illustration?: SVGSVGElement;
  private entrance?: 'objective' | 'handoff';
  private lastPlacement?: DOMRect;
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
      this.retirement?.cancel();
      this.illustration?.remove();
      this.spotlight.destroy();
      this.topLayer.remove();
      this.linkedExit.remove();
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
    this.retirement?.cancel();
    this.retirement = undefined;
    const element = step.presentation !== 'finish' ? (step.target ?? null) : null;
    if (element && !element.isConnected) {
      this.suspend();
      return;
    }
    // A task can identify an input directly. Its visual picker belongs to the same field.
    const field = element?.closest<HTMLElement>('mat-form-field');
    const target = field?.querySelector('app-temporal-picker') ? field : element;
    const previous = this.step;
    const origin = this.target;
    // A newly opened menu or list is a separate surface just like a dialog.
    // Its position is provisional while Material attaches and places it.
    const sameSurface =
      origin?.isConnected &&
      target &&
      origin.closest('.cdk-overlay-pane') === target.closest('.cdk-overlay-pane');
    const glide = !!(
      !this.changingLayer &&
      sameSurface &&
      origin !== target &&
      this.inView(origin) &&
      this.inView(target)
    );
    // A demonstration reuses this very same popover. Fade the complete card
    // before replacing its contents, without disturbing the live cutout.
    const popover = this.popover;
    if (
      previous?.action &&
      sameSurface &&
      !step.interactive &&
      !glide &&
      step.presentation === 'panorama' &&
      popover?.wrapper.isConnected &&
      !this.motion.matches &&
      typeof popover.wrapper.animate === 'function'
    ) {
      popover.nextButton.disabled = true;
      const retirement = this.fadeOut(popover.wrapper, practiceMotion.retire);
      this.retirement = retirement;
      retirement.onfinish = () => {
        if (this.retirement !== retirement || this.listeners.signal.aborted) return;
        this.retirement = undefined;
        retirement.cancel();
        this.present(step, text, target, glide);
      };
      return;
    }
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
        this.present(step, text, target, false);
      }, practiceMotion.resultPreview);
      return;
    }
    this.present(step, text, target, glide);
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
    return !!this.step?.context && !this.step.centerOnArea && !this.step.keepVisible;
  }

  private get availableBottom() {
    const root = this.document.documentElement;
    const padding = Number.parseFloat(this.window.getComputedStyle(root).scrollPaddingBottom) || 0;
    return this.window.innerHeight - padding;
  }

  private get interactiveWorkspace() {
    const target = this.target;
    return this.step?.interactive && target && !target.closest(dialogContainer)
      ? target.closest('main')
      : null;
  }

  private get dialogResultArea() {
    return this.step?.action && !this.step.interactive && this.readingResult
      ? this.target?.closest<HTMLElement>('mat-dialog-content')
      : null;
  }

  private frameTarget(): boolean {
    const target = this.target;
    const content = this.dialogResultArea;
    if (
      !target?.isConnected ||
      (!content && !this.interactiveWorkspace) ||
      this.activePanel() ||
      this.focusedFormField()
    )
      return false;
    const box = target.getBoundingClientRect();
    const viewport = this.viewport;
    // Let Driver reveal a page action that is far off-screen. Keep its outline
    // clear of the viewport edges once it arrives in the working area.
    if (!content && (box.bottom <= viewport.top || box.top >= viewport.bottom)) return false;
    const area = content?.getBoundingClientRect();
    const style = this.window.getComputedStyle(content ?? this.document.documentElement);
    const paddingTop = Number.parseFloat(style.scrollPaddingTop) || 0;
    const paddingBottom = Number.parseFloat(style.scrollPaddingBottom) || 0;
    const margin = practiceFrame.stagePadding + 4;
    const top = Math.max(viewport.top, (area?.top ?? 0) + paddingTop) + margin;
    const bottom =
      Math.min(viewport.bottom, (area?.bottom ?? this.window.innerHeight) - paddingBottom) - margin;
    if (!box.height || box.height > bottom - top) return false;
    const delta = Math.min(0, box.top - top) || Math.max(0, box.bottom - bottom);
    if (Math.abs(delta) > 1) {
      (content ?? this.window).scrollBy({ top: delta, behavior: 'instant' });
    }
    return true;
  }

  private waitingForResult() {
    if (
      !this.entrance ||
      !this.step?.action ||
      !this.readingResult ||
      !this.target ||
      this.target.closest(dialogContainer)
    )
      return false;
    const box = this.target.getBoundingClientRect();
    const bottom = this.availableBottom;
    // A compact amount must clear fixed navigation. For a tall record, bring
    // a readable portion into view without requiring it to fit in one screen.
    const visible = Math.min(box.bottom, bottom) - Math.max(box.top, 0);
    return visible + 1 < Math.min(box.height, bottom / 2);
  }

  private present(
    step: PracticeCard,
    text: typeof practiceChrome.es,
    target: HTMLElement | null,
    glide: boolean,
  ): void {
    if (target && !target.isConnected) return this.suspend();
    const previous = this.step;
    const sameAnchor = !!previous && this.target === target;
    if (previous?.gesture !== step.gesture || !sameAnchor) {
      // Artwork in the outgoing card leaves with it. An external pointer
      // must disappear as soon as its reference is no longer the target.
      if (!glide || this.motion.matches || previous?.gesture?.kind === 'point') {
        this.illustration?.remove();
      }
      this.illustration = undefined;
    }
    if (!previous || step.objective !== previous.objective) this.entrance = 'objective';
    else if (!sameAnchor || previous.presentation !== step.presentation) this.entrance = 'handoff';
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
    if (!sameAnchor || !!previous?.interactive !== !!step.interactive) {
      this.frameAfterPageScroll = !!this.interactiveWorkspace;
    }
    this.text = text;
    this.highlighted = step.onHighlighted;

    if (!previous) this.activate();
    const popover = this.popoverCopy(step);
    // Driver owns the active element's interaction policy. Only rebind the
    // highlight when that policy or the actual element changes.
    if (sameAnchor && !!previous.interactive === !!step.interactive) {
      // updatePopover measures synchronously. Apply the summary layout before
      // that measurement, otherwise it briefly uses the previous card's width.
      this.updateChrome();
      this.spotlight.updatePopover(popover);
      this.refresh();
      return;
    }

    const readingResult = this.readingResult;
    const available = this.availableBottom;
    const large =
      target && target.clientHeight >= (readingResult ? available : this.window.innerHeight / 2);
    if (target && step.centerOnArea) {
      this.frameOverview(target);
    } else if (large && !step.interactive) {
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
    if (previous && !sameAnchor && !glide) this.suspend();
    if (glide && !this.motion.matches && this.popover) {
      // Driver swaps cards halfway through the glide. Use that time for the
      // outgoing card, without delaying access to the new control.
      this.popover.wrapper.classList.add('practice-stage-passing');
      this.popover.nextButton.disabled = true;
      if (typeof this.popover.wrapper.animate === 'function') {
        this.retirement = this.fadeOut(this.popover.wrapper, practiceMotion.spotlight / 2);
      }
    }
    this.reserveReadingSpace();
    const framed = this.frameTarget();
    this.spotlight.setConfig({
      ...this.spotlight.getConfig(),
      animate: glide && !this.motion.matches,
      smoothScroll: !!step.context && !this.motion.matches,
    });
    this.spotlight.highlight({
      element: target ?? undefined,
      // A whole-surface explanation can already be in view even if its bottom
      // edge extends off screen. Scrolling to it would hide the page heading.
      scrollIntoView:
        !framed && (step.interactive || (!large && !step.centerOnArea))
          ? { block: 'nearest', inline: 'nearest' }
          : false,
      disableActiveInteraction: !step.interactive,
      allowedElements: () => this.allowedElements(),
      onHighlighted: () => {
        // Driver can position the new popover synchronously, before its SVG
        // has caught up. Reveal both only after the current cutout is drawn.
        if (this.target !== target) return;
        this.changingLayer = false;
        this.raiseAboveDialog();
        this.frameTarget();
        this.refresh();
      },
      popover: {
        ...popover,
        // Prefer the space after the current controls so that earlier answers
        // remain visible. Driver flips when there is too little space below.
        side: step.interactive ? 'bottom' : 'top',
        align: 'center',
        onNextClick: () => {
          if (
            !this.retirement &&
            !this.popover?.wrapper.classList.contains('practice-stage-passing') &&
            this.step?.action &&
            !this.document.body.classList.contains('practice-stage-between')
          )
            this.zone.run(() => this.advance.emit());
        },
        onCloseClick: () => this.zone.run(() => this.leave.emit()),
      },
    });
    // The lesson opens its own card. The highlighted content does not toggle it.
    // Leave controls for the application's own menus and lookups alone.
    if (target?.getAttribute('aria-controls') === 'driver-popover-content') {
      target.removeAttribute('aria-controls');
      target.removeAttribute('aria-expanded');
      target.removeAttribute('aria-haspopup');
    }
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
    if (glide) this.placeAroundPanel();
  }

  private activate(): void {
    this.document.body.classList.add('practice-stage-active');
    this.topLayer.className = 'practice-stage-layer';
    const { signal } = this.listeners;
    this.linkedExit.type = 'button';
    this.linkedExit.className = 'practice-stage-linked-exit';
    this.linkedExit.addEventListener('click', () => this.zone.run(() => this.leave.emit()), {
      signal,
    });
    for (const type of ['pointerdown', 'click', 'auxclick', 'contextmenu']) {
      this.document.addEventListener(type, this.guardPointer, { capture: true, signal });
    }
    this.document.addEventListener('keydown', this.guardKey, { capture: true, signal });
    this.document.addEventListener('keydown', this.localTab, { signal });
    this.document.addEventListener('wheel', this.allowManualScroll, {
      capture: true,
      passive: true,
      signal,
    });
    this.document.addEventListener(
      'scrollend',
      () => {
        if (this.frameAfterPageScroll) this.frameTarget();
      },
      { signal },
    );
    this.document.addEventListener('submit', this.guardSubmit, { capture: true, signal });
    this.document.addEventListener('focusin', this.guardFocus, { capture: true, signal });
    this.document.addEventListener('toggle', this.dialogToggled, { capture: true, signal });
    this.document.addEventListener('transitionend', this.refresh, { signal });
    this.document.addEventListener('animationend', this.refresh, { signal });
    this.document.addEventListener('transitioncancel', this.refresh, { signal });
    this.document.addEventListener('animationcancel', this.refresh, { signal });
    this.window.visualViewport?.addEventListener('resize', this.refresh, { signal });
    this.window.visualViewport?.addEventListener('resize', this.frameFocusedForm, { signal });
    this.window.visualViewport?.addEventListener('scroll', this.refresh, { signal });
    this.window.addEventListener('resize', this.reframeAfterResize, { signal });
    this.window.addEventListener('resize', this.frameFocusedForm, { signal });
    this.motion.addEventListener(
      'change',
      () => {
        if (this.motion.matches) {
          this.retirement?.finish();
          this.illustration?.remove();
        }
        this.spotlight.setConfig({ ...this.spotlight.getConfig(), animate: !this.motion.matches });
      },
      { signal },
    );
  }

  // React to a changed layout while leaving intentional scrolling alone.
  private readonly reframeAfterResize = () => {
    if (this.step?.gesture?.kind === 'point') this.illustration?.remove();
    const target = this.target;
    const framed = this.interactiveWorkspace || this.dialogResultArea;
    if (
      !target ||
      (!framed &&
        ((!this.readingResult && !this.step?.centerOnArea) ||
          this.step?.interactive ||
          target.closest('.cdk-overlay-pane')))
    )
      return;
    this.window.requestAnimationFrame(() => {
      if (this.listeners.signal.aborted || target !== this.target || !target.isConnected) return;
      if (framed) {
        this.frameTarget();
        this.refresh();
        return;
      }
      if (this.step?.centerOnArea) {
        this.frameOverview(target);
        this.refresh();
        return;
      }
      const bounds = target.getBoundingClientRect();
      const bottom = this.availableBottom;
      if (bounds.height < bottom && (bounds.top < 0 || bounds.bottom > bottom)) {
        target.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
        this.refresh();
      }
    });
  };

  private suspend(): void {
    this.document.body.classList.add('practice-stage-between');
    const wrapper = this.popover?.wrapper;
    const previous = this.lastPlacement;
    if (wrapper && previous) {
      // An opening menu can occupy the previous exit's position even
      // before its items have settled into their final locations.
      const panel = this.activePanel()?.getBoundingClientRect();
      const viewport = new DOMRect(0, 0, this.window.innerWidth, this.window.innerHeight);
      const hold = panel?.height ? avoidContext(previous, viewport, panel, []) : previous;
      const top = this.clamp(hold.y, 0, viewport.height, wrapper.offsetHeight);
      const left = this.clamp(hold.x, 0, viewport.width, wrapper.offsetWidth);
      wrapper.style.setProperty('--practice-hold-top', top + 'px');
      wrapper.style.setProperty('--practice-hold-left', left + 'px');
    }
  }

  private hasAnchor() {
    if (!this.target) return true;
    const box = this.target.getBoundingClientRect();
    return this.target.isConnected && box.width > 0 && box.height > 0;
  }

  private readonly refresh = () => {
    if (!this.hasAnchor()) return this.suspend();
    this.placeAroundPanel();
    this.spotlight.refresh();
  };

  private placeAroundPanel() {
    // A linked panel can open or grow before Driver's next frame, even
    // mid-glide. Move the card clear while the panel is being laid out.
    if (this.popover && this.activePanel()) this.position(this.popover);
  }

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
      popoverClass: [
        'practice-stage-card',
        step.presentation && 'practice-stage-' + step.presentation,
      ]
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
    if (this.document.body.classList.contains('practice-stage-between')) this.suspend();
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

    this.updateChrome();
    this.fitViewport(popover.wrapper);
  }

  private updateChrome(): void {
    const popover = this.popover;
    if (!popover) return;
    // Driver can update the current wrapper in place if input interrupts
    // a glide. The outgoing fill must never carry over to that instruction.
    this.retirement?.cancel();
    this.retirement = undefined;
    popover.wrapper.classList.remove('practice-stage-passing');
    popover.nextButton.disabled = false;
    const presentation = this.step?.presentation;
    const branded = presentation === 'intro' || presentation === 'finish';
    const mark = popover.wrapper.querySelector('.practice-stage-mark');
    if (branded && !mark) {
      const brand = this.document.createElement('span');
      brand.className = 'practice-stage-mark';
      const image = this.document.createElement('img');
      image.src = 'catworld-mark.svg';
      image.alt = '';
      brand.append(image);
      popover.title.before(brand);
    } else if (!branded) mark?.remove();
    const overviewCopy = popover.wrapper.querySelector('.practice-stage-overview-copy');
    if (this.step?.centerOnArea && !overviewCopy) {
      const copy = this.document.createElement('div');
      copy.className = 'practice-stage-overview-copy';
      const brand = popover.wrapper.querySelector('.practice-stage-mark');
      (brand ?? popover.title).before(copy);
      if (brand) copy.append(brand);
      copy.append(popover.title, popover.description);
    } else if (!this.step?.centerOnArea && overviewCopy) {
      overviewCopy.replaceWith(...overviewCopy.childNodes);
    }
    const summary = !!this.step?.keepVisible && !!this.step.action && !this.step.title;
    popover.wrapper.classList.toggle('practice-stage-summary', summary);
    if (summary && popover.description.parentElement === popover.wrapper) {
      // Reflow the summary without overriding Driver's control of popover visibility.
      const message = this.document.createElement('div');
      message.className = 'practice-stage-message';
      popover.description.before(message);
      message.append(popover.description, popover.footer);
    } else if (!summary) {
      popover.wrapper
        .querySelector('.practice-stage-message')
        ?.replaceWith(popover.description, popover.footer);
    }
    popover.wrapper.querySelector('.practice-stage-label')!.textContent = this.text.label;
    popover.closeButton.textContent = this.text.leave;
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
    this.raiseAboveDialog();
    const panel = this.activePanel();
    // A detail can already be in the top layer while the previous action is
    // still mounted underneath. Never project that cutout onto the new dialog.
    if (this.dialogLayer && this.target && !this.dialogLayer.contains(this.target) && !panel)
      return this.suspend();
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
    if (this.waitingForResult()) return this.suspend();
    if (this.changingLayer && this.document.body.classList.contains('practice-stage-between'))
      return this.suspend();
    this.document.body.classList.remove('practice-stage-between');
    const { wrapper } = popover;
    // Allow an auxiliary dialog to present the current instruction in its own scroll area.
    const prompt = panel?.querySelector<HTMLElement>('[data-practice-instruction]');
    if (prompt) {
      const hint =
        this.step?.fieldHints?.[prompt.dataset['practiceInstruction'] ?? ''] ??
        this.step?.body ??
        '';
      if (prompt.textContent !== hint) prompt.textContent = hint;
    }
    // A linked picker takes over the focus trap and instruction. Keep the
    // practice exit within that trap, distinct from cancelling the field edit.
    const actions = prompt && panel?.querySelector('[data-practice-actions]');
    if (actions) {
      if (this.linkedExit.textContent !== this.text.leave)
        this.linkedExit.textContent = this.text.leave;
      if (!actions.contains(this.linkedExit)) actions.prepend(this.linkedExit);
    } else this.linkedExit.remove();
    // A centered dialog can move its controls as it loads, even when the
    // controls keep their size and reduced motion suppresses transitions.
    const dialog = this.target?.closest(dialogContainer);
    const context = (this.step?.context?.() ?? []).filter(
      (node): node is HTMLElement =>
        !!node?.isConnected &&
        node !== this.target &&
        (!dialog || node.closest(dialogContainer) === dialog),
    );
    // A section transition has no actionable target. Keep its backdrop inert
    // and use the visible workspace, excluding the side navigation, for placement.
    const workspace = !this.target ? this.document.querySelector('main') : null;
    const navigation = workspace?.parentElement?.querySelector(':scope > aside');
    const resultArea = this.dialogResultArea;
    const observed = [
      panel,
      dialog,
      workspace,
      navigation,
      this.interactiveWorkspace,
      resultArea,
      resultArea && this.target,
      ...context,
    ].filter((node): node is Element => !!node);
    if (
      observed.length !== this.observed.length ||
      observed.some((node, i) => node !== this.observed[i])
    ) {
      this.surfaceSize?.disconnect();
      for (const element of observed) this.surfaceSize?.observe(element);
      this.observed = observed;
    }
    wrapper.ariaDetailsElements = context;
    const position = this.fitViewport(wrapper, context, panel?.getBoundingClientRect());
    const { viewport, target, focused, above, below, dock, overviewSpace } = position;
    const overview =
      !panel && !this.step?.interactive && (this.step?.centerOnArea || this.step?.keepVisible);
    const regions = visibleContext(context, viewport);
    const path = this.document.querySelector<SVGPathElement>('.driver-overlay path');
    if (path) showContext(path, regions);
    let bounds = wrapper.getBoundingClientRect();
    const fitsAbove = above >= bounds.height + 22;
    let x = bounds.left;
    let y = bounds.top;
    if (target && overviewSpace) {
      x = target.left + (target.width - bounds.width) / 2;
      y = overviewSpace.top;
    } else if (!target || (overview && !this.step?.keepVisible)) {
      // A route can finish loading below a centred card. The workspace's
      // height changes with its content, but its available height does not.
      const column = workspace && visibleContext([workspace], viewport)[0];
      const frame =
        target ??
        (column ? new DOMRect(column.left, viewport.top, column.width, viewport.height) : viewport);
      const bar = navigation?.getBoundingClientRect();
      if (
        frame !== viewport &&
        bar &&
        bar.top > frame.top &&
        bar.top < frame.bottom &&
        bar.left <= frame.left &&
        bar.right >= frame.right
      ) {
        frame.height = bar.top - frame.top;
      }
      x = frame.left + (frame.width - bounds.width) / 2;
      y = frame.top + (frame.height - bounds.height) / 2;
    } else if (this.step?.presentation === 'panorama' || (this.step?.keepVisible && fitsAbove)) {
      // On short or narrow screens the grid would disappear behind a centered card.
      x = target.left + (target.width - bounds.width) / 2;
      y = target.top - bounds.height - 14;
    } else if (dock) {
      x = target.left + (target.width - bounds.width) / 2;
      if (focused) {
        y = above >= below ? viewport.top + 8 : viewport.bottom - bounds.height - 8;
      } else {
        y =
          above > below ? viewport.top + above - bounds.height - 12 : viewport.bottom - below + 12;
      }
    } else if (
      overview ||
      (!this.step?.interactive && target.height > viewport.height / 2 && !fitsAbove)
    ) {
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
    // An overview surrounds the explanation. Avoiding its whole surface
    // would move the card away from the results it was placed to explain.
    const outsideOverview = this.step?.keepVisible && fitsAbove;
    if (
      target &&
      (!overview || outsideOverview) &&
      (regions.length || this.step?.interactive) &&
      !panel &&
      !(pinned && dock)
    ) {
      // When the whole form cannot fit beside the guide, protect the active
      // field first and prefer covering empty space over the submit action.
      let priority = focused ?? target;
      let obstacles = regions;
      if (
        dock &&
        this.target instanceof HTMLFormElement &&
        (focused || bounds.height + 20 > Math.max(above, below))
      ) {
        const active = this.target.querySelector<HTMLElement>(':focus');
        if (active && !focused) {
          const field = active.closest<HTMLElement>('mat-form-field') ?? active;
          const [box] = visibleContext([field], viewport);
          priority =
            box &&
            Math.max(box.top - viewport.top, viewport.bottom - box.bottom) >= bounds.height + 8
              ? box
              : (visibleContext([active], viewport)[0] ?? target);
        }
        const controls = this.target.querySelectorAll<HTMLElement>(
          'mat-form-field, button[type=submit]',
        );
        // A previous step's summary can move out of sight before a field
        // the current instruction still asks the operator to complete.
        obstacles = Array.from(controls).flatMap((control) => visibleContext([control], viewport));
      }
      let placement = avoidContext(
        new DOMRect(x, y, bounds.width, bounds.height),
        viewport,
        priority,
        obstacles,
      );
      if (
        dock &&
        !dialog &&
        !focused &&
        this.step?.interactive &&
        obstacles === regions &&
        regions.some(
          (region) =>
            placement.x < region.right &&
            placement.x + bounds.width > region.left &&
            placement.y < region.bottom &&
            placement.y + bounds.height > region.top,
        ) &&
        !wrapper.classList.contains('practice-stage-compact')
      ) {
        // Keep the result beside its action readable when the ordinary card covers it.
        wrapper.classList.add('practice-stage-compact');
        const compact = wrapper.getBoundingClientRect();
        const alternative = avoidContext(
          new DOMRect(x, y, compact.width, compact.height),
          viewport,
          priority,
          regions,
        );
        if (alternative.cost < placement.cost && wrapper.scrollHeight <= wrapper.clientHeight + 1) {
          placement = alternative;
          bounds = compact;
        } else {
          wrapper.classList.remove('practice-stage-compact');
        }
      }
      ({ x, y } = placement);
    }
    const left = this.clamp(x, viewport.left, viewport.width, bounds.width);
    const top = this.clamp(y, viewport.top, viewport.height, bounds.height);
    this.lastPlacement = new DOMRect(left, top, bounds.width, bounds.height);
    if (left !== bounds.left) {
      wrapper.style.left = left + 'px';
      wrapper.style.right = 'auto';
    }
    if (top !== bounds.top) {
      wrapper.style.top = top + 'px';
      wrapper.style.bottom = 'auto';
    }

    if (this.entrance && !wrapper.classList.contains('practice-stage-passing')) {
      this.reveal(popover, this.entrance);
      this.entrance = undefined;
    }
    const active = this.document.activeElement;
    if (!this.isInScope(active)) {
      wrapper.focus({ preventScroll: true });
    }
    if (!this.changingLayer) {
      if (this.step?.gesture && !this.illustration) {
        this.illustration = showPracticeGesture(
          this.step.gesture,
          popover,
          this.target,
          this.motion.matches,
        );
      }
      const callback = this.highlighted;
      this.highlighted = undefined;
      callback?.();
    }
  }

  private fadeOut(wrapper: HTMLElement, duration: number) {
    return wrapper.animate(
      { opacity: [this.window.getComputedStyle(wrapper).opacity, '0'] },
      {
        duration,
        easing: 'ease-in-out',
        fill: 'forwards',
      },
    );
  }

  private reveal({ wrapper }: PopoverDOM, entrance: 'objective' | 'handoff') {
    if (this.motion.matches || !wrapper.animate) return;
    // Never transform the box that Driver measures. The frame can follow
    // the live target while the new objective settles into reading position.
    const confirmed = this.step?.presentation === 'success';
    wrapper.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: confirmed ? practiceMotion.acknowledgement : practiceMotion[entrance],
      easing: 'cubic-bezier(.2,.7,.25,1)',
    });
    wrapper.querySelector('.practice-stage-mark')?.animate(
      [
        { opacity: 0.55, scale: '0.86' },
        { opacity: 1, scale: '1' },
      ],
      { duration: practiceMotion.acknowledgement, easing: 'ease-out' },
    );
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

  private get viewport() {
    const visual = this.window.visualViewport;
    return new DOMRect(
      visual?.offsetLeft ?? 0,
      visual?.offsetTop ?? 0,
      visual?.width ?? this.window.innerWidth,
      visual?.height ?? this.window.innerHeight,
    );
  }

  private fitViewport(wrapper: HTMLElement, context: HTMLElement[] = [], panel?: DOMRect) {
    const viewport = this.viewport;
    const target = this.visibleTarget(viewport);
    const hasPanel = !!panel?.height;
    const unit = this.rootFontSize;
    const overviewSpace =
      !hasPanel && target && this.step?.centerOnArea && this.isNarrowOverview(target, unit)
        ? this.overviewReadingSpace(target, viewport, context, unit)
        : undefined;
    wrapper.classList.toggle('practice-stage-overview-docked', !!overviewSpace);
    // Driver sets the wrapper's display inline before positioning it.
    if (wrapper.style.display !== 'none') wrapper.style.display = overviewSpace ? 'grid' : 'block';
    const width =
      overviewSpace && target ? Math.min(viewport.width, target.width + 12) : viewport.width;
    wrapper.style.setProperty('--practice-viewport-width', width + 'px');
    const beside =
      target &&
      Math.max(target.left - viewport.left, viewport.right - target.right) >=
        wrapper.offsetWidth + 20;
    const inDialog = !!this.target?.closest(dialogContainer);
    const formRoom = target
      ? Math.max(target.top - viewport.top, viewport.bottom - target.bottom)
      : 0;
    const field =
      !beside && !hasPanel && !inDialog && formRoom < wrapper.scrollHeight + 20
        ? this.focusedFormField()
        : null;
    const fieldBox = field ? visibleContext([field], viewport)[0] : undefined;
    const focused =
      fieldBox &&
      Math.max(fieldBox.left - viewport.left, viewport.right - fieldBox.right) <
        wrapper.offsetWidth + 20
        ? fieldBox
        : undefined;
    const anchor = focused ?? target;
    const above = Math.max(
      0,
      Math.min(anchor?.top ?? viewport.bottom, hasPanel ? panel.top : viewport.bottom) -
        viewport.top,
    );
    const below = Math.max(
      0,
      viewport.bottom -
        Math.max(anchor?.bottom ?? viewport.top, hasPanel ? panel.bottom : viewport.top),
    );
    const room = overviewSpace
      ? overviewSpace.bottom - overviewSpace.top
      : Math.max(above, below) - 20;
    const shortOverview = !!overviewSpace && room < 13 * unit;
    wrapper.classList.toggle('practice-stage-overview-actions', shortOverview);
    const stageBar = wrapper.querySelector<HTMLElement>('.practice-stage-bar');
    if (this.popover && stageBar) {
      const { footer, closeButton } = this.popover;
      if (shortOverview && !footer.contains(closeButton)) footer.prepend(closeButton);
      else if (!shortOverview && !stageBar.contains(closeButton)) stageBar.append(closeButton);
    }
    const dock =
      !!target &&
      (hasPanel ||
        (!beside && (inDialog || this.step?.interactive || (this.readingResult && room >= 72))));
    // The pinned exit can wrap. Leave at least one full line to read below
    // it, including with larger text and the on-screen keyboard open.
    const compact = (dock || !!overviewSpace) && room < (focused ? 9 : 7) * unit;
    wrapper.classList.toggle('practice-stage-compact', compact);
    const bar = compact ? stageBar?.offsetHeight : 0;
    const limit = dock || overviewSpace ? Math.max((bar ?? 0) + 2 * unit, room) : viewport.height;
    wrapper.style.setProperty(
      '--practice-viewport-height',
      Math.min(viewport.height - 16, limit) + 'px',
    );
    const copy = wrapper.querySelector<HTMLElement>('.practice-stage-overview-copy');
    if (copy) {
      if (overviewSpace && copy.scrollHeight > copy.clientHeight) copy.tabIndex = 0;
      else copy.removeAttribute('tabindex');
    }
    wrapper.classList.toggle(
      'practice-stage-form-scroll',
      !!focused && wrapper.scrollHeight > wrapper.clientHeight + 1,
    );
    return { viewport, target, focused, above, below, dock, overviewSpace };
  }

  private focusedFormField() {
    const active = this.document.activeElement;
    return this.step?.interactive &&
      this.step.fieldHints &&
      this.target instanceof HTMLFormElement &&
      this.target.contains(active) &&
      active?.closest('app-temporal-picker')
      ? active.closest<HTMLElement>('mat-form-field')
      : null;
  }

  private readonly frameFocusedForm = () => {
    const field = this.focusedFormField();
    const form = this.target;
    const card = this.popover?.wrapper;
    if (!field || !form || !card || this.activePanel() || form.closest(dialogContainer)) return;
    const reframe = () => {
      if (this.listeners.signal.aborted || this.focusedFormField() !== field || !card.isConnected)
        return;
      const viewport = this.viewport;
      const bounds = form.getBoundingClientRect();
      const active = field.getBoundingClientRect();
      if (
        Math.max(active.left - viewport.left, viewport.right - active.right) >=
        card.offsetWidth + 20
      )
        return;
      const needed = card.scrollHeight + card.offsetHeight - card.clientHeight + 20;
      if (Math.max(bounds.top - viewport.top, viewport.bottom - bounds.bottom) >= needed) return;
      const dateFields = Array.from(
        form.querySelectorAll('mat-form-field:has(app-temporal-picker)'),
      );
      const dateBoxes = dateFields.map((element) => element.getBoundingClientRect());
      const datesTop = Math.min(...dateBoxes.map((box) => box.top));
      const datesBottom = Math.max(...dateBoxes.map((box) => box.bottom));
      const room = viewport.height - needed - 8;
      const bothFit = datesBottom - datesTop <= room;
      const top = bothFit ? datesTop : active.top;
      const bottom = bothFit ? datesBottom : active.bottom;
      if (bottom - top > room) return;

      // Move only enough to read the instruction with the selected field.
      // When both date fields fit, keep their comparison available.
      const before = Math.min(0, top - viewport.top - needed);
      const after = Math.max(0, bottom - viewport.bottom + needed);
      const scroll = this.document.scrollingElement!;
      const availableBelow = scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop;
      const moves = [before, after].filter(
        (delta) =>
          delta >= -scroll.scrollTop &&
          delta <= availableBelow &&
          top - delta >= viewport.top + 8 &&
          bottom - delta <= viewport.bottom - 8,
      );
      if (!moves.length) return;
      const delta = moves.reduce((best, move) => (Math.abs(move) < Math.abs(best) ? move : best));
      if (delta) {
        this.window.scrollBy({ top: delta, behavior: 'instant' });
        this.refresh();
      }
    };
    // Measure after Driver fits the card to the new viewport and copy wraps.
    this.window.requestAnimationFrame(() => this.window.requestAnimationFrame(reframe));
  };

  private get rootFontSize() {
    return parseFloat(this.window.getComputedStyle(this.document.documentElement).fontSize);
  }

  private isNarrowOverview(target: DOMRect, unit: number) {
    // The card is at most 25rem wide. Leave space on both sides for the grid.
    return target.width < 32 * unit;
  }

  private overviewReferenceHeight(height: number, unit: number) {
    return Math.min(9 * unit, height / 3);
  }

  private frameOverview(target: HTMLElement) {
    const bounds = target.getBoundingClientRect();
    const unit = this.rootFontSize;
    if (!this.isNarrowOverview(bounds, unit)) return;
    const visual = this.window.visualViewport;
    const top = visual?.offsetTop ?? 0;
    const bottom = Math.min(
      top + (visual?.height ?? this.window.innerHeight),
      this.availableBottom,
    );
    const delta = bounds.top + this.overviewReferenceHeight(bottom - top, unit) - bottom;
    if (delta > 0) this.window.scrollBy({ top: delta, behavior: 'instant' });
  }

  private overviewReadingSpace(
    target: DOMRect,
    viewport: DOMRect,
    context: HTMLElement[],
    unit: number,
  ) {
    const gap = 12;
    const bottom = Math.min(viewport.bottom, this.availableBottom);
    const top = visibleContext(context, viewport).reduce(
      (start, box) => (box.top <= target.top ? Math.max(start, box.bottom + gap) : start),
      viewport.top + 8,
    );
    const reference = this.overviewReferenceHeight(bottom - viewport.top, unit);
    return { top, bottom: Math.min(target.bottom, bottom) - reference - gap };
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
    if (this.document.querySelector('app-session-lock dialog[open]')) return;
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

  private activePanel() {
    // The trigger owns the list until the next instruction points inside
    // it. Keep the entire open panel clear in both cases.
    const attached = this.linkedPanels()[0];
    if (attached || this.target?.closest(dialogContainer)) return attached;
    return this.target?.closest<HTMLElement>('.cdk-overlay-pane');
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
    if (node instanceof Element && node.closest('app-session-lock dialog[open]')) return true;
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
    if (event.type === 'pointerdown') this.allowManualScroll();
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
    if (
      this.target instanceof HTMLFormElement &&
      event.target instanceof Element &&
      this.target.contains(event.target)
    ) {
      this.refresh();
      this.frameFocusedForm();
    }
    // Material can autofocus after its enter animation, including on nested dialogs.
    if (
      (!this.dialogLayer &&
        !this.target?.closest(dialogContainer) &&
        !this.temporalControl(event.relatedTarget)) ||
      this.isInScope(event.target)
    )
      return;
    this.popover?.wrapper.focus({ preventScroll: true });
    // Autofocus can scroll this dialog before focusin, even when the guide rejects it.
    if (
      event.target instanceof Node &&
      this.dialogResultArea?.contains(event.target) &&
      this.frameTarget()
    ) {
      this.refresh();
    }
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

  private readonly allowManualScroll = () => {
    this.frameAfterPageScroll = false;
  };

  private readonly guardKey = (event: KeyboardEvent) => {
    this.allowManualScroll();
    if (event.target instanceof Element && event.target.closest('app-session-lock dialog[open]'))
      return;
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
