import { HttpErrorResponse } from '@angular/common/http';
import type { StayQuoteLitterMode, StayQuotePreviewRequest } from './stay-quote.model';

export interface StayCatSummary {
  catId: string;
  name: string;
}

export type StayOverviewStatus = 'RESERVED' | 'CHECKED_IN' | 'CHECKED_OUT' | 'CANCELLED';

export interface StayOverviewItem {
  id: string;
  startAt: string;
  endAt: string;
  status: StayOverviewStatus;
  ownerId: string;
  ownerName: string;
  cats: Array<{ id: string; name: string }>;
  arrivalTransferRequired?: boolean;
  departureTransferRequired?: boolean;
}

export interface Stay {
  effectiveStartAt?: string;
  effectiveEndAt?: string;
  stayId: string;
  editRevision?: string;
  status?: StayOverviewStatus;
  canDelete?: boolean;
  startAt: string;
  endAt: string;
  numberOfNights: number;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
  notes: string | null;
  catIds: string[];
  ownerId: string;
  ownerName: string;
  cats: StayCatSummary[];
  retainedNightlyRate: MonetaryAmount | null;
  pricingNumberOfNights?: number | null;
  arrivalTransferRequired?: boolean;
  departureTransferRequired?: boolean;
  transferWaived?: boolean;
  retainedTransferRate?: MonetaryAmount | null;
  transferSuggestedAmount?: MonetaryAmount;
  litter?: StayLitterBreakdown;
  suggestedAmount: MonetaryAmount | null;
  agreedAmount: MonetaryAmount | null;
  pricePending?: boolean;
  firstPricePending?: boolean;
  quotePricing?: StayQuotePricingSnapshot | null;
  originalAgreedAmount?: MonetaryAmount | null;
  totalPaid: MonetaryAmount;
  remainingAmount: MonetaryAmount | null;
  paymentCondition: PaymentCondition;
  payments: StayPayment[];
}

export type MonetaryAmount = string;

export interface StayQuotePricingSnapshot {
  startAt?: string | null;
  endAt?: string | null;
  numberOfNights: number;
  rateEffectiveFrom: string | null;
  nightlyAmount: MonetaryAmount | null;
  accommodationAmount: MonetaryAmount | null;
  arrivalTransferRequired: boolean;
  departureTransferRequired: boolean;
  transferWaived: boolean;
  transferRate: MonetaryAmount | null;
  transferAmount: MonetaryAmount | null;
  litterMode: StayQuoteLitterMode;
  litterAmount: MonetaryAmount | null;
  litterQuantityKg: string | null;
  litterRatePerKg: MonetaryAmount | null;
  subtotal: MonetaryAmount | null;
  adjustmentAmount: MonetaryAmount | null;
  adjustmentReason: string | null;
  adjustmentReasonCode: FirstPriceReasonCode | null;
}

export type FirstPriceReasonCode =
  | 'ROUNDING'
  | 'SPECIAL_PRICE'
  | 'DISCOUNT'
  | 'OTHER'
  | 'QUOTE_CARRIED';

export interface FirstPriceDecision {
  agreedAmount: MonetaryAmount;
  reasonCode?: FirstPriceReasonCode;
  reason?: string | null;
}

export interface FirstPriceRequest {
  quote: StayQuotePreviewRequest;
  quoteVersion: string;
  pricingDecision: FirstPriceDecision;
}

export type StayLitterChoice = 'OWN' | 'HALF' | 'ONE';
export type StayLitterChoices = Partial<Record<string, StayLitterChoice>>;

export interface StayLitterBreakdown {
  ratePerKg: MonetaryAmount | null;
  subtotal: MonetaryAmount | null;
  rateUnavailable: boolean;
  cats: Array<{
    catId: string;
    choice: StayLitterChoice | null;
    kgPerDay: string | null;
    totalKg: string | null;
    suggestedAmount: MonetaryAmount | null;
  }>;
}

export type PaymentCondition = 'NO_PAYMENT' | 'PARTIAL_PAYMENT' | 'FULL_PAYMENT';

export type PaymentState = 'ACTIVE' | 'ANNULLED';

