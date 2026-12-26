export type StayQuoteLitterMode =
  | 'OMITTED'
  | 'AMOUNT'
  | 'WAIVED'
  | 'ESTIMATE_PENDING'
  | 'ESTIMATE_ACCEPTED';

export interface StayQuoteBasis {
  startAt: string;
  endAt: string;
  catCount: number;
  arrivalTransferRequired?: boolean;
  departureTransferRequired?: boolean;
  transferWaived?: boolean;
}

export interface StayQuoteInputs {
  selectedRate: { stay: string; effectiveFrom: string } | null;
  useSpecialRate: boolean;
  specialNightlyAmount: string;
  litterMode: StayQuoteLitterMode;
  litterAmount: string;
  litterQuantity: string;
  acceptedLitterAmount: string | null;
  litterEstimateRepriced: boolean;
}

export interface StayQuotePreviewRequest extends StayQuoteBasis {
  selectedRateEffectiveFrom?: string;
  specialNightlyAmount?: string;
  litterMode?: StayQuoteLitterMode;
  litterAmount?: string;
  litterQuantityKg?: string;
  adjustmentAmount?: string;
  adjustmentReason?: string;
}

export interface StayQuoteRoundingChoice {
  total: string;
  adjustmentAmount: string;
}

export interface StayQuoteRoundingSelection {
  total: string;
  reference: StayQuoteDraft;
}

export interface StayQuotePreview {
  version: string;
  numberOfNights: number;
  rateOptions: { effectiveFrom: string; nights: number; nightlyRate: string | null }[];
  rateTie: boolean;
  selectedRateEffectiveFrom: string | null;
  nightlyAmount: string | null;
  accommodationAmount: string | null;
  transferRate: string | null;
  transferAmount: string;
  transferRateUnavailable: boolean;
  litterMode: StayQuoteLitterMode;
  litterAmount: string | null;
  litterEstimate: { quantityKg: string; ratePerKg: string | null; amount: string | null } | null;
  adjustmentAmount: string;
  adjustmentReason: string | null;
  subtotal: string | null;
  total: string | null;
  rounding: {
    baseAmount: string;
    includesLitterEstimate: boolean;
    lower: StayQuoteRoundingChoice | null;
    upper: StayQuoteRoundingChoice | null;
  } | null;
}

export interface StayQuoteDraft {
  request: StayQuotePreviewRequest;
  preview: StayQuotePreview;
}
