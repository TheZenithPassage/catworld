import type { PracticeScope } from './practice-history';

export type Scenario =
  | 'desk'
  | 'family'
  | 'family-second'
  | 'reply'
  | 'review-second'
  | 'family-complete'
  | 'finance'
  | 'deposit'
  | 'agreed'
  | 'settled';

export interface Exercise {
  /** Stable checkpoint. A task may cross routes and have several instructions. */
  id: string;
  section: PracticeScope;
  episode: string;
  adminOnly?: boolean;
  staffOnly?: boolean;
  /** Additional Help-only replay of this task. */
  drill?: PracticeScope;
  /** Set to true for tasks offered only from Help. */
  optional?: boolean;
  /** desk is always available. Further prerequisites are reconstructed on entry. */
  scenario?: Scenario;
  /** Entry URL for normal navigation and for recovery. */
  route: (ctx: LessonContext) => string;
  /** Show the real sidebar (or More) for entry when this is a top-level destination. */
  navigate?: boolean;
  title: { es: string; en: string };
  steps: (ctx: LessonContext) => Instruction[];
}

export interface LessonContext {
  data: Record<string, string>;
  date: string;
  admin: boolean;
  es: boolean;
  /** Return visible element by data-practice attribute. */
  find: (name: string) => HTMLElement | null;
  /** Current route including query string. */
  url: () => string;
}

export type Target = string | (() => HTMLElement | null | undefined);

/** What the guide presents, independent of how it enters or leaves the screen. */
export type PracticePresentation = 'intro' | 'success' | 'panorama' | 'finish';

/** A fresh cue belongs to an observed result, never to its saved checkpoint. */
export type PracticeGesture =
  | { kind: 'rest' | 'recognize' | 'together' | 'wave' }
  | { kind: 'point'; reference: (target: HTMLElement) => HTMLElement | null };

export interface Instruction {
  title?: string;
  body: string;
  /** Semantic data-practice key, or a dynamic resolver for records/overlays. */
  target?: Target;
  /** Facts to read alongside the target. Only extra grants additional interaction. */
  context?: Target[];
  extra?: Target[];
  /** While this recovery control is present, guide it without completing the instruction. */
  recovery?: { target: Target; body: string; pending?: Target };
  /** A missing optional explanation is omitted once the page is ready. */
  optional?: boolean;
  /** Explanations have Continue. Actions must supply a real result. */
  done?: () => boolean;
  skipIf?: () => boolean;
  /** Advance on successful HTTP mutation, optionally reading the response into lesson state. */
  saved?: { method: string; path: RegExp; accept?: (body: unknown) => boolean };
  /** Expected internal destinations during this action, e.g. /owners/new, /stays/:id/edit. */
  routes?: string[];
  /** For synthetic secondary fields only; return false until ready. */
  setup?: () => boolean | void;
  presentation?: PracticePresentation;
  gesture?: PracticeGesture;
  /** Custom explanatory action caption. */
  action?: string;
}