export interface StayPayment {
  paymentId: string;
  amount: MonetaryAmount;
  paymentDate: string;
  note: string | null;
  state: PaymentState;
  registeredByUsername: string;
  registeredAt: string;
  annulledByUsername: string | null;
  annulledAt: string | null;
}

export interface PaymentRegistrationRequest {
  amount: MonetaryAmount;
  paymentDate: string;
  note: string | null;
}

export interface PaymentEditRequest {
  amount: MonetaryAmount;
  reason: string;
}

export interface PaymentReasonRequest {
  reason: string;
}

export type PricingDecision =
  | {
      agreedAmount: MonetaryAmount;
      pricePending?: false;
      reason?: string | null;
      expectedPendingPriceVersion?: string;
      litterChoices?: StayLitterChoices;
    }
  | { agreedAmount?: null; pricePending: true; reason?: string | null };

export interface PendingPricePreview {
  version: string;
  previouslyAgreed: boolean;
  numberOfNights: number;
  retainedNightlyRate: MonetaryAmount | null;
  accommodationSuggestedAmount: MonetaryAmount | null;
  arrivalTransferRequired: boolean;
  departureTransferRequired: boolean;
  transferWaived: boolean;
  retainedTransferRate: MonetaryAmount | null;
  transferSuggestedAmount: MonetaryAmount | null;
  litter?: StayLitterBreakdown;
  suggestedAmount: MonetaryAmount | null;
  quotePricing?: StayQuotePricingSnapshot | null;
}

export interface PendingPricePreviewRequest {
  litterChoices?: StayLitterChoices;
}

export interface CreationPricingConfirmation {
  numberOfNights: number;
  retainedNightlyRate: MonetaryAmount | null;
  suggestedAmount: MonetaryAmount | null;
  arrivalTransferRequired?: boolean;
  departureTransferRequired?: boolean;
  transferWaived?: boolean;
  retainedTransferRate?: MonetaryAmount | null;
  transferSuggestedAmount?: MonetaryAmount;
  litter?: StayLitterBreakdown;
}

export interface ExistingStayPricingConfirmation {
  previousNumberOfNights: number;
  previousAgreedAmount: MonetaryAmount | null;
  previousPricePending: boolean;
  numberOfNights: number;
  retainedNightlyRate: MonetaryAmount | null;
  suggestedAmount: MonetaryAmount | null;
  arrivalTransferRequired: boolean;
  departureTransferRequired: boolean;
  transferWaived: boolean;
  retainedTransferRate: MonetaryAmount | null;
  selectedTransferRate?: MonetaryAmount | null;
  transferSuggestedAmount: MonetaryAmount;
  previousLitter?: StayLitterBreakdown;
  litter?: StayLitterBreakdown;
}

export interface CreationPricingPreview extends CreationPricingConfirmation {
  accommodationSuggestedAmount?: MonetaryAmount | null;
  transferRateUnavailable?: boolean;
  confirmation: CreationPricingConfirmation;
}

interface StayDatePricingPreviewBase {
  currentNumberOfNights: number;
  currentAgreedAmount: MonetaryAmount | null;
  currentPricePending: boolean;
  numberOfNights: number;
  retainedNightlyRate: MonetaryAmount | null;
  currentApplicableNightlyRate: MonetaryAmount | null;
  accommodationSuggestedAmount?: MonetaryAmount | null;
  suggestedAmount: MonetaryAmount | null;
  arrivalTransferRequired: boolean;
  departureTransferRequired: boolean;
  transferWaived: boolean;
  retainedTransferRate: MonetaryAmount | null;
  transferSuggestedAmount: MonetaryAmount;
  transferRateUnavailable?: boolean;
  litter?: StayLitterBreakdown;
}

export type StayDatePricingPreview =
  | (StayDatePricingPreviewBase & {
      pricingDecisionRequired: false;
      confirmation: null;
    })
  | (StayDatePricingPreviewBase & {
      pricingDecisionRequired: true;
      confirmation: ExistingStayPricingConfirmation;
    });

