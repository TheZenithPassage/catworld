import { HttpErrorResponse } from '@angular/common/http';
import { writeOutcomeUnconfirmed } from './write-outcome';

describe('writeOutcomeUnconfirmed', () => {
  it('distinguishes uncertain outcomes from definite client rejections', () => {
    for (const status of [0, 200, 201, 408, 500, 503]) {
      expect(writeOutcomeUnconfirmed(new HttpErrorResponse({ status }))).toBe(true);
    }
    expect(writeOutcomeUnconfirmed(new Error('network'))).toBe(true);
    for (const status of [400, 401, 403, 409, 413, 429]) {
      expect(writeOutcomeUnconfirmed(new HttpErrorResponse({ status }))).toBe(false);
    }
  });
});
