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
  groups,
  hasTwoDigitCompletion,
  IncompleteTemporalDraft,
  maximum,
  minimum,
  pad,
  Part,
  partsFromValue,
  partValueInRange,
  pastedParts,
  TemporalType,
  width,
} from './temporal-segments';

let nextId = 0;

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
  private autoAdvancedTo?: Part;
  private rejectedTextPart?: Part;
  private readonly rejectedCompletions = new Set<Part>();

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
    return !Object.values(this.parts()).some(Boolean);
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
    this.autoAdvancedTo = undefined;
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
    this.autoAdvancedTo = undefined;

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
    this.autoAdvancedTo = undefined;
    this.rejectedTextPart = undefined;
    this.parts.set(partsFromValue(this.type, this.field.value));
    this.publish(this.field.value);
    if (commit) this.commit();
  }
  private publish(raw = candidate(this.type, this.parts())) {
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
  protected selectPart(field: HTMLInputElement) {
    this.autoAdvancedTo = undefined;
    this.rejectedTextPart = undefined;
    field.select();
  }

  protected typePart(part: Part, field: HTMLInputElement, event: Event) {
    const input = event as InputEvent;
    if (input.isComposing) return;
    this.autoAdvancedTo = undefined;
    const digits = field.value;
    const previous = this.parts()[part];
    if (!/^\d*$/.test(digits)) {
      if (previous.length === 1) this.rejectedCompletions.add(part);
      // Only an existing prefix can join digits across a rejected character.
      this.rejectedTextPart = previous ? part : undefined;
      field.value = previous;
      if (digits === input.data) field.select();
      return;
    }

    const inserted = input.inputType === 'insertText' || event.type === 'compositionend';
    const digit = inserted && /^\d$/.test(input.data ?? '') ? input.data : null;
    // A following digit must not bridge over a rejected character.
    if (this.rejectedTextPart === part && digit && digits === previous + digit) {
      field.value = previous;
      return;
    }

    const size = width(part);
    // Tab always advances by one part. Only carry a digit forward when
    // someone actually continues typing without a separator.
    if (digits.length > size) {
      const appended = digits === previous + digit && field.selectionStart === field.value.length;
      field.value = previous;
      if (digit && appended) {
        const next = this.move(part, 1);
        if (next) {
          next.segment.value = digit;
          next.segment.setSelectionRange(1, 1);
          this.enterPart(next.part, next.segment, digit, true);
        }
      }
      return;
    }

    if (this.rejectsCompletion(part, digits)) {
      field.value = previous;
      return;
    }

    this.enterPart(part, field, digits, Boolean(digit));
  }

  private rejectsCompletion(part: Part, digits: string) {
    if (digits.length !== width(part) || partValueInRange(part, digits)) return false;
    if (this.parts()[part].length === 1) this.rejectedCompletions.add(part);
    return true;
  }

  private enterPart(part: Part, field: HTMLInputElement, digits: string, enteredDigit: boolean) {
    const complete =
      enteredDigit &&
      digits.length === 1 &&
      width(part) === 2 &&
      groups[this.type].at(-1)?.at(-1) !== part &&
      !hasTwoDigitCompletion(part, digits);
    const value = complete ? pad(part, digits) : digits;
    if (field.value !== value) field.value = value;
    this.update(part, value);
    if (complete) this.autoAdvancedTo = this.move(part, 1)?.part;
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
    this.autoAdvancedTo = undefined;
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
      }
      return;
    }
    event.preventDefault();
    const result = pastedParts(this.type, text, this.parts());
    if (!result) return;
    const complete = groups[this.type].flat().filter((key) => result[key].length === width(key));
    if (complete.some((key) => !partValueInRange(key, result[key]))) return;
    complete.forEach((key) => this.rejectedCompletions.delete(key));
    this.parts.set(result);
    this.publish();
  }
  protected key(event: KeyboardEvent, part: Part) {
    const key = event.key;
    if (event.altKey || event.metaKey || event.ctrlKey || event.isComposing || key === 'Shift') {
      return;
    }

    const current = this.parts()[part];
    const justAdvanced = this.autoAdvancedTo === part;
    this.autoAdvancedTo = undefined;

    // One explicit forward step can complete the part we already crossed.
    if (key === 'Tab' && !event.shiftKey && justAdvanced) {
      event.preventDefault();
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
