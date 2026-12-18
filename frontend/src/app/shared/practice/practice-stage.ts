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

export interface PracticeCard {
  title?: string;
  body: string;
  target?: HTMLElement | null;
  interactive?: boolean;
  action?: string;
  animation?: 'success' | 'intro' | 'finish';
  extraTargets?: HTMLElement[];
}

export const practiceChrome = {
  es: { label: 'Práctica', leave: 'Salir de la guía' },
  en: { label: 'Practice', leave: 'Exit guide' },
};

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
  private readonly panelSize =
    typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => this.refresh());
  private observedPanel?: HTMLElement;
  private readonly spotlight = driver({
    allowClose: false,
    allowScroll: true,
    allowKeyboardControl: false,
    overlayClickBehavior: 'none',
    overlayColor: 'rgb(25 13 24 / 0.68)',
    overlayOpacity: 1,
    duration: 340,
    stagePadding: 4,
    stageRadius: 12,
    popoverOffset: 12,
    focus: 'none',
    scrollIntoView: { block: 'nearest', inline: 'nearest' },
    onPopoverRender: (popover) => this.renderChrome(popover),
    onPopoverPositioned: (popover) => this.position(popover),
    onHighlighted: () => this.spotlight.refresh(),
  });
  private step?: PracticeCard;
  private popover?: PopoverDOM;
  private target: HTMLElement | null = null;
  private dialogLayer: Element | null = null;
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
      this.panelSize?.disconnect();
      this.spotlight.destroy();
      this.topLayer.remove();
      this.document.body.classList.remove('practice-stage-active');
    });
  }

  private show(step: PracticeCard, text: typeof practiceChrome.es): void {
    const target = step.target?.isConnected ? step.target : null;
    const previous = this.step;
    const move =
      !previous ||
      this.target !== target ||
      !!previous.interactive !== !!step.interactive ||
      previous.animation !== step.animation;
    this.step = step;
    if (this.target !== target) {
      this.panelChanges.disconnect();
      if (target)
        this.panelChanges.observe(target, {
          attributes: true,
          attributeFilter: ['aria-controls', 'aria-expanded'],
          subtree: true,
        });
    }
    this.target = target;
    this.text = text;

    if (!previous) this.activate();
    const popover = this.popoverCopy(step);
    if (!move) {
      this.spotlight.updatePopover(popover);
      this.updateChrome();
      this.spotlight.refresh();
      return;
    }

    const highlight = () => {
      this.spotlight.setConfig({ ...this.spotlight.getConfig(), animate: !this.motion.matches });
      this.spotlight.highlight({
        element: target ?? undefined,
        // A whole-surface explanation can already be in view even if its bottom
        // edge extends off screen. Scrolling to it would hide the page heading.
        scrollIntoView:
          step.interactive || !target || target.clientHeight < this.window.innerHeight / 2
            ? { block: 'nearest', inline: 'nearest' }
            : false,
        disableActiveInteraction: !step.interactive,
        allowedElements: () => this.allowedElements(),
        popover: {
          ...this.popoverCopy(this.step ?? step),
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
    };
    if (!previous && step.animation === 'intro' && target && !this.motion.matches) {
      // Start the reveal at Driver's centered stage, then open its cutout onto the grid.
      this.spotlight.setConfig({ ...this.spotlight.getConfig(), animate: false });
      this.spotlight.highlight({
        onHighlighted: () => {
          if (this.target === target) highlight();
        },
      });
    } else {
      highlight();
    }
  }

  private activate(): void {
    this.document.body.classList.add('practice-stage-active');
    this.topLayer.className = 'practice-stage-layer';
    const { signal } = this.listeners;
    for (const type of ['pointerdown', 'click', 'auxclick', 'contextmenu']) {
      this.document.addEventListener(type, this.guardPointer, { capture: true, signal });
    }
    this.document.addEventListener('keydown', this.guardKey, { capture: true, signal });
    this.document.addEventListener('transitionend', this.refresh, { signal });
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

  private readonly refresh = () => this.spotlight.refresh();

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
    const { wrapper } = popover;
    this.raiseAboveDialog(wrapper);
    const panel = this.linkedPanels()[0];
    if (panel !== this.observedPanel) {
      this.panelSize?.disconnect();
      if (panel) this.panelSize?.observe(panel);
      this.observedPanel = panel;
    }
    const panelBounds = panel?.getBoundingClientRect();
    this.fitViewport(wrapper, panelBounds);
    const viewport = this.window.visualViewport;
    if (viewport) {
      const bounds = wrapper.getBoundingClientRect();
      const target = this.target?.getBoundingClientRect();
      const overSurface = !this.step?.interactive && target && target.height > viewport.height / 2;
      let x = bounds.left,
        y = bounds.top;
      if (overSurface) {
        x = target.left + (target.width - bounds.width) / 2;
        const bottom = Math.min(target.bottom, viewport.offsetTop + viewport.height);
        y = (bottom + Math.max(viewport.offsetTop, target.top) - bounds.height) / 2;
      } else if (target && panelBounds && panelBounds.height > 0) {
        // Keep both the lookup results and the way out available on a phone.
        const above = Math.min(target.top, panelBounds.top);
        const below = Math.max(target.bottom, panelBounds.bottom);
        y =
          above - viewport.offsetTop > viewport.offsetTop + viewport.height - below
            ? above - bounds.height - 14
            : below + 14;
      }
      const left = this.clamp(x, viewport.offsetLeft, viewport.width, bounds.width);
      const top = this.clamp(y, viewport.offsetTop, viewport.height, bounds.height);
      if (left !== bounds.left) {
        wrapper.style.left = left + 'px';
        wrapper.style.right = 'auto';
      }
      if (top !== bounds.top) {
        wrapper.style.top = top + 'px';
        wrapper.style.bottom = 'auto';
      }
    }

    const active = this.document.activeElement;
    if (!this.isInScope(active) && !wrapper.contains(active)) {
      wrapper.focus({ preventScroll: true });
    }
  }

  private fitViewport(wrapper: HTMLElement, panel?: DOMRect): void {
    const viewport = this.window.visualViewport;
    const width = viewport?.width ?? this.window.innerWidth;
    const height = viewport?.height ?? this.window.innerHeight;
    const y = viewport?.offsetTop ?? 0;
    const target = this.target?.getBoundingClientRect();
    const verticalSpace = target
      ? Math.max(
          Math.min(target.top, panel?.top ?? target.top) - y,
          y + height - Math.max(target.bottom, panel?.bottom ?? target.bottom),
        )
      : height;
    // Let the card scroll on a short phone viewport instead of covering the field.
    const limit =
      target && this.step?.interactive && (width < 600 || panel)
        ? Math.max(100, verticalSpace - 26)
        : height;
    wrapper.style.setProperty('--practice-viewport-height', Math.min(height - 16, limit) + 'px');
    wrapper.style.setProperty('--practice-viewport-width', width + 'px');
  }

  private clamp(start: number, offset: number, size: number, length: number): number {
    const margin = 8;
    return Math.max(offset + margin, Math.min(start, offset + size - length - margin));
  }

  private raiseAboveDialog(wrapper: HTMLElement): void {
    // CDK dialogs use the browser's top layer. Lift Driver's own SVG and card above
    // the dialog while keeping lookup popovers opened later in their normal layer.
    const cdkDialog = this.target
      ? this.target.closest('.cdk-overlay-popover:has(mat-dialog-container, cdk-dialog-container)')
      : this.document.querySelector(
          '.cdk-overlay-popover:has(mat-dialog-container, cdk-dialog-container)',
        );
    const overlay = this.document.querySelector('.driver-overlay');
    if (cdkDialog && overlay && 'showPopover' in this.topLayer) {
      if (!this.topLayer.isConnected) {
        this.topLayer.setAttribute('popover', 'manual');
        this.document.body.append(this.topLayer);
        this.topLayer.showPopover();
      } else if (cdkDialog !== this.dialogLayer) {
        this.topLayer.hidePopover();
        this.topLayer.showPopover();
      }
      if (overlay.parentElement !== this.topLayer) this.topLayer.append(overlay);
      if (!wrapper.hasAttribute('popover')) {
        wrapper.setAttribute('popover', 'manual');
        wrapper.showPopover();
      }
    } else {
      wrapper.removeAttribute('popover');
      if (overlay?.parentElement === this.topLayer) this.document.body.append(overlay);
      this.topLayer.remove();
    }
    this.dialogLayer = cdkDialog;
  }

  private allowedElements(): HTMLElement[] {
    if (!this.step?.interactive) return [];
    return [
      ...(this.step.extraTargets ?? []).filter((element) => element.isConnected),
      ...this.linkedPanels(),
    ];
  }

  private linkedPanels(): HTMLElement[] {
    if (!this.target?.isConnected) return [];
    const selector = '[aria-expanded="true"][aria-controls]';
    const controls = [this.target, ...(this.step?.extraTargets ?? [])].flatMap((element) => [
      ...(element.matches(selector) ? [element] : []),
      ...element.querySelectorAll<HTMLElement>(selector),
    ]);
    return controls.flatMap((control) =>
      (control.getAttribute('aria-controls') ?? '').split(/\s+/).flatMap((id) => {
        const panel = this.document.getElementById(id)?.closest<HTMLElement>('.cdk-overlay-pane');
        return panel ? [panel] : [];
      }),
    );
  }

  private isInScope(node: EventTarget | null): boolean {
    if (!(node instanceof Node)) return false;
    if (this.popover?.wrapper.contains(node)) return true;
    return (
      !!this.step?.interactive &&
      (!!this.target?.contains(node) || this.allowedElements().some((root) => root.contains(node)))
    );
  }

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

  private readonly guardKey = (event: KeyboardEvent) => {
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
