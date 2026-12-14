import {
  Directive,
  ElementRef,
  Injectable,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { GUIDE_TEXT, HelpTopic } from './guidance.translations';

export interface HelpPoint {
  element: HTMLElement;
  topic: HelpTopic;
  example?: string;
}

export interface Presentation {
  origin: HTMLButtonElement;
  topics: readonly HelpTopic[];
  task?: { label: string; start: () => void };
  automatic?: boolean;
  disable?: (disabled: boolean) => void;
}

@Injectable({ providedIn: 'root' })
export class Guidance {
  private readonly i18n = inject(I18nService);
  readonly text = computed(() => GUIDE_TEXT[this.i18n.language()](this.i18n.text()));
  private readonly points = new Map<HTMLElement, HelpPoint>();
  readonly revision = signal(0);
  readonly presentation = signal<Presentation | null>(null);
  readonly mode = signal<'tour' | 'markers' | 'point'>('markers');
  readonly current = signal<HelpTopic | null>(null);

  // The host control owns its lifetime. Vendor integrations can use their mount hooks.
  register(element: HTMLElement, topic: HelpTopic, example?: string): void {
    this.points.set(element, { element, topic, example });
    if (this.presentation()) this.revision.update((n) => n + 1);
  }

  remove(element: HTMLElement): void {
    if (this.points.delete(element) && this.presentation()) this.revision.update((n) => n + 1);
  }

  available(inViewport = false): HelpPoint[] {
    const seen = new Set<HelpTopic>();
    return [...this.points.values()].filter(({ element, topic }) => {
      if (
        seen.has(topic) ||
        !element.isConnected ||
        !element.getClientRects().length ||
        getComputedStyle(element).visibility !== 'visible'
      )
        return false;
      if (inViewport) {
        const rect = element.getBoundingClientRect();
        if (rect.top < 0 || rect.top > innerHeight - 32 || rect.right < 0 || rect.left > innerWidth)
          return false;
      }
      seen.add(topic);
      return true;
    });
  }

  begin(presentation: Presentation, mode: 'tour' | 'markers'): void {
    this.current.set(null);
    this.mode.set(mode);
    this.presentation.set(presentation);
  }

  close(restore = true): void {
    const previous = this.presentation();
    this.presentation.set(null);
    if (restore && previous?.origin.isConnected) previous.origin.focus({ preventScroll: true });
  }
}

@Directive({ selector: '[cwHelp]' })
export class HelpTarget {
  readonly cwHelp = input.required<HelpTopic>();
  readonly helpExample = input<string>();
  constructor() {
    const service = inject(Guidance);
    const el = inject(ElementRef<HTMLElement>).nativeElement;
    effect((cleanup) => {
      const topic = this.cwHelp();
      const example = this.helpExample();
      untracked(() => service.register(el, topic, example));
      cleanup(() => untracked(() => service.remove(el)));
    });
  }
}

@Injectable({ providedIn: 'root' })
export class HelpPreferences {
  private readonly memory = new Map<string, boolean>();

  private read(key: string): boolean {
    if (this.memory.has(key)) return !!this.memory.get(key);
    try {
      return localStorage.getItem(key) === '1';
    } catch {
      return false;
    }
  }

  private write(key: string, value: boolean): void {
    this.memory.set(key, value);
    try {
      localStorage.setItem(key, value ? '1' : '0');
    } catch {
      /* Keep this session usable. */
    }
  }

  private key(user: string, setting: string): string {
    return 'catworld.help.' + encodeURIComponent(user) + '.' + setting;
  }

  disabled(user: string): boolean {
    return this.read(this.key(user, 'disabled'));
  }
  setDisabled(user: string, value: boolean): void {
    this.write(this.key(user, 'disabled'), value);
  }

  firstVisit(user: string, section: string): boolean {
    const key = this.key(user, 'seen.' + section);
    if (this.disabled(user) || this.read(key)) return false;
    this.write(key, true);
    return true;
  }
}
