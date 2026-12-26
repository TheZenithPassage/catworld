import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  Input,
  ViewChild,
  booleanAttribute,
  forwardRef,
  inject,
  output,
  signal,
  OnInit,
  DoCheck,
  OnDestroy,
  OnChanges,
  SimpleChanges,
} from '@angular/core';
import {
  ControlValueAccessor,
  FormControl,
  NG_VALIDATORS,
  NG_VALUE_ACCESSOR,
  NgControl,
  NgForm,
  Validator,
} from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { ErrorStateMatcher } from '@angular/material/core';
import type { TemporalDialogData } from './temporal-dialog';
import { MatDialog } from '@angular/material/dialog';
import { MatFormField, MatFormFieldControl } from '@angular/material/form-field';
import { Subject } from 'rxjs';
import { TEMPORAL_TRANSLATIONS } from '../../core/i18n/translations/temporal.translations';
import { I18nService } from '../../core/i18n/i18n.service';
import {
  candidate,
  compactParts,
  groups,
  hasTwoDigitCompletion,
  IncompleteTemporalDraft,
  maximum,
  minimum,
  pad,
  Part,
  Parts,
  partsFromValue,
  partValueInRange,
  pastedParts,
  TemporalType,
  width,
} from './temporal-segments';

let nextId = 0;

interface CompactEdit {
  part: Part;
  digits: string;
  keys: Part[];
  shortFirst?: boolean;
}

