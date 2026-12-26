import type { StayQuoteBasis, StayQuotePreviewRequest } from '../models/stay-quote.model';
import type { Stay } from '../models/stay.model';

export function stayQuoteBasis(stay: Stay): StayQuoteBasis {
  return {
    startAt: stay.startAt,
    endAt: stay.endAt,
    catCount: stay.catIds.length,
    arrivalTransferRequired: Boolean(stay.arrivalTransferRequired),
    departureTransferRequired: Boolean(stay.departureTransferRequired),
    transferWaived: Boolean(
      (stay.arrivalTransferRequired || stay.departureTransferRequired) && stay.transferWaived,
    ),
  };
}

export function quoteWithCapturedLitter(
  stay: Stay,
  basis: StayQuoteBasis = stayQuoteBasis(stay),
): StayQuotePreviewRequest {
  const litterMode = stay.quotePricing?.litterMode;
  const litterAmount = stay.quotePricing?.litterAmount ?? stay.litter?.subtotal;
  if (litterMode === 'WAIVED') return { ...basis, litterMode };
  if (litterMode === 'OMITTED' || litterAmount == null) return basis;
  return { ...basis, litterMode: 'AMOUNT', litterAmount };
}
