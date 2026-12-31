import { DOCUMENT } from '@angular/common';
import { Injectable, inject, signal } from '@angular/core';

export type ReadingSize = 'normal' | 'large' | 'larger';
export type ReadingFont = 'default' | 'sans' | 'serif';
interface ReadingPreferences {
  size: ReadingSize;
  font: ReadingFont;
}
const STORAGE_KEY = 'catworld.reading-preferences';
const DEFAULTS: ReadingPreferences = { size: 'normal', font: 'default' };

@Injectable({ providedIn: 'root' })
export class ReadingPreferencesService {
  private readonly document = inject(DOCUMENT);
  private readonly current = signal<ReadingPreferences>(this.read());
  readonly preferences = this.current.asReadonly();

  constructor() {
    this.apply(this.current());
  }

  setSize(size: ReadingSize): void {
    this.update({ ...this.current(), size });
  }
  setFont(font: ReadingFont): void {
    this.update({ ...this.current(), font });
  }
  reset(): void {
    this.update({ ...DEFAULTS });
  }

  private update(preferences: ReadingPreferences): void {
    this.current.set(preferences);
    this.apply(preferences);
    try {
      this.document.defaultView?.localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
    } catch {
      /* The choice remains active for this session. */
    }
  }

  private apply(preferences: ReadingPreferences): void {
    this.document.documentElement.dataset['readingSize'] = preferences.size;
    this.document.documentElement.dataset['readingFont'] = preferences.font;
  }

  private read(): ReadingPreferences {
    try {
      const stored = JSON.parse(
        this.document.defaultView?.localStorage.getItem(STORAGE_KEY) ?? 'null',
      );
      if (
        stored &&
        ['normal', 'large', 'larger'].includes(stored.size) &&
        ['default', 'sans', 'serif'].includes(stored.font)
      )
        return { size: stored.size, font: stored.font };
    } catch {
      /* Use defaults if storage is unavailable or invalid. */
    }
    return { ...DEFAULTS };
  }
}
