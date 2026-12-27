import type {
  CatCatalogSelection,
  CatCatalogSelectionField,
  CatLitterPreference,
} from '../../features/cats/models/cat.model';
import type { StayQuoteDraft, StayQuoteInputs } from '../../features/stays/models/stay-quote.model';
import type { FirstPriceReasonCode } from '../../features/stays/models/stay.model';
import type { IncompleteTemporalDraft } from '../../shared/temporal-picker/temporal-segments';

export const CREATION_FLOW_QUERY_PARAM = 'creationFlowId';

export type CreationFlowId = string & { readonly __creationFlowId: unique symbol };
export type CreationFlowRoot = 'cat' | 'stay';
export type CreationFlowFrameKind = CreationFlowRoot;

export const CAT_HEALTH_DATE_FIELDS = [
  'lastInternalDewormingDate',
  'lastExternalDewormingDate',
  'lastTripleFelineDate',
  'lastRabiesDate',
] as const;
export type CatCreationDateField = 'birthDate' | (typeof CAT_HEALTH_DATE_FIELDS)[number];
export type CatRelatedRecord = 'owner' | 'vet';

export interface CatCreationDraft {
  name: string;
  birthDate: string;
  birthYear?: string;
  yearOnly?: boolean;
  sex: 'MALE' | 'FEMALE' | '';
  breed: string;
  coat: string;
  color: string;
  foodBrand: string;
  foodDetail?: string;
  catalogSelection?: CatCatalogSelection;
  unavailableCatalogFields?: CatCatalogSelectionField[];
  changedCatalogField?: CatCatalogSelectionField;
  litterBrand: string;
  litterPreference?: CatLitterPreference | null;
  personality: string;
  careInstructions?: string;
  notes: string;
  lastInternalDewormerName: string;
  lastInternalDewormingDate: string;
  lastExternalDewormerName: string;
  lastExternalDewormingDate: string;
  lastTripleFelineDate: string;
  lastRabiesDate: string;
  dateDrafts?: Partial<Record<CatCreationDateField, IncompleteTemporalDraft>>;
  relatedRecord?: CatRelatedRecord;
  ownerId: string;
  vetId: string;
  photo: File | null;
  informationalPhotos?: File[];
}

export const STAY_SECTIONS = [
  'owner',
  'cats',
  'dates',
  'transfer',
  'price',
  'deposit',
  'save',
] as const;
export type StaySection = (typeof STAY_SECTIONS)[number];

export interface StayCreationDraft {
  ownerId: string;
  catIds: string[];
  startAt: string;
  endAt: string;
  notes: string;
  agreedAmount: string;
  pricingReason: string;
  transferAssistanceActive?: boolean;
  arrivalTransferRequired?: boolean;
  departureTransferRequired?: boolean;
  transferWaived?: boolean;
  quote?: StayQuoteDraft;
  quotedCatCount?: number;
  pricingQuote?: StayQuoteDraft;
  pricingInputs?: StayQuoteInputs;
  priceFromQuote?: boolean;
  chosenPriceAdjustment?: string | null;
  invalidPriceEntry?: boolean;
  pricingRequested?: boolean;
  chosenPrice?: boolean;
  pricingReasonCode?: FirstPriceReasonCode;
  depositAmount?: string;
  depositDate?: string;
  depositDateDraft?: IncompleteTemporalDraft;
  returnUrl?: string;
}

export interface CreationFlowFrames {
  cat: CatCreationDraft;
  stay: StayCreationDraft;
}

export interface CreationFlowHop {
  from: string;
  to: string;
}
