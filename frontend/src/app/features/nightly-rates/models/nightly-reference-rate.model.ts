import { formatLocalDate } from '../../../shared/date/local-date-format';

export const NIGHTLY_REFERENCE_RATE_KEYS = [
  'ONE_CAT',
  'ONE_CAT_7_TO_14',
  'ONE_CAT_15_TO_29',
  'ONE_CAT_30_PLUS',
  'TWO_CATS',
  'THREE_PLUS_CATS',
] as const;

export type NightlyReferenceRateKey = (typeof NIGHTLY_REFERENCE_RATE_KEYS)[number];

export const INITIAL_NIGHTLY_RATE_PERIOD = '1000-01-01';

export interface NightlyReferenceRate {
  key: NightlyReferenceRateKey;
  nightlyRate: string | null;
}

export interface NightlyReferenceRatePeriod {
  effectiveFrom: string;
  current: boolean;
  rates: NightlyReferenceRate[];
}
export function nightlyRatePeriodLabel(
  effectiveFrom: string,
  initialLabel: string,
  locale: string,
): string {
  return effectiveFrom === INITIAL_NIGHTLY_RATE_PERIOD
    ? initialLabel
    : formatLocalDate(effectiveFrom, locale);
}
