import type { CreateCatRequest, Sex } from '../../cats/models/cat.model';
import type { CreateOwnerRequest } from '../../owners/models/owner.model';
import type { CreateStayRequest } from '../../stays/models/stay.model';

const FIRST_ARRIVAL_OFFSET = 3;
const FIRST_NIGHTS = 7;
const RETURN_NIGHTS = 2;
const ARRIVAL = '11:00';
const DEPARTURE = '18:00';

type PracticeCat = Omit<CreateCatRequest, 'ownerId'>;

function owner(fullName: string, primaryPhone: string): CreateOwnerRequest {
  return {
    fullName,
    primaryPhone,
    address: null,
    secondaryPhone: null,
    secondaryPhoneName: null,
    instagram: null,
    facebook: null,
    notes: null,
  };
}

function familiesFor(reference: Date) {
  const vaccination = dateKey(plusDays(reference, -30));
  const cat = (name: string, sex: Sex): PracticeCat => ({
    name,
    sex,
    birthYear: reference.getUTCFullYear() - 3,
    birthDate: null,
    lastTripleFelineDate: vaccination,
    lastRabiesDate: vaccination,
    breed: null,
    coat: null,
    color: null,
    personality: null,
    notes: null,
    vetId: null,
    lastInternalDewormerName: null,
    lastInternalDewormingDate: null,
    lastExternalDewormerName: null,
    lastExternalDewormingDate: null,
  });

  const luna = cat('Luna', 'FEMALE');
  return {
    ana: { owner: owner('Ana Ruiz', '0000-0001'), cats: [luna] },
    laura: { owner: owner('Laura Vega', '0000-0002'), cats: [{ ...luna }, cat('Milo', 'MALE')] },
    siblings: {
      owner: owner('Mario Paz', '0000-0003'),
      cats: [cat('Coco', 'MALE'), cat('Nina', 'FEMALE')],
    },
    nube: { owner: owner('Julia Vera', '0000-0004'), cats: [cat('Nube', 'FEMALE')] },
    tomas: { owner: owner('Leo Vidal', '0000-0005'), cats: [cat('Tomás', 'MALE')] },
    kira: { owner: owner('Clara Soler', '0000-0006'), cats: [cat('Kira', 'FEMALE')] },
    pipo: { owner: owner('Bruno Costa', '0000-0007'), cats: [cat('Pipo', 'MALE')] },
    trufa: { owner: owner('Inés Gil', '0000-0008'), cats: [cat('Trufa', 'FEMALE')] },
  };
}

export interface PracticeVisit {
  family: keyof ReturnType<typeof familiesFor>;
  booking: Omit<CreateStayRequest, 'ownerId' | 'catIds'>;
}

// Only the pending exercise uses conflictingAttempt. It is never a reservation to restore.
export function calendarPracticeScenario(referenceDate: string) {
  // Treat the business date as calendar fields. Browser time zone and DST must not move a lesson.
  const reference = new Date(referenceDate + 'T00:00:00Z');
  if (!Number.isFinite(reference.getTime()) || dateKey(reference) !== referenceDate) {
    throw new RangeError('Invalid practice date');
  }
  const first = plusDays(reference, FIRST_ARRIVAL_OFFSET);
  const monthStart = plusDays(first, 1 - first.getUTCDate());
  const nextMonth = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 1));
  const { attempt, corrected } = returnDates(first);
  const laterInWeek = plusDays(first, 4);
  const groupArrival =
    laterInWeek.getUTCMonth() === first.getUTCMonth() ? laterInWeek : plusDays(first, -2);
  const cancellation = new Date(
    Date.UTC(
      corrected.getUTCFullYear(),
      corrected.getUTCMonth(),
      corrected.getUTCDate() <= 10 ? 17 : 4,
    ),
  );

  return {
    referenceDate,
    families: familiesFor(reference),
    firstVisit: visit('ana', first, FIRST_NIGHTS),
    conflictingAttempt: visit('ana', attempt, RETURN_NIGHTS),
    returnVisit: visit('ana', corrected, RETURN_NIGHTS),
    supportingVisits: {
      // Spread the extra visits across the displayed month, clear of the return lesson.
      kira: visit('kira', monthStart, 3),
      pipo: visit('pipo', plusDays(monthStart, 11), 4),
      trufa: visit('trufa', plusDays(nextMonth, -4), 3),
      // These must already be visible in the first month, even if Luna arrives on its last day.
      otherLuna: visit('laura', plusDays(first, -1), 3),
      firstGroup: visit('siblings', groupArrival, 2),
      sharedDeparture: visit('siblings', plusDays(corrected, -3), 3, '16:00'),
      withTransfer: visit('nube', plusDays(corrected, -2), 3, DEPARTURE, true),
    },
    visitToCancel: visit('tomas', cancellation, 2),
  };
}

export type CalendarPracticeScenario = ReturnType<typeof calendarPracticeScenario>;

export function matchesPracticeName(entered: string, expected: string): boolean {
  const key = (name: string) => name.replace(/\s+/gu, '').toLowerCase();
  return key(entered) === key(expected);
}

function visit(
  family: PracticeVisit['family'],
  arrival: Date,
  nights: number,
  departure = DEPARTURE,
  departureTransferRequired = false,
): PracticeVisit {
  return {
    family,
    booking: {
      startAt: dateKey(arrival) + 'T' + ARRIVAL,
      endAt: dateKey(plusDays(arrival, nights)) + 'T' + departure,
      departureTransferRequired,
      notes: null,
      overrideVaccineConflicts: false,
      pricingDecision: { pricePending: true },
    },
  };
}

function returnDates(first: Date) {
  // Search inside the original booking. Moving Jan 29–31 a month forward would silently become March.
  for (let offset = 0; offset + RETURN_NIGHTS <= FIRST_NIGHTS; offset++) {
    const attempt = plusDays(first, offset);
    const end = plusDays(attempt, RETURN_NIGHTS);
    if (attempt.getUTCMonth() !== end.getUTCMonth()) continue;
    const corrected = new Date(
      Date.UTC(attempt.getUTCFullYear(), attempt.getUTCMonth() + 1, attempt.getUTCDate()),
    );
    if (plusDays(corrected, RETURN_NIGHTS).getUTCDate() === end.getUTCDate()) {
      return { attempt, corrected };
    }
  }
  throw new RangeError('The practice stay has no repeatable dates');
}

function plusDays(date: Date, days: number) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + days));
}

function dateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}