export interface CreationPricingPreviewRequest {
  startAt: string;
  endAt: string;
  catIds: string[];
  arrivalTransferRequired?: boolean;
  departureTransferRequired?: boolean;
  transferWaived?: boolean;
  litterChoices?: StayLitterChoices;
}

export interface StayDatePricingPreviewRequest {
  startAt: string;
  endAt: string;
  arrivalTransferRequired?: boolean;
  departureTransferRequired?: boolean;
  transferWaived?: boolean;
  selectedNightlyRate?: MonetaryAmount | null;
  selectedTransferRate?: MonetaryAmount | null;
  litterChoices?: StayLitterChoices;
}

export interface CreateStayRequest {
  catIds: string[];
  ownerId?: string;
  startAt: string;
  endAt: string;
  notes: string | null;
  overrideVaccineConflicts: boolean;
  arrivalTransferRequired?: boolean;
  departureTransferRequired?: boolean;
  transferWaived?: boolean;
  litterChoices?: StayLitterChoices;
  pricingDecision?: PricingDecision | FirstPriceDecision;
  confirmation?: CreationPricingConfirmation;
  quote?: StayQuotePreviewRequest;
  quoteVersion?: string;
  deposit?: PaymentRegistrationRequest;
}

export interface UpdateStayRequest {
  expectedEditRevision: string;
  startAt: string;
  endAt: string;
  notes: string | null;
  overrideVaccineConflicts: boolean;
  arrivalTransferRequired?: boolean;
  departureTransferRequired?: boolean;
  transferWaived?: boolean;
  restartTransferSelection?: boolean;
  litterChoices?: StayLitterChoices;
  pricingDecision?: PricingDecision;
  confirmation?: ExistingStayPricingConfirmation;
  keepAgreedPrice?: boolean;
}

export interface StalePricingConfirmationResponse {
  code: 'STALE_PRICING_CONFIRMATION';
}

export function isStalePricingConfirmationError(
  error: unknown,
): error is HttpErrorResponse & { error: StalePricingConfirmationResponse } {
  return (
    error instanceof HttpErrorResponse &&
    error.status === 409 &&
    isRecord(error.error) &&
    error.error['code'] === 'STALE_PRICING_CONFIRMATION'
  );
}

export type VaccineType = 'RABIES' | 'TRIPLE_FELINE';

export type VaccineConflictReason = 'MISSING' | 'EXPIRED_BY_ARRIVAL' | 'EXPIRES_DURING_STAY';

export interface VaccineConflictViolation {
  catId: string;
  catName: string;
  vaccineType: VaccineType;
  reason: VaccineConflictReason;
  vaccinatedOn: string | null;
  expiresOn: string | null;
}

export interface VaccineConflictResponse {
  code: 'VACCINE_VALIDITY_CONFLICT';
  violations: VaccineConflictViolation[];
}

export function isVaccineConflictError(
  error: unknown,
): error is HttpErrorResponse & { error: VaccineConflictResponse } {
  if (!(error instanceof HttpErrorResponse) || error.status !== 409) {
    return false;
  }

  const responseBody: unknown = error.error;

  return (
    isRecord(responseBody) &&
    responseBody['code'] === 'VACCINE_VALIDITY_CONFLICT' &&
    Array.isArray(responseBody['violations']) &&
    responseBody['violations'].length > 0 &&
    responseBody['violations'].every(isVaccineConflictViolation)
  );
}

function isVaccineConflictViolation(value: unknown): value is VaccineConflictViolation {
  if (!isRecord(value)) {
    return false;
  }

  return (
    isNonEmptyString(value['catId']) &&
    isNonEmptyString(value['catName']) &&
    isVaccineType(value['vaccineType']) &&
    isVaccineConflictReason(value['reason']) &&
    isNullableString(value['vaccinatedOn']) &&
    isNullableString(value['expiresOn'])
  );
}

function isVaccineType(value: unknown): value is VaccineType {
  return value === 'RABIES' || value === 'TRIPLE_FELINE';
}

function isVaccineConflictReason(value: unknown): value is VaccineConflictReason {
  return value === 'MISSING' || value === 'EXPIRED_BY_ARRIVAL' || value === 'EXPIRES_DURING_STAY';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}
