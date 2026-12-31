import { NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  signal,
  TemplateRef,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButton, MatIconButton } from '@angular/material/button';
import {
  MatDialog,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogRef,
  MatDialogState,
  MatDialogTitle,
} from '@angular/material/dialog';
import type { ErrorStateMatcher } from '@angular/material/core';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatError, MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatTabsModule } from '@angular/material/tabs';
import { Router, RouterLink } from '@angular/router';
import { finalize, map, Observable, of, switchMap } from 'rxjs';
import { AuthSessionService } from '../../core/auth/auth-session.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { PUBLIC_SITE_TRANSLATIONS } from '../../core/i18n/translations/public-site.translations';
import { STAY_MEMORIES_TRANSLATIONS } from '../../core/i18n/translations/stay-memories.translations';
import { PracticeAccess } from '../../core/practice/practice-access';
import { openDiscardChangesDialog } from '../../shared/discard-changes-dialog/discard-changes-dialog';
import { FormFeedback } from '../../shared/forms/form-field-error';
import { writeOutcomeUnconfirmed } from '../../shared/forms/write-outcome';
import { PermanentDeletionConfirmationDialog } from '../../shared/permanent-deletion/permanent-deletion-confirmation-dialog';
import { UiStateComponent } from '../../shared/ui-state/ui-state';
import { catPhotoErrorKey } from '../cats/utils/cat-photo-error';
import { CAT_PHOTO_ACCEPT, catPhotoFileError } from '../cats/utils/cat-photo-file';
import {
  PublicSiteApiService,
  PublicSiteGuideDraft,
  PublicSiteManifest,
  PublicSitePhoto,
  PublicSiteText,
  VersionedPublicSiteManifest,
} from './public-site-api.service';
import {
  GUIDE_ARTWORK,
  GUIDE_TABS,
  GUIDE_TEXT_MAX,
  GUIDE_TITLE_MAX,
  GuideArtwork,
  GuideCopy,
  guideImages,
  GuidePresentation,
  GuideSection,
  guideSections,
  GuideTab,
  updatePublishedGuide,
} from './public-site-guide';
import { PublicSiteGuidePreview, PublicSiteGuidePreviewData } from './public-site-guide-preview';
import { PublicSiteMemoriesDialog } from './public-site-memories-dialog';
import { PublicSitePhotoThumbnail } from './public-site-photo-thumbnail';

const TEXT_FIELDS = [
  { key: 'descriptor', max: 120, rows: 1 },
  { key: 'introduction', max: 600, rows: 4 },
  { key: 'placeTitle', max: 120, rows: 1 },
  { key: 'placeDescription', max: 3000, rows: 4 },
] as const satisfies readonly { key: keyof PublicSiteText; max: number; rows: number }[];
const ALT_MAX_LENGTH = 240;
const MAX_GIF_BYTES = 2 * 1024 * 1024;
const GUIDE_SECTION_KINDS = ['feature', 'faq', 'things', 'gallery'] as const;
const SITE_LABEL_MIN_WIDTH_REM = 21;
const SECTION_LABEL_MIN_WIDTH_REM = 12;

interface PhotoDraft {
  id?: string;
  file: File;
  alt: string;
}

type WriteAction = 'guide' | 'photo' | 'remove';
type ErrorKey = keyof (typeof PUBLIC_SITE_TRANSLATIONS)['es']['errors'];
type FileIssue = { key: ErrorKey; pendingChoice?: boolean };
type GuideSubject = GuideSection | GuidePresentation;

const GUIDE_UPLOAD_ERRORS = new Set<ErrorKey>([
  'guideMediaSize',
  'gifSize',
  'gifDimensions',
  'gifFrames',
  'illustrationFormat',
  'photoDimensions',
  'invalidIllustration',
]);

function guideSnapshot(draft: PublicSiteGuideDraft): string {
  const { packing, arrival } = draft.guide;
  return JSON.stringify({
    ...draft,
    guide: {
      ...draft.guide,
      packing: { ...packing, text: packing.text ?? '' },
      arrival: { ...arrival, text: arrival.text ?? '' },
    },
  });
}

