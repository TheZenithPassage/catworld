import { calculateStayNights } from '../../stays/utils/stay-nights.util';
import { calendarPracticeScenario, matchesPracticeName } from './calendar-practice-scenario';

describe('Calendar practice', () => {
  it('accepts harmless spelling variations without confusing two families', () => {
    const { families } = calendarPracticeScenario('2026-12-18');
    const {
      owner,
      cats: [luna],
    } = families.ana;
    expect(matchesPracticeName('  aNA    Ruiz ', owner.fullName)).toBe(true);
    expect(matchesPracticeName('AnaRuiz', owner.fullName)).toBe(true);
    expect(matchesPracticeName('Jorge Ruiz', owner.fullName)).toBe(false);
    expect(matchesPracticeName('LUNA ', luna.name)).toBe(true);
    expect(luna.sex).toBe('FEMALE');
    expect(families.laura.cats.map((cat) => cat.name)).toEqual([luna.name, 'Milo']);
    expect(families.laura.owner.fullName).not.toBe(owner.fullName);
  });

  it.each([
    ['2026-12-18', '2026-12-21', '2026-12-28', '2026-12-21', '2027-01-21'],
    ['2026-12-30', '2027-01-02', '2027-01-09', '2027-01-02', '2027-02-02'],
    ['2027-01-26', '2027-01-29', '2027-02-05', '2027-02-01', '2027-03-01'],
    ['2028-01-24', '2028-01-27', '2028-02-03', '2028-01-27', '2028-02-27'],
    ['2027-01-24', '2027-01-27', '2027-02-03', '2027-02-01', '2027-03-01'],
    ['2027-02-22', '2027-02-25', '2027-03-04', '2027-02-25', '2027-03-25'],
    ['2028-02-26', '2028-02-29', '2028-03-07', '2028-03-01', '2028-04-01'],
  ])('builds both visits and the mistaken month from %s', (date, start, end, wrong, corrected) => {
    const { firstVisit, conflictingAttempt, returnVisit, supportingVisits, visitToCancel } =
      calendarPracticeScenario(date);
    expect(firstVisit.booking).toMatchObject({
      startAt: start + 'T11:00',
      endAt: end + 'T18:00',
      overrideVaccineConflicts: false,
      pricingDecision: { pricePending: true },
    });
    const attempted = conflictingAttempt.booking;
    const second = returnVisit.booking;
    expect(attempted.startAt).toBe(wrong + 'T11:00');
    expect(second.startAt).toBe(corrected + 'T11:00');
    expect(attempted.endAt.slice(8)).toBe(second.endAt.slice(8));
    expect(calculateStayNights(second.startAt, second.endAt)).toBe(2);
    expect(supportingVisits.firstGroup.booking.startAt.slice(0, 7)).toBe(start.slice(0, 7));
    const { kira, pipo, trufa } = supportingVisits;
    for (const { booking } of [kira, pipo, trufa]) {
      expect(booking.startAt.slice(0, 7)).toBe(start.slice(0, 7));
      expect(booking.endAt.slice(0, 7)).toBe(start.slice(0, 7));
    }
    expect(kira.booking.startAt.slice(8, 10)).toBe('01');
    expect(kira.booking.endAt < pipo.booking.startAt).toBe(true);
    expect(pipo.booking.endAt < trufa.booking.startAt).toBe(true);
    expect(supportingVisits.sharedDeparture.booking.endAt).toBe(corrected + 'T16:00');
    const transfer = supportingVisits.withTransfer.booking;
    expect(transfer.departureTransferRequired).toBe(true);
    expect(calculateStayNights(second.startAt, transfer.endAt)).toBe(1);
    expect(visitToCancel.booking.startAt.slice(0, 7)).toBe(corrected.slice(0, 7));
    expect(
      visitToCancel.booking.endAt < second.startAt || visitToCancel.booking.startAt > second.endAt,
    ).toBe(true);
  });
});
