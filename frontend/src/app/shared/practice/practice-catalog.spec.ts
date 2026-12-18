import { canStudy } from '../../core/practice/practice-sections';
import { studyPath, recoveryIndex } from './practice-catalog';

describe('Administration walkthrough', () => {
  it('only offers tasks the signed-in operator can perform, including from shortcuts', () => {
    const team = studyPath(false, 'full');
    const ids = team.map((step) => step.id);
    expect(ids).toContain('find-stay');
    expect(ids).toContain('record-first-vaccine');
    expect(ids).toContain('record-deposit');
    expect(ids).not.toContain('extend-stay');
    expect(ids).not.toContain('confirm-first-agreement');
    expect(canStudy('task:extend-stay', false)).toBe(false);
    expect(studyPath(false, 'task:extend-stay')).toHaveLength(0);
    expect(studyPath(true, 'task:extend-stay').map((e) => e.id)).toEqual(['extend-stay']);
    expect(team.some((t) => t.adminOnly || t.optional)).toBe(false);
  });

  it('stops at a section by default, continues in the same order on request and keeps short drills separate', () => {
    const all = studyPath(true, 'full');
    const section = studyPath(true, 'pricing');
    expect(section.map((t) => t.id)).toEqual([
      'record-deposit',
      'confirm-first-agreement',
      'collect-balance',
    ]);
    expect(studyPath(true, 'pricing', true)).toEqual(all.slice(all.indexOf(section[0])));
    expect(studyPath(true, 'task:review-cats', true)).toEqual(studyPath(true, 'intake'));
    expect(all.some((t) => t.optional || t.staffOnly)).toBe(false);
  });

  it('rebuilds the pending activity by identity and starts that episode again after a date change', () => {
    const all = studyPath(true, 'full');
    const saved = {
      scope: 'full' as const,
      pending: 'review-second-cat',
      episode: 'review-vaccination-records',
      referenceDate: '2026-12-18',
    };
    expect(all[recoveryIndex(all, '2026-12-18', saved)].id).toBe('review-second-cat');
    expect(all[recoveryIndex(all, '2026-12-19', saved)].id).toBe('review-first-cat');
  });
});
