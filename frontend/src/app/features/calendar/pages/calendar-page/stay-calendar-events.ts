import { EventInput } from '@fullcalendar/core';

import { Stay } from '../../../stays/models/stay.model';
import { getStayStatus, StayStatus } from '../../../stays/utils/stay-status.util';
import { STAY_COLOR_PALETTE, StayCalendarColor } from './stay-calendar-colors';
import { CalendarDisplayMode } from './calendar-display-mode';
import { CalendarDailyAggregate, isCalendarAttendanceDay } from './calendar-daily-aggregate';

type CompactMarkerKind = 'start' | 'end';

export type StayCalendarCompactMarkerLabels = Record<CompactMarkerKind, string>;

export interface StayCalendarTransferIndicatorLabels {
  arrival: string;
  departure: string;
  arrivalAndDeparture: string;
}

export type StayCalendarTransferIndicatorKind = 'arrival' | 'departure' | 'arrival-and-departure';

export type StayCalendarBoundaryKind = 'arrival' | 'departure' | 'arrival-and-departure';

const ARRIVAL_MARKER_COLOR = 'var(--color-arrival)';
const DEPARTURE_MARKER_COLOR = 'var(--color-departure)';

export interface DailyCountEventLabels {
  singular: string;
  plural: string;
  accessibleSingular: string;
  accessiblePlural: string;
}

const EMPTY_COMPACT_MARKER_LABELS: StayCalendarCompactMarkerLabels = {
  start: '',
  end: '',
};

const EMPTY_TRANSFER_INDICATOR_LABELS: StayCalendarTransferIndicatorLabels = {
  arrival: '',
  departure: '',
  arrivalAndDeparture: '',
};

interface ToStayCalendarEventsParams {
  visibleStays: Stay[];
  businessNow: string;
  dailyAggregates?: CalendarDailyAggregate[];
  colorAssignments: Map<string, StayCalendarColor>;
  displayMode: CalendarDisplayMode;
  compactMarkerLabels?: StayCalendarCompactMarkerLabels;
  transferIndicatorLabels?: StayCalendarTransferIndicatorLabels;
  dailyCountLabels?: DailyCountEventLabels;
}

export function toStayCalendarEvents({
  visibleStays,
  businessNow,
  dailyAggregates = [],
  colorAssignments,
  displayMode,
  compactMarkerLabels = EMPTY_COMPACT_MARKER_LABELS,
  transferIndicatorLabels = EMPTY_TRANSFER_INDICATOR_LABELS,
  dailyCountLabels,
}: ToStayCalendarEventsParams): EventInput[] {
  if (displayMode === 'daily-counts') {
    return dailyCountLabels
      ? dailyAggregates
          .filter((aggregate) => aggregate.count > 0)
          .map((aggregate) => toDailyCountEvent(aggregate, dailyCountLabels))
      : [];
  }

  if (displayMode === 'daily-labels') {
    return visibleStays.flatMap((stay) =>
      toDailyCalendarEvents(
        stay,
        getStayStatus(stay, businessNow),
        colorAssignments.get(stay.stayId),
        transferIndicatorLabels,
      ),
    );
  }

  return visibleStays.flatMap((stay) =>
    toCompactCalendarEvents(
      stay,
      getStayStatus(stay, businessNow),
      compactMarkerLabels,
      transferIndicatorLabels,
    ),
  );
}

function toDailyCountEvent(
  aggregate: CalendarDailyAggregate,
  labels: DailyCountEventLabels,
): EventInput {
  const title = formatCountLabel(
    aggregate.count === 1 ? labels.singular : labels.plural,
    aggregate.count,
  );
  const accessibleName = formatCountLabel(
    aggregate.count === 1 ? labels.accessibleSingular : labels.accessiblePlural,
    aggregate.count,
  );

  return {
    id: `daily-count-${aggregate.date}`,
    title,
    start: aggregate.date,
    allDay: true,
    classNames: ['daily-count-event'],
    extendedProps: {
      eventKind: 'daily-count',
      dailyAggregate: aggregate,
      dailyCountAccessibleName: accessibleName,
      dailyCountNumeral: String(aggregate.count),
    },
  };
}

function formatCountLabel(template: string, count: number): string {
  return template.replace('{{count}}', String(count));
}

