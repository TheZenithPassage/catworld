import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { RECORDS_URL } from '../../../core/practice/practice-access';
import { CalendarPracticeRun, recordsForPractice } from './calendar-practice-progress';
import { CalendarPracticeScenario, PracticeVisit } from './calendar-practice-scenario';

// These references belong only to a currently allocated database.
export interface PracticeIds {
  ownerId: string | null;
  catId: string | null;
  firstVisitId: string | null;
  returnVisitId: string | null;
  supporting: Partial<
    Record<keyof CalendarPracticeScenario['supportingVisits'] | 'cancellation', string>
  >;
}

interface CreatedRecords {
  families: Record<string, { owner: string; cats: string[] }>;
  visits: Record<string, string>;
}

@Injectable()
export class PracticeRecords {
  private readonly http = inject(HttpClient);

  async prepare(run: CalendarPracticeRun, existing?: PracticeIds): Promise<PracticeIds> {
    const { families, visits, visitToCancel } = recordsForPractice(run);
    const { firstVisit, returnVisit, supportingVisits } = run.scenario;
    const requested = { ...families };
    if (existing) delete requested.ana;
    const selected: Record<string, PracticeVisit> = {
      ...supportingVisits,
      firstVisit,
      returnVisit,
    };
    const bookings = Object.fromEntries(
      Object.entries(selected)
        .filter(([, visit]) => !!requested[visit.family] && visits.includes(visit))
        .map(([key, { family, booking }]) => [key, { family, ...booking, cancelled: false }]),
    );
    if (visitToCancel)
      bookings['cancellation'] = {
        family: visitToCancel.family,
        ...visitToCancel.booking,
        cancelled: true,
      };
    const result: CreatedRecords = Object.keys(requested).length
      ? await firstValueFrom(
          this.http.post<CreatedRecords>(RECORDS_URL, { families: requested, visits: bookings }),
        )
      : { families: {}, visits: {} };
    const ana = result.families['ana'];
    return {
      ownerId: existing?.ownerId ?? ana?.owner ?? null,
      catId: existing?.catId ?? ana?.cats[0] ?? null,
      firstVisitId: existing?.firstVisitId ?? result.visits['firstVisit'] ?? null,
      returnVisitId: existing?.returnVisitId ?? result.visits['returnVisit'] ?? null,
      supporting: { ...existing?.supporting, ...result.visits },
    };
  }
}
