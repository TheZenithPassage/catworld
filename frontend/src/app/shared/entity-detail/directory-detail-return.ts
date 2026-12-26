// A directory refresh can outlast the dialog's native focus restoration.
export class DirectoryDetailReturn {
  constructor(
    private readonly recordId: string,
    private readonly trigger: EventTarget | null | undefined,
    private readonly search: () => HTMLInputElement | undefined,
  ) {}

  replacing(items: readonly { id: string }[]): void {
    if (items.some((item) => item.id === this.recordId)) return;
    if (this.trigger instanceof HTMLElement) {
      const active = this.trigger.ownerDocument.activeElement;
      if (this.trigger.contains(active)) this.search()?.focus();
    }
  }

  closed(): void {
    if (!(this.trigger instanceof HTMLElement) || this.trigger.isConnected) return;
    const document = this.trigger.ownerDocument;
    if (document.activeElement === document.body) this.search()?.focus();
  }
}
