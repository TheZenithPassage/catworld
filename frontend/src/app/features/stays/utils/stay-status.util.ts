import type { HttpHeaders } from '@angular/common/http';
import { Stay, StayOverviewStatus } from '../models/stay.model';

export type StayStatus = 'cancelled' | 'checked-out' | 'checked-in' | 'reserved';

type StayDates = Pick<Stay, 'status' | 'startAt' | 'endAt' | 'cancelledAt'>;

export const BACKEND_STAY_STATUS: Readonly<Record<StayOverviewStatus, StayStatus>> = {
  RESERVED: 'reserved',
  CHECKED_IN: 'checked-in',
  CHECKED_OUT: 'checked-out',
  CANCELLED: 'cancelled',
};

export function getStayStatus(stay: StayDates, businessNow: string): StayStatus {
  if (stay.status) {
    return BACKEND_STAY_STATUS[stay.status];
  }

  if (stay.cancelledAt) {
    return 'cancelled';
  }

  // Treat the wall-clock values as UTC solely to compare their calendar fields.
  const now = Date.parse(businessNow + 'Z');
  const startAt = Date.parse(stay.startAt + 'Z');
  const endAt = Date.parse(stay.endAt + 'Z');

  if (endAt <= now) {
    return 'checked-out';
  }

  if (startAt <= now && endAt > now) {
    return 'checked-in';
  }

  return 'reserved';
}

export function canModifyStay(stay: StayDates, businessNow: string): boolean {
  const status = getStayStatus(stay, businessNow);

  return status !== 'cancelled' && status !== 'checked-out';
}

export function stayStatusRefreshDelay(headers: HttpHeaders): number | undefined {
  const delay = Number(headers.get('X-Stays-Refresh-After-Ms'));
  return Number.isFinite(delay) && delay > 0 ? Math.min(delay, 2 ** 31 - 1) : undefined;
}

export type StayStatusVisibility = Record<StayStatus, boolean>;

export interface StayStatusFilterOption {
  status: StayStatus;
}

export const STAY_STATUS_FILTER_OPTIONS: StayStatusFilterOption[] = [
  {
    status: 'reserved',
  },
  {
    status: 'checked-in',
  },
  {
    status: 'checked-out',
  },
  {
    status: 'cancelled',
  },
];

export function getDefaultStayStatusVisibility(): StayStatusVisibility {
  return {
    reserved: true,
    'checked-in': true,
    'checked-out': false,
    cancelled: false,
  };
}

export function isStayVisibleByStatus(
  stay: StayDates,
  statusVisibility: StayStatusVisibility,
  businessNow: string,
): boolean {
  return statusVisibility[getStayStatus(stay, businessNow)];
}
