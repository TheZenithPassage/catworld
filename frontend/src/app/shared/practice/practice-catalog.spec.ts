import { canStudy } from '../../core/practice/practice-sections';
import { studyPath, recoveryIndex, resumeTitle } from './practice-catalog';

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

  it('resumes at the next permitted exercise on either business day, including in Help', () => {
    const saved = {
      scope: 'full' as const,
      pending: 'confirm-first-agreement',
      episode: 'first-price-agreement',
      referenceDate: '2026-12-18',
    };
    const staff = studyPath(false, saved.scope);
    for (const date of ['2026-12-18', '2026-12-19']) {
      const next = staff[recoveryIndex(staff, date, saved)];
      expect(next.id).toBe('compare-rate-periods');
      expect(resumeTitle(false, date, saved, 'es')).toBe(next.title.es);
      expect(resumeTitle(true, date, saved, 'es')).toBe('Acordar el primer precio');
    }
  });

  it('respects section boundaries when every remaining exercise is denied', () => {
    const saved = {
      scope: 'pricing' as const,
      pending: 'confirm-first-agreement',
      episode: 'first-price-agreement',
      referenceDate: '2026-12-18',
    };
    const date = saved.referenceDate;
    const section = studyPath(false, saved.scope);
    expect(section.map((task) => task.id)).toEqual(['record-deposit']);
    expect(recoveryIndex(section, date, saved)).toBe(section.length);
    expect(resumeTitle(false, date, saved, 'en')).toBeUndefined();
    const continuing = { ...saved, continuing: true };
    const full = studyPath(false, saved.scope, continuing.continuing);
    expect(full[recoveryIndex(full, date, continuing)].id).toBe('compare-rate-periods');
  });

  it('only offers continuation from a denied section if a later lesson is available', () => {
    const saved = {
      scope: 'intake' as const,
      pending: 'review-second-cat',
      episode: 'review-vaccination-records',
      referenceDate: '2026-12-18',
    };
    const date = saved.referenceDate;
    expect(studyPath(false, saved.scope)).toEqual([]);
    expect(resumeTitle(false, date, saved, 'en')).toBeUndefined();
    const continuing = { ...saved, continuing: true };
    const remaining = studyPath(false, saved.scope, true);
    expect(remaining[recoveryIndex(remaining, date, continuing)].id).toBe('record-first-vaccine');
    expect(resumeTitle(false, date, continuing, 'en')).toBe(remaining[0].title.en);
  });
});
