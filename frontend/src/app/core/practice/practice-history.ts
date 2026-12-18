import { Injectable } from '@angular/core';

// Separate from application releases. Change only when the lesson warrants another invitation.
const EDUCATIONAL_VERSION = 1;
export type PracticeEnd = 'declined' | 'exited' | 'completed';
export type PracticeScope = 'full' | 'calendar';
export interface PracticeCheckpoint {
  scope: PracticeScope;
  episode: string;
  pending: string;
  referenceDate: string;
}

@Injectable({ providedIn: 'root' })
export class PracticeHistory {
  private readonly memory = new Map<string, string>();

  read(username: string): 'invite' | 'ordinary' | PracticeCheckpoint {
    const key = this.key(username);
    try {
      const value = this.memory.get(key) ?? localStorage.getItem(key);
      if (!value) return 'invite';
      const saved = JSON.parse(value);
      if (saved?.version !== EDUCATIONAL_VERSION) return 'invite';
      if (['declined', 'exited', 'completed'].includes(saved.status)) return 'ordinary';
      if (
        saved.status !== 'active' ||
        !['calendar', 'full'].includes(saved.scope) ||
        typeof saved.episode !== 'string' ||
        typeof saved.pending !== 'string' ||
        typeof saved.referenceDate !== 'string'
      )
        return 'invite';
      return saved as PracticeCheckpoint;
    } catch {
      return 'invite';
    }
  }

  save(username: string, outcome: PracticeEnd | PracticeCheckpoint) {
    const key = this.key(username);
    const value = JSON.stringify(
      typeof outcome === 'string'
        ? { version: EDUCATIONAL_VERSION, status: outcome }
        : {
            version: EDUCATIONAL_VERSION,
            status: 'active',
            scope: outcome.scope,
            episode: outcome.episode,
            pending: outcome.pending,
            referenceDate: outcome.referenceDate,
          },
    );
    try {
      localStorage.setItem(key, value);
      this.memory.delete(key);
    } catch {
      this.memory.set(key, value);
    }
  }

  private key(username: string) {
    if (!username.trim()) throw new Error('Practice requires an authenticated account');
    return 'catworld.practice.' + encodeURIComponent(username);
  }
}