@Component({
  selector: 'app-public-site-editor',
  imports: [
    FormsModule,
    MatButton,
    MatDialogActions,
    MatDialogClose,
    MatDialogContent,
    MatDialogTitle,
    MatExpansionModule,
    MatError,
    MatFormField,
    MatHint,
    MatIconButton,
    MatInput,
    MatLabel,
    MatTabsModule,
    NgTemplateOutlet,
    PublicSitePhotoThumbnail,
    RouterLink,
    UiStateComponent,
  ],
  templateUrl: './public-site-editor.html',
  styleUrl: './public-site-editor.scss',
  host: {
    '(window:beforeunload)': 'beforeUnload($event)',
    '(window:pointerup)': 'releasePointerFocus()',
    '(window:pointercancel)': 'releasePointerFocus()',
    '(window:blur)': 'releasePointerFocus()',
  },
})
export class PublicSiteEditor {
  private readonly api = inject(PublicSiteApiService);
  private readonly auth = inject(AuthSessionService);
  private readonly practice = inject(PracticeAccess, { optional: true });
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialog = inject(MatDialog);
  private readonly i18n = inject(I18nService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly feedback = new FormFeedback();
  private pointerFocus = false;
  private pointerSequence = 0;
  private memoriesRef?: MatDialogRef<PublicSiteMemoriesDialog>;
  private correctionOrigin: Element | null = null;
  private readonly savedGuide = signal<{ snapshot: string; revision: string } | null>(null);
  private readonly toolbar = viewChild<ElementRef<HTMLElement>>('toolbar');
  private readonly guideEditor = viewChild<ElementRef<HTMLElement>>('guideEditor');
  private readonly guideWidthInRem = signal(Infinity);
  private readonly removalDialog =
    viewChild.required<TemplateRef<{ $implicit: string }>>('removal');
  private readonly uploads = new Map<string, File>();
  private nextUpload = 0;

  protected readonly text = computed(() => PUBLIC_SITE_TRANSLATIONS[this.i18n.language()]);
  protected readonly memoriesText = computed(
    () => STAY_MEMORIES_TRANSLATIONS[this.i18n.language()],
  );
  protected readonly canManageMemories = computed(
    () => this.auth.hasRole('ADMIN') && !this.practice?.active(),
  );
  protected readonly title = computed(() => this.i18n.text().app.nav.publicSite);
  protected readonly compactSiteFields = computed(
    () => this.guideWidthInRem() < SITE_LABEL_MIN_WIDTH_REM,
  );
  protected readonly compactGuideFields = computed(
    () => this.guideWidthInRem() < SECTION_LABEL_MIN_WIDTH_REM,
  );
  protected readonly fields = TEXT_FIELDS.map((field) => ({
    ...field,
    matcher: this.textMatcher(field.max),
  }));
  protected readonly altMax = ALT_MAX_LENGTH;
  protected readonly photoAccept = CAT_PHOTO_ACCEPT;
  protected readonly illustrationAccept = `${CAT_PHOTO_ACCEPT},.gif,image/gif`;
  protected readonly tabs = GUIDE_TABS;
  protected readonly sectionKinds = GUIDE_SECTION_KINDS;
  protected readonly artwork = GUIDE_ARTWORK;
  protected readonly guideTitleMax = GUIDE_TITLE_MAX;
  protected readonly guideTextMax = GUIDE_TEXT_MAX;
  protected readonly welcomeFields = this.fields.slice(0, 2);
  protected readonly galleryFields = this.fields.slice(2);
  protected readonly draft = signal<PublicSiteGuideDraft | null>(null);
  protected readonly currentTab = signal<GuideTab>('home');
  protected readonly openedTabs = new Set<GuideTab>(['home']);
  protected readonly nextSectionKind = signal<GuideSection['kind']>('feature');
  protected readonly expanded = new WeakSet<GuideSubject>();
  protected readonly closedOpenings = new Set<GuideTab>();
  protected hiddenGalleryOpen = false;
  protected readonly guideTitleMatcher = this.textMatcher(GUIDE_TITLE_MAX);
  protected readonly guideTextMatcher = this.textMatcher(GUIDE_TEXT_MAX);
  protected readonly optionalGuideTextMatcher = this.textMatcher(GUIDE_TEXT_MAX, false);
  protected readonly photoAltMatcher = this.textMatcher(ALT_MAX_LENGTH, false);
  protected readonly illustrationErrors = signal(new Map<GuideCopy, FileIssue>());
  protected readonly photos = signal<PublicSitePhoto[]>([]);
  protected readonly photoDraft = signal<PhotoDraft | null>(null);
  protected readonly loadError = signal<ErrorKey | null>(null);
  protected readonly guideError = signal<{ key: ErrorKey; uploadIds?: string[] } | null>(null);
  protected readonly guideSaved = signal(false);
  protected readonly invalidTab = signal<GuideTab | null>(null);
  protected readonly photoError = signal<(FileIssue & { id?: string }) | null>(null);
  protected readonly photoSaved = signal<'photoSaved' | 'photoRemoved' | null>(null);
  protected readonly writing = signal<WriteAction | null>(null);
  protected readonly confirmingRemoval = signal(false);
  protected readonly guideChanged = computed(() => {
    const draft = this.draft();
    return !!draft && this.savedGuide()?.snapshot !== guideSnapshot(draft);
  });
  protected readonly canEdit = computed(() => !this.writing() && !this.confirmingRemoval());
  protected readonly canPublish = computed(
    () => this.guideChanged() && this.canEdit() && this.guideError()?.key !== 'guideConflict',
  );

  constructor() {
    effect((onCleanup) => {
      const editor = this.guideEditor()?.nativeElement;
      const toolbar = this.toolbar()?.nativeElement;
      if (!editor || !toolbar || typeof ResizeObserver === 'undefined') return;

      const observer = new ResizeObserver(() => {
        const root = editor.ownerDocument.documentElement;
        const pixelsPerRem = Number.parseFloat(getComputedStyle(root).fontSize);
        const width = editor.getBoundingClientRect().width;
        if (pixelsPerRem > 0 && width > 0) {
          this.guideWidthInRem.set(width / pixelsPerRem);
        }
        this.host.style.setProperty('--editor-toolbar-height', `${toolbar.offsetHeight}px`);
      });
      observer.observe(editor);
      observer.observe(toolbar);
      onCleanup(() => observer.disconnect());
    });
    this.load();
  }

  canLeave(): boolean | Observable<boolean> {
    if (!this.auth.hasRole('ADMIN')) return true;
    const memories = this.memoriesRef;
    if (
      memories?.getState() === MatDialogState.OPEN &&
      this.router.currentNavigation()?.trigger === 'popstate'
    ) {
      if (!memories.disableClose) memories.close();
      return false;
    }
    if (this.writing() || this.confirmingRemoval()) return false;
    if (!this.guideChanged() && !this.photoDraft()) return true;
    return openDiscardChangesDialog(this.dialog)
      .afterClosed()
      .pipe(map((discard) => discard === true));
  }

  protected markPointerFocus(): void {
    this.pointerFocus = true;
    this.pointerSequence++;
  }

  protected releasePointerFocus(): void {
    // Some browsers focus on release; keep the pressed target still through the click.
    const sequence = this.pointerSequence;
    this.host.ownerDocument.defaultView?.requestAnimationFrame(() => {
      if (sequence === this.pointerSequence) this.pointerFocus = false;
    });
  }

  protected revealFocusedControl(event: FocusEvent): void {
    if (this.pointerFocus) return;
    const control = event.target;
    if (!(control instanceof HTMLElement)) return;
    const win = control.ownerDocument.defaultView;
    // WebKit can scroll a focused field beneath the sticky toolbar (or above
    // the viewport on a phone), even when scroll-margin is set.
    win?.requestAnimationFrame(() => {
      const toolbar = this.toolbar()?.nativeElement;
      if (!toolbar || this.pointerFocus || control.ownerDocument.activeElement !== control) return;
      const viewportTop = win.visualViewport?.offsetTop ?? 0;
      const toolbarBottom =
        win.getComputedStyle(toolbar).position === 'sticky'
          ? toolbar.getBoundingClientRect().bottom
          : viewportTop;
      const top = (control.closest('.field-stack') ?? control).getBoundingClientRect().top;
      const visibleTop = Math.max(viewportTop, toolbarBottom);
      if (top < visibleTop) win.scrollBy(0, top - visibleTop - 8);
    });
  }

  protected beforeUnload(event: BeforeUnloadEvent): void {
    if (this.writing() || this.guideChanged() || this.photoDraft()) event.preventDefault();
  }

  protected load(): void {
    this.loadError.set(null);
    this.api
      .getManifest()
      .pipe(
        switchMap((manifest) =>
          manifest.guide == null
            ? this.api.getDefaultGuide().pipe(map((guide) => ({ ...manifest, guide })))
            : of(manifest),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (manifest) => {
          this.setDraft(manifest);
          this.photos.set(manifest.photos);
        },
        error: (error: unknown) =>
          this.loadError.set(this.statusOf(error) === 403 ? 'forbidden' : 'load'),
      });
  }

  protected editText(key: keyof PublicSiteText, value: string): void {
    if (!this.canEdit()) return;
    const draft = this.draft();
    if (draft) draft[key] = value;
    this.markEdited();
  }

  protected saveGuide(): void {
    const draft = this.draft();
    const saved = this.savedGuide();
    if (!draft || !saved || !this.canPublish()) return;
    const invalidTab = this.findInvalidTab(draft);
    this.invalidTab.set(invalidTab);
    if (invalidTab) {
      this.showCorrection(invalidTab, draft);
      return;
    }

    this.guideError.set(null);
    this.runWrite('guide', this.api.saveGuide(draft, saved.revision, this.uploads), (manifest) => {
      this.setDraft(manifest);
      this.guideSaved.set(true);
    });
  }

  protected preview(): void {
    const draft = this.draft();
    if (!draft || !this.canEdit()) return;
    const preview = this.dialog.open<PublicSiteGuidePreview, PublicSiteGuidePreviewData>(
      PublicSiteGuidePreview,
      {
        width: '70rem',
        // A photo can open inside the frame before the preview entrance finishes.
        delayFocusTrap: false,
        maxWidth: 'min(96vw, 70rem)',
        data: {
          content: structuredClone({ ...draft, photos: this.photos() }),
          uploads: new Map(this.uploads),
          tab: this.currentTab(),
        },
      },
    );
    // A media request can end the session while the dialog still holds the draft.
    const unregister = this.destroyRef.onDestroy(() => preview.close());
    preview.afterClosed().subscribe(unregister);
  }

  protected openMemories(): void {
    if (!this.canManageMemories() || this.auth.idle.locked() || this.memoriesRef) return;
    const memories = this.dialog.open(PublicSiteMemoriesDialog, {
      panelClass: 'cw-full-dialog',
      width: '34rem',
      maxWidth: 'calc(100vw - 2rem)',
      maxHeight: 'calc(100dvh - 2rem)',
      autoFocus: 'first-heading',
      closeOnNavigation: false,
    });
    this.memoriesRef = memories;
    const unregister = this.destroyRef.onDestroy(() => memories.close());
    memories.afterClosed().subscribe(() => {
      this.memoriesRef = undefined;
      unregister();
    });
  }

  protected selectTab(tab: GuideTab): void {
    if (this.currentTab() === tab) return;
    if (tab !== this.invalidTab()) this.correctionOrigin = null;
    this.openedTabs.add(tab);
    this.currentTab.set(tab);
    this.nextSectionKind.set('feature');
  }

  protected sectionsFor(tab: GuideTab): GuideSection[] {
    return guideSections(this.draft()!.guide, tab);
  }

  protected sectionLabel(sections: GuideSection[], section: GuideSection, index: number): string {
    const name = (entry: GuideSection) =>
      (entry.kind === 'feature' && this.guideLabel(entry.title)) ||
      this.text().sectionKinds[entry.kind];
    const label = name(section);
    const peers = sections.filter((other) => other !== section && name(other) === label);
    if (!peers.length) return label;

    // Prefer a question that identifies this group even if its first question is shared.
    const details = (entry: GuideSection) => {
      if (entry.kind === 'gallery') return [];
      const copy =
        entry.kind === 'feature'
          ? [entry.text]
          : [...entry.items.map((item) => item.title), ...entry.items.map((item) => item.text)];
      return copy
        .map((value) => {
          const words = value.trim().replace(/\s+/g, ' ');
          return words.length > 64 ? words.slice(0, 63).trimEnd() + '…' : words;
        })
        .filter(Boolean);
    };
    const shared = new Set(peers.flatMap(details));
    const choices = details(section);
    const hint = choices.find((value) => !shared.has(value)) ?? choices[0] ?? '';
    return this.text().repeatedSection(index + 1, label, hint);
  }

  protected canAddGallery(tab: GuideTab): boolean {
    return tab === 'home' && !this.sectionsFor(tab).some((section) => section.kind === 'gallery');
  }

  protected addSection(tab: GuideTab): void {
    if (!this.canEdit()) return;
    const kind = this.nextSectionKind();
    if (kind === 'gallery' && !this.canAddGallery(tab)) return;
    const section: GuideSection =
      kind === 'feature'
        ? { kind, title: '', text: '' }
        : kind === 'gallery'
          ? { kind }
          : { kind, items: [] };
    this.sectionsFor(tab).push(section);
    this.expanded.add(section);
    this.nextSectionKind.set('feature');
    this.markEdited();
    this.focusAfterEdit(() =>
      this.host.querySelector<HTMLElement>(
        `[data-guide-tab="${tab}"] .guide-section:last-of-type :is(.text-form input, .add-item)`,
      ),
    );
  }

  protected addItem(items: GuidePresentation[], group: HTMLElement): void {
    if (!this.canEdit()) return;
    const item = { title: '', text: '' };
    items.push(item);
    this.expanded.add(item);
    this.markEdited();
    this.focusAfterEdit(() =>
      group.querySelector<HTMLElement>('.guide-item:last-of-type .text-form input'),
    );
  }

  protected move<T extends GuideSubject>(
    items: T[],
    index: number,
    step: number,
    event: MouseEvent,
  ): void {
    const trigger = event.currentTarget as HTMLButtonElement;
    const target = index + step;
    if (!this.canEdit() || target < 0 || target >= items.length) return;
    [items[index], items[target]] = [items[target], items[index]];
    this.markEdited();
    this.focusAfterEdit(() =>
      trigger.disabled
        ? trigger.parentElement?.querySelector<HTMLElement>('mat-expansion-panel-header')
        : trigger,
    );
  }

  protected removeSection(
    tab: GuideTab,
    section: GuideSection,
    sectionTitle: string,
    event: MouseEvent,
  ): void {
    this.removeFrom(
      this.sectionsFor(tab),
      section,
      section.kind === 'gallery'
        ? this.text().removeGalleryConfirmation
        : this.text().removeSectionConfirmation(sectionTitle),
      event,
    );
  }

  protected removeItem(
    items: GuidePresentation[],
    item: GuidePresentation,
    kind: 'faq' | 'things',
    event: MouseEvent,
  ): void {
    const subject = this.guideLabel(item.title) || this.text().itemNames[kind];
    this.removeFrom(items, item, this.text().removeItemConfirmation(subject), event);
  }

  protected guideLabel(title: string): string {
    const label = title.trim();
    return label.length > GUIDE_TITLE_MAX
      ? label.slice(0, GUIDE_TITLE_MAX - 1).trimEnd() + '…'
      : label;
  }

  protected editPresentation(entry: GuideCopy, key: 'title' | 'text', value: string): void {
    if (!this.canEdit()) return;
    entry[key] = value;
    this.markEdited();
  }

  protected chooseArt(entry: GuidePresentation, art: GuideArtwork | ''): void {
    if (!this.canEdit()) return;
    if (art) entry.art = art;
    else delete entry.art;
    delete entry.image;
    this.setIllustrationError(entry);
    this.markEdited();
  }

  protected pickIllustration(event: Event, entry: GuidePresentation): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || !this.canEdit()) return;