// The segmented editor and the visual picker share a single local ISO value.
// The native control owns browser validity and serialization, including bounds.
@Component({
  selector: 'app-temporal-picker',
  imports: [MatButton],
  templateUrl: './temporal-picker.html',
  styleUrl: './temporal-picker.scss',
  providers: [
    { provide: MatFormFieldControl, useExisting: forwardRef(() => TemporalPicker) },
    { provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => TemporalPicker), multi: true },
    { provide: NG_VALIDATORS, useExisting: forwardRef(() => TemporalPicker), multi: true },
  ],
  host: {
    role: 'group',
    '[attr.id]': 'null',
    '[attr.name]': 'null',
    '[attr.aria-labelledby]': 'formField.getLabelId()',
    '[attr.aria-describedby]': 'describedBy()',
    '[attr.aria-invalid]': 'errorState',
    '(focusin)': 'focusIn()',
    '(focusout)': 'focusOut($event)',
  },
})
export class TemporalPicker
  implements
    MatFormFieldControl<string>,
    ControlValueAccessor,
    Validator,
    OnInit,
    OnChanges,
    DoCheck,
    OnDestroy
{
  @Input() type: TemporalType = 'date';
  @Input() id = 'temporal-' + nextId++;
  @Input() name = '';
  @Input() min: string | null = null;
  @Input() max: string | null = null;
  @Input({ transform: booleanAttribute }) required = false;
  @Input({ transform: booleanAttribute }) disabled = false;
  @Input({ transform: booleanAttribute }) readOnly = false;
  @Input() errorStateMatcher = inject(ErrorStateMatcher);
  @Input('aria-describedby') userAriaDescribedBy?: string;
  @Input() reference?: string;
  @Input() target?: string;
  @Input() guidance?: 'target' | 'navigate';
  @Input() restoredDraft?: IncompleteTemporalDraft;
  readonly valueChange = output<string>();
  readonly committed = output<string>();
  readonly stateChanges = new Subject<void>();
  readonly controlType = 'temporal';
  readonly disableAutomaticLabeling = true;
  readonly placeholder = '';
  readonly shouldLabelFloat = true;
  focused = false;
  errorState = false;
  ngControl: NgControl | null = null;

  @ViewChild('native', { static: true }) private native!: ElementRef<HTMLInputElement>;
  protected readonly formField = inject(MatFormField);
  private readonly parentForm = inject(NgForm, { optional: true });
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly i18n = inject(I18nService);
  private readonly dialogs = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly dialogId = signal<string | null>(null);
  protected readonly describedBy = signal('');
  protected readonly groups = groups;
  protected readonly width = width;
  protected readonly parts = signal(partsFromValue('date', ''));
  private iso = '';
  private edited = false;
  private autoAdvance?: {
    to: Part;
    split?: { from: Part; prefix: string; into: Part };
  };
  private compactEdit?: CompactEdit;
  private continuousPart?: 'month' | 'year';
  private rejectedTextPart?: Part;
  protected readonly rejectedCompletions = new Set<Part>();

  private change: (value: string) => void = () => {};
  private touch = () => {};

  @Input()
  get value(): string {
    return this.iso;
  }
  set value(value: string) {
    // A two-way binding echoes an empty ISO value while a segment is incomplete.
    if (value !== this.iso) this.writeValue(value);
  }
  get field() {
    return this.native.nativeElement;
  }
  get empty() {
    return !Object.values(this.parts()).some(Boolean) && !this.rejectedCompletions.size;
  }
  get badInput() {
    return (!this.empty && !this.iso) || !!this.native?.nativeElement.validity.badInput;
  }
  protected get labels() {
    return TEMPORAL_TRANSLATIONS[this.i18n.language()];
  }
  protected get action() {
    return this.type === 'time' ? this.labels.clock : this.labels.calendar;
  }
  protected get fieldLabel() {
    return (
      this.host.closest('mat-form-field')?.querySelector('mat-label')?.textContent?.trim() ||
      this.action
    );
  }

  ngOnInit() {
    this.ngControl = this.injector.get(NgControl, null, { self: true });
    this.field.type = this.type;
    this.writeValue(this.iso);
  }
  ngOnChanges(changes: SimpleChanges) {
    if (changes['restoredDraft'] && this.restoredDraft && !this.iso) {
      this.writeValue('');
      return;
    }
    this.stateChanges.next();
  }
  ngDoCheck() {
    const error = this.errorStateMatcher.isErrorState(
      this.ngControl?.control as FormControl | null,
      this.parentForm,
    );
    if (error !== this.errorState) {
      this.errorState = error;
      this.stateChanges.next();
    }
  }
  ngOnDestroy() {
    this.stateChanges.complete();
  }
  setDescribedByIds(ids: string[]) {
    this.describedBy.set(ids.join(' '));
  }
  onContainerClick(event: MouseEvent) {
    if (!(event.target as Element).closest('button,input'))
      this.host.querySelector<HTMLInputElement>('input[data-part]')?.focus();
  }
  registerOnChange(fn: (value: string) => void) {
    this.change = fn;
  }
  registerOnTouched(fn: () => void) {
    this.touch = fn;
  }
  setDisabledState(disabled: boolean) {
    this.disabled = disabled;
    this.stateChanges.next();
  }
  validate() {
    if (this.badInput) return { badInput: true };
    const validity = this.native?.nativeElement.validity;
    return validity?.rangeUnderflow || validity?.rangeOverflow ? { range: true } : null;
  }

  writeValue(value: string | null) {
    this.iso = value ?? '';
    const draft = value === '' ? this.restoredDraft : undefined;
    this.parts.set(draft?.parts ?? partsFromValue(this.type, this.iso));
    this.edited = false;
    this.rejectedCompletions.clear();
    draft?.rejectedCompletions.forEach((part) => this.rejectedCompletions.add(part));
    this.autoAdvance = undefined;
    this.compactEdit = undefined;
    this.continuousPart = undefined;
    this.rejectedTextPart = undefined;
    if (this.native) {
      this.field.value = this.iso;
      this.field.setCustomValidity(draft ? this.labels.badInput : '');
    }
    this.stateChanges.next();
  }

  captureIncompleteDraft(): IncompleteTemporalDraft | undefined {
    if (this.iso || this.empty) return undefined;
    return { parts: this.parts(), rejectedCompletions: [...this.rejectedCompletions] };
  }

  protected focusIn() {
    if (this.focused) return;
    this.focused = true;
    this.stateChanges.next();
  }
  protected focusOut(event: FocusEvent) {
    if (this.host.contains(event.relatedTarget as Node | null)) return;
    this.focused = false;
    this.autoAdvance = undefined;
    this.compactEdit = undefined;
    this.continuousPart = undefined;

    this.touch();
    if (!this.dialogId()) this.commit();
    this.stateChanges.next();
  }
  protected commit() {
    if (!this.edited) return;
    this.edited = false;
    this.committed.emit(this.iso);
  }

  // Native input events also cover form updates from guided exercises.
  protected nativeEdit(commit: boolean) {
    this.rejectedCompletions.clear();
    this.autoAdvance = undefined;
    this.compactEdit = undefined;
    this.continuousPart = undefined;
    this.rejectedTextPart = undefined;
    this.parts.set(partsFromValue(this.type, this.field.value));
    this.publish(this.field.value);
    if (commit) this.commit();
  }
  private publish(raw = this.rejectedCompletions.size ? '' : candidate(this.type, this.parts())) {
    if (this.field.value !== raw) this.field.value = raw;
    this.iso = this.field.value;
    this.field.setCustomValidity(this.badInput ? this.labels.badInput : '');
    this.edited = true;
    this.change(this.iso);
    this.valueChange.emit(this.iso);
    this.stateChanges.next();
  }
  private move(part: Part, offset: number) {
    const keys = groups[this.type].flat();
    const next = keys[keys.indexOf(part) + offset];
    if (!next) return;
    const segment = this.host.querySelector<HTMLInputElement>('input[data-part="' + next + '"]');
    segment?.focus();
    return segment ? { part: next, segment } : undefined;
  }
  private update(part: Part, value: string) {
    this.rejectedTextPart = undefined;
    this.rejectedCompletions.delete(part);
    this.parts.update((parts) => ({ ...parts, [part]: value }));
    this.publish();
  }
  protected focusForReplacement(event: MouseEvent, field: HTMLInputElement) {
    if (
      event.button !== 0 ||
      event.shiftKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      !field.value ||
      field.disabled ||
      field.readOnly
    )
      return;
    // WebKit can place a caret after click has selected the segment. Keep
    // the focus and click handlers in charge of whole-part replacement.
    event.preventDefault();
    field.focus();
  }

  protected selectPart(field: HTMLInputElement) {
    this.autoAdvance = undefined;
    this.compactEdit = undefined;
    this.continuousPart = undefined;
    this.rejectedTextPart = undefined;
    // A previous selection can survive blur. Reset it before selecting so
    // a click replaces the part instead of leaving a caret in the middle.
    field.setSelectionRange(0, 0);
    field.select();
  }

  protected typePart(part: Part, field: HTMLInputElement, event: Event) {
    const input = event as InputEvent;
    if (input.isComposing) return;
    const pending = this.compactEdit;
    this.autoAdvance = undefined;
    this.compactEdit = undefined;
    const digits = field.value;
    const previous = this.parts()[part];
    // Autofill and mobile keyboards can insert the entire value in one edit.
    // Inspect the original text before any per-segment length limit can clip it.
    const size = width(part);
    if (
      digits.length > size &&
      (!previous || input.data === digits || input.inputType === 'insertReplacementText') &&
      groups[this.type].some((group) => group[0] === part)
    ) {
      field.value = previous;
      this.insertValue(digits, part, true);
      return;
    }
    if (!/^\d*$/.test(digits)) {
      // Only an existing prefix can join digits across a rejected character.
      this.rejectedTextPart = previous ? part : undefined;
      field.value = previous;
      if (digits === input.data) field.select();
      this.rejectEdit(part);
      return;
    }

    const inserted = input.inputType === 'insertText' || event.type === 'compositionend';
    const digit = inserted && /^\d$/.test(input.data ?? '') ? input.data : null;
    const appended = digit && digits === previous + digit && field.selectionStart === digits.length;
    if (pending?.part === part) {
      if (digit && (appended || digits === pending.digits + digit)) {
        this.continueCompact(field, { ...pending, digits: pending.digits + digit });
        return;
      }
      if (input.inputType === 'deleteContentBackward') {
        this.undoCompact(field, pending);
        return;
      }
    }
    // A following digit must not bridge over a rejected character.
    if (this.rejectedTextPart === part && digit && digits === previous + digit) {
      field.value = previous;
      return;
    }

    // Only carry an appended digit forward during uninterrupted typing.
    if (digits.length > size) {
      const layout = groups[this.type];
      const index = layout.findIndex((group) => group.includes(part));
      const group = layout[index];
      if (previous.length !== size || !appended) {
        this.update(part, digits);
        return;
      }
      const remaining = group.slice(group.indexOf(part));
      const following = remaining[1];
      const nextGroup = layout[index + 1];
      const unanswered = following
        ? !this.parts()[following]
        : nextGroup?.every((key) => !this.parts()[key]);
      if (!unanswered) {
        if (following) {
          this.continueCompact(field, { part, digits, keys: remaining });
        } else if (nextGroup && part === 'year' && this.continuousPart === part) {
          this.continueCompact(field, { part, digits, keys: nextGroup });
        } else {
          this.update(part, digits);
        }
        return;
      }
      field.value = previous;
      const next = this.move(part, 1);
      if (next && digit) {
        if (next.part === 'year' && this.type === 'datetime-local') this.continuousPart = 'year';
        next.segment.value = digit;
        next.segment.setSelectionRange(1, 1);
        this.enterPart(next.part, next.segment, digit, true);
      }
      return;
    }

    // Reassess a short prefix when the next digit only fits the following part.
    if (
      appended &&
      previous.length === 1 &&
      !this.rejectedCompletions.has(part) &&
      partValueInRange(part, previous) &&
      !partValueInRange(part, digits)
    ) {
      const group = groups[this.type].find((parts) => parts.includes(part))!;
      const remaining = group.slice(group.indexOf(part));
      const next = remaining[1];
      if (next && this.canAutoAdvance(next, digit)) {
        if (this.parts()[next]) {
          // A complete date can confirm this split. Until then, keep the
          // existing neighbor and leave the attempted edit on this part.
          this.continueCompact(field, { part, digits, keys: remaining, shortFirst: true });
          return;
        }
        this.update(part, pad(part, previous));
        field.value = this.parts()[part];
        const target = this.move(part, 1);
        if (target) {
          this.enterPart(next, target.segment, digit, true, { from: part, prefix: previous });
        }
        return;
      }
    }

    if (this.rejectsCompletion(part, digits)) {
      if (appended) this.rejectedTextPart = part;
      field.value = previous;
      if (digits === input.data) field.select();
      this.rejectEdit(part);
      return;
    }

    this.enterPart(part, field, digits, Boolean(digit));
  }

  private continueCompact(field: HTMLInputElement, edit: CompactEdit) {
    const { part, keys, digits, shortFirst } = edit;
    // A clock following a complete date stays pending on the year. The
    // existing clock remains available until the entire replacement arrives.
    const text = part === keys[0] ? digits : digits.slice(width(part));
    const replacement = compactParts(keys, text, shortFirst);
    if (replacement) {
      this.applyCompact(field, edit, replacement);
      return;
    }

    // Keep an existing answer visible while the continuous edit is unresolved.
    this.compactEdit = edit;
    field.value = this.parts()[part];
    this.rejectEdit(part);
  }

  private undoCompact(field: HTMLInputElement, edit: CompactEdit) {
    const digits = edit.digits.slice(0, -1);
    const previous = this.parts()[edit.part];
    if (!digits || digits === previous) {
      this.compactEdit = undefined;
      field.value = previous;
      if (!digits) field.select();
      this.update(edit.part, previous);
      return;
    }
    this.continueCompact(field, { ...edit, digits });
  }

  private applyCompact(field: HTMLInputElement, edit: CompactEdit, replacement: Partial<Parts>) {
    const { part, keys } = edit;
    this.rejectedTextPart = undefined;
    this.rejectedCompletions.delete(part);
    keys.forEach((key) => this.rejectedCompletions.delete(key));
    this.parts.update((parts) => ({ ...parts, ...replacement }));
    field.value = this.parts()[part];
    this.publish();

    const last = keys.at(-1)!;
    const layout = groups[this.type].flat();
    const offset = layout.indexOf(last) - layout.indexOf(part);
    if (offset > 0) {
      const next = this.move(part, offset);
      if (next) {
        const value = this.parts()[next.part];
        next.segment.value = value;
        next.segment.setSelectionRange(value.length, value.length);
      }
    }
    if (last === 'year' && this.type === 'datetime-local') this.continuousPart = 'year';
  }

  private rejectsCompletion(part: Part, digits: string) {
    return digits.length === width(part) && !partValueInRange(part, digits);
  }

  private canAutoAdvance(part: Part, digits: string): boolean {
    return (
      digits.length === 1 &&
      width(part) === 2 &&
      groups[this.type].at(-1)?.at(-1) !== part &&
      partValueInRange(part, digits) &&
      !hasTwoDigitCompletion(part, digits)
    );
  }

  private enterPart(
    part: Part,
    field: HTMLInputElement,
    digits: string,
    enteredDigit: boolean,
    split?: { from: Part; prefix: string },
  ) {
    const complete = enteredDigit && this.canAutoAdvance(part, digits);
    const value = complete ? pad(part, digits) : digits;
    if (field.value !== value) field.value = value;
    this.update(part, value);
    const completedMonth =
      enteredDigit &&
      part === 'month' &&
      this.continuousPart === part &&
      digits.length === width(part);
    if (complete || completedMonth) {
      const to = this.move(part, 1)?.part;
      if (to) this.autoAdvance = { to, split: split && { ...split, into: part } };
      if (to === 'month' && this.parts().month) this.continuousPart = to;
      if (to === 'year' && this.type === 'datetime-local') this.continuousPart = to;
    }
  }
  protected finish(part: Part) {
    const digits = this.parts()[part];
    // Leaving an unsuccessful completion must not turn it into another value.
    if (
      digits.length === 1 &&
      width(part) === 2 &&
      partValueInRange(part, digits) &&
      !this.rejectedCompletions.has(part)
    ) {
      this.update(part, pad(part, digits));
    }
  }
  protected paste(event: ClipboardEvent, part: Part) {
    if (this.disabled || this.readOnly) return;
    this.autoAdvance = undefined;
    this.compactEdit = undefined;
    this.continuousPart = undefined;
    this.rejectedTextPart = undefined;
    const text = event.clipboardData?.getData('text')?.trim() ?? '';
    if (/^\d+$/.test(text) && text.length <= width(part)) {
      const field = event.target as HTMLInputElement;
      const digits =
        field.value.slice(0, field.selectionStart ?? 0) +
        text +
        field.value.slice(field.selectionEnd ?? field.value.length);
      if (digits.length > width(part) || this.rejectsCompletion(part, digits)) {
        event.preventDefault();
        this.rejectEdit(part);
      }
      return;
    }
    event.preventDefault();
    this.insertValue(text, part);
  }
  private rejectEdit(part: Part) {
    // Keep the draft available for correction, but never submit the
    // previous answer as though the replacement had succeeded.
    this.rejectedCompletions.add(part);
    this.publish();
  }
  private insertValue(text: string, part: Part, requireStart = false) {
    const inserted = pastedParts(this.type, text);
    if (!inserted || (requireStart && !inserted[part])) {
      this.rejectEdit(part);
      return;
    }
    // Preserve the valid parts of the replacement. Leave impossible parts
    // visibly unanswered, even when replacing a previously valid value.
    for (const key of Object.keys(inserted) as Part[]) {
      this.rejectedCompletions.delete(key);
      if (!partValueInRange(key, inserted[key]!)) inserted[key] = '';
    }
    this.rejectedTextPart = undefined;
    this.parts.update((parts) => ({ ...parts, ...inserted }));
    if (this.empty) this.rejectedCompletions.add(part);
    this.publish();
  }
  protected key(event: KeyboardEvent, part: Part) {
    const key = event.key;
    if (event.altKey || event.metaKey || event.ctrlKey || event.isComposing || key === 'Shift') {
      return;
    }

    const current = this.parts()[part];
    const advance = this.autoAdvance;
    const justAdvanced = advance?.to === part;
    if (/^\d$/.test(key)) return;
    this.autoAdvance = undefined;
    const pending = this.compactEdit;
    this.compactEdit = undefined;

    if (!this.readOnly && key === 'Backspace' && pending?.part === part) {
      event.preventDefault();
      this.undoCompact(event.target as HTMLInputElement, pending);
      return;
    }
    this.continuousPart = undefined;

    // One explicit forward step can complete the part we already crossed.
    if (key === 'Tab' && !event.shiftKey && justAdvanced) {
      event.preventDefault();
    } else if (
      !this.readOnly &&
      (key === 'Delete' || key === 'Backspace') &&
      !current &&
      this.rejectedCompletions.has(part)
    ) {
      event.preventDefault();
      this.update(part, '');
    } else if (key === 'ArrowLeft' || key === 'ArrowRight' || (key === 'Backspace' && !current)) {
      event.preventDefault();
      this.move(part, key === 'ArrowRight' ? 1 : -1);
    } else if (key === 'Enter') {
      this.finish(part);
      this.commit();
    } else if (!this.readOnly && (key === 'ArrowUp' || key === 'ArrowDown')) {
      event.preventDefault();
      const min = minimum(part);
      const max = maximum(part, this.parts());
      const value = Number(current) + (key === 'ArrowUp' ? 1 : -1);
      const next = value > max ? min : value < min ? max : value;
      this.update(part, pad(part, String(next)));
      const field = event.target as HTMLInputElement;
      field.value = this.parts()[part];
      field.select();
    } else if (['/', ':', '-', '.', ' '].includes(key)) {
      event.preventDefault();
      // An explicit boundary after an inferred split means the user tried
      // to complete one invalid part. Keep it incomplete for correction.
      if (justAdvanced && advance.split) {
        const { from, prefix, into } = advance.split;
        this.update(from, prefix);
        this.rejectedCompletions.add(from);
        this.update(into, '');
        this.move(from, 1);
        return;
      }
      if (part === 'year' && current && current.length < width(part)) {
        this.rejectedTextPart = part;
        return;
      }
      if (current && !justAdvanced) this.move(part, 1);
    }
  }
  protected async open() {
    const { TemporalDialog } = await import('./temporal-dialog');
    if (this.destroyRef.destroyed || this.dialogId() || this.disabled || this.readOnly) return;
    const field = this.field.cloneNode() as HTMLInputElement;
    field.value = this.value;
    const ref = this.dialogs.open(TemporalDialog, {
      data: {
        field,
        label: this.fieldLabel,
        reference: this.reference,
        parts: this.parts(),
        target: this.target,
        guidance: this.guidance,
      } satisfies TemporalDialogData,
      width: '26rem',
      maxWidth: 'calc(100vw - 1.5rem)',
      maxHeight: 'calc(100dvh - 1.5rem)',
      panelClass: 'cw-temporal-panel',
      autoFocus: 'mat-calendar td button[tabindex="0"], .choice-grid button[tabindex="0"]',
    });
    this.dialogId.set(ref.id);
    const unregister = this.destroyRef.onDestroy(() => ref.close());
    ref.afterClosed().subscribe((value: string | undefined) => {
      unregister();
      this.dialogId.set(null);
      if (!value || this.destroyRef.destroyed || this.disabled || this.readOnly) return;
      this.rejectedCompletions.clear();
      this.parts.set(partsFromValue(this.type, value));
      this.publish();
      this.commit();
    });
  }
}
