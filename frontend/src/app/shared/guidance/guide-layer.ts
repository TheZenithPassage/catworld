import { A11yModule } from '@angular/cdk/a11y';
import {
  Component,
  DestroyRef,
  ElementRef,
  afterRenderEffect,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { Guidance, HelpPoint } from './guidance';
import { HelpSymbol } from './help-symbol';
import { HelpTopic } from './guidance.translations';

interface Marker {
  point: HelpPoint;
  left: number;
  top: number;
}

@Component({
  selector: 'app-guide-layer',
  imports: [HelpSymbol, A11yModule, MatButton, MatCheckbox],
  templateUrl: './guide-layer.html',
  styleUrl: './guide-layer.scss',
  host: { '(document:keydown.escape)': 'escape($event)' },
})
export class GuideLayer {
  readonly guide = inject(Guidance);
  readonly copy = this.guide.text;
  readonly points = signal<HelpPoint[]>([]);
  readonly markers = signal<Marker[]>([]);
  readonly card = viewChild<ElementRef<HTMLElement>>('card');
  readonly halo = viewChild<ElementRef<HTMLElement>>('halo');
  readonly steps = computed(() => {
    const order = this.guide.presentation()?.topics ?? [];
    const points = this.points();
    return order.map((key) => points.find((p) => p.topic === key)).filter((p) => !!p);
  });
  readonly selected = computed(() => {
    const mode = this.guide.mode();
    if (mode === 'markers' || mode === 'welcome') return undefined;
    const points = mode === 'tour' ? this.steps() : this.points();
    return (
      points.find((p) => p.topic === this.guide.current()) ??
      (mode === 'tour' ? points[0] : undefined)
    );
  });
  readonly index = computed(() => this.steps().findIndex((p) => p === this.selected()));
  private frame = 0;
  private focusMarker = false;
  private readonly host: HTMLElement = inject(ElementRef).nativeElement;
  private last?: HTMLElement;

  constructor() {
    inject(MatDialog)
      .afterOpened?.pipe(takeUntilDestroyed())
      .subscribe(() => this.guide.close(false));
    effect((cleanup) => {
      const session = this.guide.presentation();
      if (!session) {
        this.last = undefined;
        this.focusMarker = false;
        this.points.set([]);
        this.markers.set([]);
        return;
      }
      this.guide.revision();
      if (this.guide.mode() === 'markers' && !untracked(this.markers).length)
        this.focusMarker = true;
      const observer = new ResizeObserver(this.schedule);
      observer.observe(document.body);
      for (const { element } of this.guide.available()) observer.observe(element);
      window.addEventListener('resize', this.schedule);
      document.addEventListener('scroll', this.schedule, true);
      this.schedule();
      cleanup(() => {
        observer.disconnect();
        window.removeEventListener('resize', this.schedule);
        document.removeEventListener('scroll', this.schedule, true);
        cancelAnimationFrame(this.frame);
      });
    });
    afterRenderEffect((cleanup) => {
      const card = this.card()?.nativeElement;
      const target = this.selected()?.element;
      const halo = this.halo()?.nativeElement;
      if (!card || !target || !halo) return;
      const previous = this.last;
      if (target !== previous) {
        this.last = target;
        // Bring the whole example into view before highlighting the smaller target.
        const group = this.selected()?.container ?? target;
        const bounds = group.getBoundingClientRect();
        if (bounds.top < 14 || bounds.bottom > innerHeight - 80)
          group.scrollIntoView({ block: 'center', behavior: 'instant' });
        card.scrollTop = 0;
        card.focus({ preventScroll: true });
      }
      this.position(card, halo, target);
      if (previous !== target) {
        halo.getAnimations().forEach((a) => a.cancel());
        if (
          previous &&
          (target.contains(previous) || previous.contains(target)) &&
          !window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ) {
          halo.animate(
            [
              this.outline(previous.getBoundingClientRect()),
              this.outline(target.getBoundingClientRect()),
            ],
            { duration: 420, easing: 'cubic-bezier(.2,.7,.25,1)' },
          );
        }
      }
      const observer = new ResizeObserver(this.schedule);
      observer.observe(card);
      cleanup(() => observer.disconnect());
    });
    inject(DestroyRef).onDestroy(() => cancelAnimationFrame(this.frame));
  }

  private readonly schedule = () => {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => {
      if (!this.guide.presentation()) return;
      const points = this.guide.available(this.guide.mode() === 'markers');
      this.points.set(points);
      if (this.guide.mode() === 'tour' && !this.steps().length) {
        this.guide.close();
        return;
      }
      if (this.guide.mode() === 'point' && !this.selected()) this.showMarkers();
      if (this.guide.mode() === 'markers') {
        const markers: Marker[] = [];
        for (const point of points) {
          const rect = point.element.getBoundingClientRect();
          if (rect.bottom < 0 || rect.top > innerHeight || rect.right < 0 || rect.left > innerWidth)
            continue;
          const small = rect.width < 72 || rect.height < 36;
          const roomInside = point.element.matches('a,button') && rect.width >= 144;
          const beside = rect.width < 72 && rect.left > 34 ? rect.left - 32 : rect.right + 1;
          const left = Math.max(
            2,
            Math.min(
              document.documentElement.clientWidth - 34,
              small ? beside : rect.right - (roomInside ? 30 : 14),
            ),
          );
          let top = Math.max(
            2,
            small || roomInside ? rect.top + rect.height / 2 - 15 : rect.top - 14,
          );
          for (const prior of markers) {
            if (Math.abs(prior.left - left) < 34 && Math.abs(prior.top - top) < 34)
              top = prior.top + 34;
          }
          markers.push({ point, left, top });
        }
        this.markers.set(markers);
        if (this.focusMarker) {
          this.focusMarker = false;
          requestAnimationFrame(() => {
            const topic = this.guide.current();
            const wanted = topic
              ? this.host.querySelector<HTMLButtonElement>('[data-topic="' + topic + '"]')
              : null;
            (
              wanted ?? this.host.querySelector<HTMLButtonElement>('.guide-marker, .guide-hide')
            )?.focus({ preventScroll: true });
          });
        }
      }
      const card = this.card()?.nativeElement,
        halo = this.halo()?.nativeElement,
        target = this.selected()?.element;
      if (card && halo && target) this.position(card, halo, target);
    });
  };

  private position(card: HTMLElement, halo: HTMLElement, target: HTMLElement): void {
    const box = target.getBoundingClientRect();
    const width = document.documentElement.clientWidth,
      height = window.innerHeight;
    const gap = 14,
      margin = 8;
    const w = card.offsetWidth;
    const space = Math.max(box.top, height - box.bottom) - gap - margin;
    // Keep an edge of the highlighted control visible, even with text zoom or a short viewport.
    const beside = Math.max(box.left, width - box.right) >= w + gap + margin;
    card.style.maxHeight =
      Math.min(height - 2 * margin, beside ? height : Math.max(130, space)) + 'px';
    const h = card.offsetHeight;
    const above = box.top - gap,
      below = height - box.bottom - gap;
    const after = width - box.right - gap - w >= margin;
    const before = box.left - gap - w >= margin;
    const side = Math.max(above, below) < h + margin && (after || before);
    const left = side
      ? after
        ? box.right + gap
        : box.left - gap - w
      : box.left + (box.width - w) / 2;
    const top = side
      ? box.top + (box.height - h) / 2
      : below >= h + margin || below >= above
        ? box.bottom + gap
        : box.top - gap - h;
    Object.assign(halo.style, this.outline(box));
    Object.assign(card.style, {
      left: Math.max(margin, Math.min(width - w - margin, left)) + 'px',
      top: Math.max(margin, Math.min(height - h - margin, top)) + 'px',
    });
  }

  private outline(box: DOMRect) {
    return {
      left: box.left - 4 + 'px',
      top: box.top - 4 + 'px',
      width: box.width + 8 + 'px',
      height: box.height + 8 + 'px',
    };
  }

  body(point: HelpPoint): string {
    const topics = this.copy().topics;
    const item = this.points().find((p) => p.container === point.element);
    return (item && topics[item.topic].groupBody) ?? topics[point.topic].body;
  }

  title(point: HelpPoint): string {
    return this.copy().topics[point.topic].title.replace('{example}', () => point.example ?? '');
  }
  explain(topic: HelpTopic): void {
    this.guide.current.set(topic);
    this.guide.mode.set('point');
  }
  step(offset: number): void {
    const next = this.steps()[this.index() + offset];
    if (next) this.guide.current.set(next.topic);
    else this.guide.close();
  }
  showMarkers(): void {
    this.last = undefined;
    this.focusMarker = true;
    this.guide.mode.set('markers');
    this.schedule();
  }
  dismiss(): void {
    if (this.guide.mode() === 'point') this.showMarkers();
    else this.guide.close();
  }
  escape(event: Event): void {
    if (!this.guide.presentation() || event.defaultPrevented) return;
    event.preventDefault();
    this.dismiss();
  }
}