export function compareStayCalendarEvents(
  firstEvent: unknown,
  secondEvent: unknown,
  priorityStayId?: string | null,
): number {
  // Keep the reservation being taught at the top as nearby labels appear.
  if (priorityStayId) {
    const firstHasPriority = getEventExtendedProp(firstEvent, 'stayId') === priorityStayId;
    const secondHasPriority = getEventExtendedProp(secondEvent, 'stayId') === priorityStayId;
    if (firstHasPriority !== secondHasPriority) return firstHasPriority ? -1 : 1;
  }

  const startComparison = compareEventStringProp(firstEvent, secondEvent, 'stayStartAt');

  if (startComparison !== 0) {
    return startComparison;
  }

  const durationComparison =
    getEventNumberProp(secondEvent, 'stayDurationDays') -
    getEventNumberProp(firstEvent, 'stayDurationDays');

  if (durationComparison !== 0) {
    return durationComparison;
  }

  const markerComparison =
    getEventNumberProp(firstEvent, 'compactMarkerOrder') -
    getEventNumberProp(secondEvent, 'compactMarkerOrder');

  if (markerComparison !== 0) {
    return markerComparison;
  }

  const createdAtComparison = compareEventStringProp(firstEvent, secondEvent, 'stayCreatedAt');

  if (createdAtComparison !== 0) {
    return createdAtComparison;
  }

  return getEventTitleProp(firstEvent).localeCompare(getEventTitleProp(secondEvent));
}

function toCompactCalendarEvents(
  stay: Stay,
  status: StayStatus,
  compactMarkerLabels: StayCalendarCompactMarkerLabels,
  transferIndicatorLabels: StayCalendarTransferIndicatorLabels,
): EventInput[] {
  return [
    toCompactCalendarEvent(
      stay,
      stay.startAt.slice(0, 10),
      status,
      'start',
      compactMarkerLabels,
      transferIndicatorLabels,
    ),
    toCompactCalendarEvent(
      stay,
      stay.endAt.slice(0, 10),
      status,
      'end',
      compactMarkerLabels,
      transferIndicatorLabels,
    ),
  ];
}

function toCompactCalendarEvent(
  stay: Stay,
  dateValue: string,
  status: StayStatus,
  markerKind: CompactMarkerKind,
  compactMarkerLabels: StayCalendarCompactMarkerLabels,
  transferIndicatorLabels: StayCalendarTransferIndicatorLabels,
): EventInput {
  const accent = markerKind === 'start' ? ARRIVAL_MARKER_COLOR : DEPARTURE_MARKER_COLOR;
  const catNames = stay.cats.map((cat) => cat.name);

  return {
    id: `${stay.stayId}-${markerKind}-${dateValue}`,
    groupId: stay.stayId,
    title: catNames.join(', '),
    start: dateValue,
    allDay: true,
    ...getEventColor(status, accent),
    classNames: getStayEventClassNames(status, [
      'stay-event--compact',
      `stay-event--compact-${markerKind}`,
    ]),
    extendedProps: {
      stayId: stay.stayId,
      ownerName: stay.ownerName,
      catNames,
      status,
      stayStartAt: stay.startAt,
      stayCreatedAt: stay.createdAt,
      stayDurationDays: getStayDurationDays(stay),
      compactMarkerKind: markerKind,
      compactMarkerOrder: getCompactMarkerOrder(markerKind),
      compactMarkerLabel: compactMarkerLabels[markerKind],
      boundaryKind: getBoundaryKind(markerKind === 'start', markerKind === 'end'),
      transferIndicator: getTransferIndicator(
        stay,
        markerKind === 'start',
        markerKind === 'end',
        transferIndicatorLabels,
      ),
      transferIndicatorKind: getTransferIndicatorKind(
        stay,
        markerKind === 'start',
        markerKind === 'end',
      ),
    },
  };
}

function toDailyCalendarEvents(
  stay: Stay,
  status: StayStatus,
  color: StayCalendarColor | undefined,
  transferIndicatorLabels: StayCalendarTransferIndicatorLabels,
): EventInput[] {
  const currentDate = new Date(stay.startAt.slice(0, 10));
  const lastDate = new Date(stay.endAt.slice(0, 10));
  const events: EventInput[] = [];

  while (currentDate <= lastDate) {
    const date = currentDate.toISOString().slice(0, 10);
    if (
      date === stay.startAt.slice(0, 10) ||
      currentDate.getTime() === lastDate.getTime() ||
      isCalendarAttendanceDay(stay, date)
    ) {
      events.push(toCalendarEventForDate(stay, date, status, color, transferIndicatorLabels));
    }
    currentDate.setUTCDate(currentDate.getUTCDate() + 1);
  }

  return events;
}