    const gif = file.type === 'image/gif' || /\.gif$/i.test(file.name);
    const reject = (key: ErrorKey) => {
      this.setIllustrationError(entry, key);
      this.focusAfterEdit(() =>
        input.closest('[data-feedback-group]')?.querySelector<HTMLElement>('[role="alert"]'),
      );
    };
    const photoError = gif ? null : catPhotoFileError(file);
    if (gif && file.size > MAX_GIF_BYTES) {
      return reject('gifSize');
    }
    if (photoError === 'localFileTooLarge') return reject('photoSize');
    if (photoError) return reject('illustrationFormat');
    if (!file.size) return reject('invalidIllustration');

    const id = `upload-${this.nextUpload++}`;
    this.uploads.set(id, file);
    delete entry.art;
    entry.image = { id, format: gif ? 'gif' : 'jpg' };
    this.setIllustrationError(entry);
    this.markEdited();
  }

  protected illustrationName(entry: GuidePresentation): string {
    const image = entry.image;
    if (!image) return '';
    return (
      this.uploads.get(image.id)?.name ??
      (image.format === 'gif' ? this.text().uploadedGif : this.text().uploadedImage)
    );
  }

  protected presentationValid(entry: GuideCopy, textRequired = true): boolean {
    return (
      !this.illustrationErrors().get(entry)?.pendingChoice &&
      this.validText(entry.title, GUIDE_TITLE_MAX) &&
      this.validText(entry.text ?? '', GUIDE_TEXT_MAX, textRequired)
    );
  }

  protected sectionValid(section: GuideSection): boolean {
    if (section.kind === 'gallery') {
      const draft = this.draft()!;
      return this.fields.slice(2).every(({ key, max }) => this.validText(draft[key], max));
    }
    return section.kind === 'feature'
      ? this.presentationValid(section)
      : section.items.every((item) => this.presentationValid(item));
  }

  protected pickPhoto(event: Event, photo?: PublicSitePhoto): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || this.writing() || this.confirmingRemoval()) return;

    const previous = this.photoDraft();
    if (previous && previous.id !== photo?.id) return;

    this.photoSaved.set(null);
    const error = catPhotoFileError(file);
    if (error || file.size === 0) {
      const key =
        error === 'localFileTooLarge' ? 'photoSize' : error ? 'photoFormat' : 'invalidPhoto';
      this.photoError.set({ key, id: photo?.id, pendingChoice: !!previous });
      if (previous) this.feedback.report('.photo-draft [role="alert"]');
      return;
    }

    this.photoError.set(null);
    this.photoDraft.set({ id: photo?.id, file, alt: previous?.alt ?? photo?.alt ?? '' });
  }

  protected editAlt(alt: string): void {
    if (this.writing()) return;
    this.photoDraft.update((draft) => (draft ? { ...draft, alt } : draft));
  }

  protected cancelPhoto(): void {
    const position = this.photoDraftPosition();
    this.photoDraft.set(null);
    this.photoError.set(null);
    this.focusAlbumControl(position);
  }

  private photoDraftPosition(): number {
    const id = this.photoDraft()?.id;
    return this.photos().findIndex((photo) => photo.id === id);
  }

  private focusAlbumControl(position: number): void {
    this.focusAfterEdit(() => {
      const doc = this.host.ownerDocument;
      if (doc.activeElement !== doc.body) return null;
      const album = this.host.querySelector('.album');
      const photos = album?.querySelectorAll<HTMLButtonElement>('.photo button:first-of-type');
      return (
        photos?.[position] ??
        photos?.[position - 1] ??
        album?.querySelector<HTMLButtonElement>('.section-header button')
      );
    });
  }

  protected savePhoto(): void {
    const draft = this.photoDraft();
    if (
      !draft ||
      this.photoError()?.pendingChoice ||
      draft.alt.length > this.altMax ||
      !this.canEdit()
    ) {
      return;
    }
    const position = this.photoDraftPosition();
    this.photoError.set(null);
    this.runWrite(
      'photo',
      this.api.savePhoto(draft.file, draft.alt, draft.id),
      () => {
        this.photoDraft.set(null);
        this.photoSaved.set('photoSaved');
        this.focusAlbumControl(position);
      },
      draft.id,
    );
  }

  protected confirmRemove(photo: PublicSitePhoto, position: number, event: MouseEvent): void {
    if (this.writing() || this.confirmingRemoval() || this.photoDraft()) return;
    const text = this.text();
    const trigger = event.currentTarget as HTMLButtonElement;
    this.confirmingRemoval.set(true);
    this.dialog
      .open<PermanentDeletionConfirmationDialog, unknown, boolean>(
        PermanentDeletionConfirmationDialog,
        {
          width: '30rem',
          data: {
            subject: text.photoLabel(position, photo.alt),
            extraDescription: text.removeConfirmation,
          },
        },
      )
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((confirmed) => {
        this.confirmingRemoval.set(false);
        if (confirmed !== true) {
          this.focusAfterEdit(() => trigger);
          return;
        }
        this.photoError.set(null);
        this.photoSaved.set(null);
        this.runWrite(
          'remove',
          this.api.deletePhoto(photo.id),
          () => {
            this.photoSaved.set('photoRemoved');
            this.focusAlbumControl(position - 1);
          },
          photo.id,
        );
      });
  }

  private setDraft(manifest: VersionedPublicSiteManifest): void {
    const { descriptor, introduction, placeTitle, placeDescription, guide, guideRevision } =
      manifest;
    if (!guide) {
      this.loadError.set('load');
      return;
    }
    const previousGuide = this.draft()?.guide;
    const draft = {
      descriptor,
      introduction,
      placeTitle,
      placeDescription,
      guide: previousGuide ? updatePublishedGuide(previousGuide, guide) : guide,
    };
    this.savedGuide.set({ snapshot: guideSnapshot(draft), revision: guideRevision });
    this.draft.set(draft);
    this.uploads.clear();
    this.illustrationErrors.set(new Map());
  }

  private markEdited(): void {
    this.correctionOrigin = null;
    const draft = this.draft();
    if (!draft) return;
    this.draft.set({ ...draft });
    if (this.invalidTab()) {
      this.invalidTab.set(this.guideChanged() ? this.findInvalidTab(draft) : null);
    }
    this.guideSaved.set(false);
    if (this.uploads.size) {
      const referenced = new Set(guideImages(draft.guide).map(({ id }) => id));
      for (const id of this.uploads.keys()) {
        if (!referenced.has(id)) this.uploads.delete(id);
      }
    }
    const error = this.guideError();
    if (!this.guideChanged() && error?.key !== 'guideConflict') {
      this.guideError.set(null);
      return;
    }
    if (!error?.uploadIds?.length) return;
    const remaining = error.uploadIds.filter((id) => this.uploads.has(id)).length;
    // A file error does not identify which of the submitted uploads caused it.
    const uploadsChanged =
      error.key === 'guideMediaSize' ? remaining < error.uploadIds.length : remaining === 0;
    if (uploadsChanged) this.guideError.set(null);
  }

  private showCorrection(tab: GuideTab, draft: PublicSiteGuideDraft): void {
    this.correctionOrigin = this.host.ownerDocument.activeElement;
    this.selectTab(tab);
    const openingInvalid =
      tab === 'home'
        ? this.welcomeFields.some(({ key, max }) => !this.validText(draft[key], max))
        : !this.presentationValid(draft.guide[tab], false);
    if (openingInvalid) {
      this.closedOpenings.delete(tab);
    } else {
      const section = this.sectionsFor(tab).find((entry) => !this.sectionValid(entry));
      if (section) {
        this.expanded.add(section);
        if ('items' in section) {
          const item = section.items.find((entry) => !this.presentationValid(entry));
          if (item) this.expanded.add(item);
        }
      } else {
        this.hiddenGalleryOpen = true;
      }
    }
    this.focusCorrection();
  }

  // A panel may finish opening after the first render. Never take focus back from a user.
  protected focusCorrection(): void {
    const tab = this.invalidTab();
    if (!tab || !this.correctionOrigin || this.currentTab() !== tab) return;
    const form = `[data-guide-tab="${tab}"] .text-form`;
    const selector = `${form} mat-form-field:has(mat-error) :is(input,textarea), ${form} .illustration button[aria-invalid="true"]`;
    afterNextRender(
      {
        earlyRead: () => this.toolbar()?.nativeElement.offsetHeight ?? 0,
        write: (height) => this.host.style.setProperty('--editor-toolbar-height', `${height}px`),
      },
      { injector: this.injector },
    );
    this.feedback.report(selector, () => {
      const active = this.host.ownerDocument.activeElement;
      return (
        this.invalidTab() === tab &&
        this.currentTab() === tab &&
        (active === this.correctionOrigin || active === this.host.querySelector(selector))
      );
    });
  }

  private focusAfterEdit(target: () => HTMLElement | null | undefined): void {
    afterNextRender(
      () => {
        const control = target();
        if (!control?.isConnected) return;
        control.focus({ preventScroll: true });
        (control.closest('mat-form-field') ?? control).scrollIntoView?.({
          block: 'center',
          inline: 'nearest',
        });
      },
      { injector: this.injector },
    );
  }

  private findInvalidTab(draft: PublicSiteGuideDraft): GuideTab | null {
    if (!this.fields.every(({ key, max }) => this.validText(draft[key], max))) return 'home';
    return (
      this.tabs.find(
        (tab) =>
          (tab !== 'home' && !this.presentationValid(draft.guide[tab], false)) ||
          !this.sectionsFor(tab).every((section) => this.sectionValid(section)),
      ) ?? null
    );
  }

  private validText(value: string, max: number, required = true): boolean {
    return value.length <= max && (!required || value.trim().length > 0);
  }

  private textMatcher(max: number, required = true): ErrorStateMatcher {
    return {
      isErrorState: (control) =>
        !this.validText(control?.value ?? '', max, required && !!this.invalidTab()),
    };
  }

  private removeFrom<T extends GuideSubject>(
    items: T[],
    item: T,
    message: string,
    event: MouseEvent,
  ): void {
    if (!this.canEdit()) return;
    const trigger = event.currentTarget as HTMLButtonElement;
    this.confirmingRemoval.set(true);
    this.dialog
      .open(this.removalDialog(), { width: '30rem', data: message })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((confirmed) => {
        this.confirmingRemoval.set(false);
        if (confirmed !== true) {
          this.focusAfterEdit(() => trigger);
          return;
        }
        const row = trigger.parentElement!;
        const neighbor = [row.nextElementSibling, row.previousElementSibling].find((element) =>
          element?.matches('.guide-item, .guide-section'),
        );
        const next =
          neighbor?.querySelector<HTMLElement>('mat-expansion-panel-header') ??
          row.parentElement?.querySelector<HTMLElement>('.add-item, .add-section button');
        items.splice(items.indexOf(item), 1);
        this.markEdited();
        this.focusAfterEdit(() => next);
      });
  }

  protected keepIllustration(entry: GuidePresentation, picker: MatButton): void {
    this.setIllustrationError(entry);
    this.markEdited();
    picker.focus();
  }

  protected keepPhoto(): void {
    this.photoError.set(null);
    this.focusAfterEdit(() => this.host.querySelector<HTMLElement>('.photo-draft button:enabled'));
  }

  private setIllustrationError(entry: GuidePresentation, error?: ErrorKey): void {
    this.illustrationErrors.update((errors) => {
      const updated = new Map(errors);
      if (error)
        updated.set(entry, {
          key: error,
          pendingChoice: !!entry.image && this.uploads.has(entry.image.id),
        });
      else updated.delete(entry);
      return updated;
    });
  }

  private runWrite<T extends PublicSiteManifest>(
    action: WriteAction,
    request: Observable<T>,
    apply: (manifest: T) => void,
    photoId?: string,
  ): void {
    this.writing.set(action);
    request
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.writing.set(null)),
      )
      .subscribe({
        next: (manifest) => {
          if (
            !manifest ||
            !Array.isArray(manifest.photos) ||
            (action === 'guide' && !manifest.guide)
          ) {
            const key = action === 'guide' ? 'guideUnconfirmed' : 'photoUnconfirmed';
            if (action === 'guide') this.guideError.set({ key });
            else this.photoError.set({ key, id: photoId });
            return;
          }
          this.photos.set(manifest.photos);
          apply(manifest);
        },
        error: (error: unknown) => {
          const key = this.writeError(action, error);
          if (action === 'guide') {
            const uploadIds = GUIDE_UPLOAD_ERRORS.has(key)
              ? this.submittedUploadIds(key)
              : undefined;
            this.guideError.set({ key, uploadIds });
          } else {
            this.photoError.set({ key, id: photoId });
          }
        },
      });
  }

  private submittedUploadIds(key: ErrorKey): string[] {
    const gifError = key === 'gifSize' || key === 'gifDimensions' || key === 'gifFrames';
    const photoError = key === 'photoDimensions';
    return guideImages(this.draft()!.guide)
      .filter(
        ({ id, format }) =>
          this.uploads.has(id) &&
          (!gifError || format === 'gif') &&
          (!photoError || format === 'jpg'),
      )
      .map(({ id }) => id);
  }

  private statusOf(error: unknown): number {
    return error instanceof HttpErrorResponse ? error.status : 0;
  }

  private writeError(action: WriteAction, error: unknown): ErrorKey {
    const status = this.statusOf(error);
    if (writeOutcomeUnconfirmed(error))
      return action === 'guide' ? 'guideUnconfirmed' : 'photoUnconfirmed';
    if (status === 403) return 'forbidden';
    if (action !== 'guide' && status === 404) return 'missingPhoto';
    if (action === 'guide') {
      if (status === 409) return 'guideConflict';
      const code: unknown = error instanceof HttpErrorResponse ? error.error?.code : undefined;
      if (code === 'PUBLIC_SITE_GIF_FILE_TOO_LARGE') return 'gifSize';
      if (code === 'PUBLIC_SITE_GIF_DIMENSIONS_TOO_LARGE') return 'gifDimensions';
      if (code === 'PUBLIC_SITE_GIF_TOO_MANY_FRAMES') return 'gifFrames';
    }
    if (action === 'photo' || action === 'guide') {
      const photoError = catPhotoErrorKey(error);
      if (photoError === 'fileTooLarge' || photoError === 'requestTooLarge') {
        return action === 'photo' ? 'photoSize' : 'guideMediaSize';
      }
      if (photoError === 'unsupportedFormat' || status === 415) {
        return action === 'photo' ? 'photoFormat' : 'illustrationFormat';
      }
      if (photoError === 'dimensionsTooLarge') return 'photoDimensions';
      if (action === 'photo' && (status === 400 || status === 422)) return 'invalidPhoto';
      if (photoError === 'undecodable') return 'invalidIllustration';
      if (status === 400 || status === 422) return 'invalidGuide';
    }
    return action;
  }
}
