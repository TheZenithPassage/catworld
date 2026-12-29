import type { StayQuoteDraft } from '../../models/stay-quote.model';

export class QuoteAction {
  private started: {
    target: EventTarget | null;
    type: string;
    quote: StayQuoteDraft | null;
  } | null = null;

  constructor(private readonly currentQuote: () => StayQuoteDraft | null) {}

  start(event: PointerEvent | KeyboardEvent): true | undefined {
    if ('key' in event) {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      if (event.repeat) {
        event.preventDefault();
        return;
      }
    }
    this.started = { target: event.currentTarget, type: event.type, quote: this.currentQuote() };
    return true;
  }

  changed(event?: MouseEvent): boolean {
    const started = this.started;
    this.started = null;
    // A calculation can finish between pointerdown or keydown and click.
    return (
      !!started &&
      !!event &&
      started.target === event.currentTarget &&
      started.type === (event.detail ? 'pointerdown' : 'keydown') &&
      started.quote !== this.currentQuote()
    );
  }
}
