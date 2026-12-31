import type {
  CatCatalogSelection,
  CatCatalogSelectionField,
  CatCatalogText,
} from '../cats/models/cat.model';

export const CAT_INTAKE_FIELDS = [
  { key: 'name', kind: 'text', required: true, maxLength: 100 },
  { key: 'birthDate', kind: 'date', required: true },
  { key: 'sex', kind: 'sex', required: true },
  { key: 'breed', kind: 'option' },
  { key: 'coat', kind: 'coat' },
  { key: 'color', kind: 'text', maxLength: 100 },
  { key: 'personality', kind: 'text', maxLength: 255 },
  { key: 'careInstructions', kind: 'textarea', maxLength: 2000 },
  { key: 'foodBrand', kind: 'option' },
  { key: 'foodDetail', kind: 'option' },
  { key: 'litterBrand', kind: 'text', maxLength: 100 },
  { key: 'lastTripleFelineDate', kind: 'date' },
  { key: 'lastRabiesDate', kind: 'date' },
  { key: 'lastInternalDewormerName', kind: 'option' },
  { key: 'lastInternalDewormingDate', kind: 'date' },
  { key: 'lastExternalDewormerName', kind: 'option' },
  { key: 'lastExternalDewormingDate', kind: 'date' },
] as const;

export type CatIntakeField = (typeof CAT_INTAKE_FIELDS)[number];
export type CatIntakeFieldKey = CatIntakeField['key'] | 'birthYear';
export type CatIntakeFields = Partial<Record<CatIntakeFieldKey | 'litterDetail', string | null>>;
export type CatIntakeRequestField =
  | Exclude<CatIntakeField['key'], 'litterBrand'>
  | 'profilePhoto'
  | 'vaccineEvidence';
export type CatIntakeReviewField = CatIntakeFieldKey | 'litterDetail' | CatIntakeRequestField;

export const CAT_INTAKE_VACCINE_FIELDS: readonly CatIntakeRequestField[] = [
  'lastTripleFelineDate',
  'lastRabiesDate',
];

export interface CatIntakeCatRequest {
  catId: string;
  fields: CatIntakeRequestField[];
}

export interface CatIntakeEligibleCat {
  catId: string;
  catName: string;
  requestedFields: CatIntakeRequestField[];
  updateFields: CatIntakeRequestField[];
  outstandingFields: CatIntakeReviewField[];
  pendingReviewId?: string | null;
}

export interface CatIntakeInvitationRequest {
  ownerId: string;
  allowNewCats: boolean;
  stayId?: string;
  requests: CatIntakeCatRequest[];
}

export interface ActiveCatIntakeInvitation {
  id: string;
  ownerId: string;
  allowNewCats: boolean;
  expiresAt: string;
}

export interface IssuedCatIntakeInvitation {
  id: string;
  expiresAt: string;
  url: string;
}

export interface CatIntakeReviewItem {
  id: string;
  ownerId: string;
  ownerName: string;
  catId: string | null;
  catName: string;
  submittedAt: string;
}

export interface CatIntakeReviewDetail extends CatIntakeReviewItem {
  current: CatIntakeFields | null;
  proposed: CatIntakeFields;
  conflictFields: CatIntakeFieldKey[];
  unansweredRequestedFields: CatIntakeReviewField[];
  proposedFoodDetailBrand?: string | null;
  currentFoodBrandId?: string | null;
  retiredCatalogFields?: CatCatalogSelectionField[];
  photos: { id: string; frame?: import('../cats/models/cat.model').CatPhotoFrame }[];
  catUpdatedAt: string | null;
  revision: number;
}

export interface CatIntakeReviewVersion {
  expectedCatUpdatedAt: string | null;
  expectedReviewRevision: number;
}

export interface CatIntakePreparationReturn {
  stayId: string;
  reviewId: string | null;
  catName?: string;
  notice?: 'approved' | 'dismissed' | 'unavailable';
}

export interface CatIntakeApproval extends CatIntakeReviewVersion {
  fields: CatIntakeFields;
  photoIds: string[];
  confirmedCatalogText?: CatCatalogText;
  foodVarietyId?: string;
  foodVarietyBrandId?: string;
  catalogOptionIds?: CatCatalogSelection;
  unavailableCatalogFields?: CatCatalogSelectionField[];
}