function toCalendarEventForDate(
  stay: Stay,
  dateValue: string,
  status: StayStatus,
  color: StayCalendarColor | undefined,
  transferIndicatorLabels: StayCalendarTransferIndicatorLabels,
): EventInput {
  const isArrivalBoundary = dateValue === stay.startAt.slice(0, 10);
  const isDepartureBoundary = dateValue === stay.endAt.slice(0, 10);
  const catNames = stay.cats.map((cat) => cat.name);

  return {
    id: `${stay.stayId}-${dateValue}`,
    groupId: stay.stayId,
    title: catNames.join(', '),
    start: dateValue,
    allDay: true,
    ...getEventColor(status, color),
    classNames: getStayEventClassNames(status),
    extendedProps: {
      stayId: stay.stayId,
      ownerName: stay.ownerName,
      catNames,
      status,
      stayStartAt: stay.startAt,
      stayCreatedAt: stay.createdAt,
      stayDurationDays: getStayDurationDays(stay),
      boundaryKind: getBoundaryKind(isArrivalBoundary, isDepartureBoundary),
      transferIndicator: getTransferIndicator(
        stay,
        isArrivalBoundary,
        isDepartureBoundary,
        transferIndicatorLabels,
      ),
      transferIndicatorKind: getTransferIndicatorKind(stay, isArrivalBoundary, isDepartureBoundary),
    },
  };
}

function getBoundaryKind(
  isArrivalBoundary: boolean,
  isDepartureBoundary: boolean,
): StayCalendarBoundaryKind | null {
  if (isArrivalBoundary && isDepartureBoundary) {
    return 'arrival-and-departure';
  }

  if (isArrivalBoundary) {
    return 'arrival';
  }

  return isDepartureBoundary ? 'departure' : null;
}

function getTransferIndicator(
  stay: Stay,
  isArrivalBoundary: boolean,
  isDepartureBoundary: boolean,
  labels: StayCalendarTransferIndicatorLabels,
): string {
  if (
    isArrivalBoundary &&
    isDepartureBoundary &&
    stay.arrivalTransferRequired === true &&
    stay.departureTransferRequired === true
  ) {
    return labels.arrivalAndDeparture;
  }

  if (isArrivalBoundary && stay.arrivalTransferRequired === true) {
    return labels.arrival;
  }

  if (isDepartureBoundary && stay.departureTransferRequired === true) {
    return labels.departure;
  }

  return '';
}

function getTransferIndicatorKind(
  stay: Stay,
  isArrivalBoundary: boolean,
  isDepartureBoundary: boolean,
): StayCalendarTransferIndicatorKind | null {
  if (
    isArrivalBoundary &&
    isDepartureBoundary &&
    stay.arrivalTransferRequired === true &&
    stay.departureTransferRequired === true
  ) {
    return 'arrival-and-departure';
  }

  if (isArrivalBoundary && stay.arrivalTransferRequired === true) {
    return 'arrival';
  }

  return isDepartureBoundary && stay.departureTransferRequired === true ? 'departure' : null;
}

function getStayEventClassNames(status: StayStatus, extraClassNames: string[] = []): string[] {
  return [`stay-event--${status}`, ...extraClassNames];
}

function getCompactMarkerOrder(markerKind: CompactMarkerKind): number {
  return markerKind === 'start' ? 1 : 2;
}

function getEventColor(
  status: StayStatus,
  accent: StayCalendarColor = STAY_COLOR_PALETTE[0],
): Pick<EventInput, 'backgroundColor' | 'borderColor' | 'textColor'> {
  const muted = status === 'checked-out' || status === 'cancelled';
  const strip =
    status === 'cancelled'
      ? 'var(--color-text-muted)'
      : muted
        ? `color-mix(in srgb, ${accent} 55%, var(--color-text-muted))`
        : accent;
  return {
    backgroundColor: `color-mix(in srgb, ${strip} ${muted ? 9 : 20}%, var(--color-surface))`,
    borderColor: strip,
    textColor: muted ? 'var(--color-text-muted)' : 'var(--color-text)',
  };
}

function getStayDurationDays(stay: Stay): number {
  const startDay = Date.parse(stay.startAt.slice(0, 10));
  const endDay = Date.parse(stay.endAt.slice(0, 10));
  return (endDay - startDay) / 86_400_000 + 1;
}

function compareEventStringProp(
  firstEvent: unknown,
  secondEvent: unknown,
  propertyName: string,
): number {
  return getEventStringProp(firstEvent, propertyName).localeCompare(
    getEventStringProp(secondEvent, propertyName),
  );
}

function getEventStringProp(event: unknown, propertyName: string): string {
  const value = getEventExtendedProp(event, propertyName);

  return typeof value === 'string' ? value : '';
}

function getEventNumberProp(event: unknown, propertyName: string): number {
  const value = getEventExtendedProp(event, propertyName);

  return typeof value === 'number' ? value : 0;
}

function getEventTitleProp(event: unknown): string {
  if (
    typeof event === 'object' &&
    event !== null &&
    'title' in event &&
    typeof event.title === 'string'
  ) {
    return event.title;
  }

  return '';
}

function getEventExtendedProp(event: unknown, propertyName: string): unknown {
  if (
    typeof event !== 'object' ||
    event === null ||
    !('extendedProps' in event) ||
    typeof event.extendedProps !== 'object' ||
    event.extendedProps === null
  ) {
    return null;
  }

  return (event.extendedProps as Record<string, unknown>)[propertyName];
}
