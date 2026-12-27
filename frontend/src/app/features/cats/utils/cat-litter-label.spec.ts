import { describe, expect, it } from 'vitest';
import { catLitterChoice, catLitterLabel, catOwnLitterDetail } from './cat-litter-label';

describe('cat litter values', () => {
  it('keeps legacy text unassigned and displays explicit choices', () => {
    const labels = {
      ownLitter: 'Personal',
      sharedLitter: 'CatWorld',
      unconfirmedLitter: 'Pending',
    };

    expect(catLitterChoice('Clay')).toBe('own');
    expect(catOwnLitterDetail('Clay')).toBe('Clay');
    expect(catLitterLabel('Clay', labels)).toBe('Clay');
    expect(catLitterLabel('Trae sus propias piedritas', labels)).toBe('Personal');
    expect(catLitterLabel('Usa las de CatWorld', labels)).toBe('CatWorld');
    expect(catLitterLabel(null, labels)).toBe('Pending');
    expect(catLitterLabel('Bentonita', labels, null, null)).toBe('Bentonita');
    expect(catLitterLabel('Bentonita', labels, 'OWN', 'Bentonita')).toBe('Personal · Bentonita');
  });
});
