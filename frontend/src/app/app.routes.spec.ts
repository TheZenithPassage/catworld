import { confirmCatDraftNavigation, routes } from './app.routes';
import { adminGuard } from './core/auth/admin.guard';
import { authGuard } from './core/auth/auth.guard';

describe('application routes', () => {
  it('lands on the authenticated calendar and exposes quote and preparation routes', () => {
    expect(routes.find(({ path }) => path === '')).toEqual({
      path: '',
      pathMatch: 'full',
      redirectTo: 'calendar',
    });
    for (const path of ['calendar', 'stays/quote', 'operations/arrivals']) {
      expect(routes.find((route) => route.path === path)).toMatchObject({
        canActivate: [authGuard],
        loadComponent: expect.any(Function),
      });
    }
  });

  it('protects catalog management with the admin guard', () => {
    const catalog = routes.find((candidate) => candidate.path === 'catalogs');
    expect(catalog?.canActivate).toEqual([adminGuard]);
    expect(catalog?.loadComponent).toBeDefined();
  });

  it('protects monthly payments with the admin guard', () => {
    const route = routes.find((candidate) => candidate.path === 'payments');
    expect(route?.canActivate).toEqual([adminGuard]);
    expect(route?.loadComponent).toBeDefined();
  });

  it('loads operations tasks on demand behind the authentication guard', () => {
    const route = routes.find((candidate) => candidate.path === 'operations/tasks');
    expect(route?.canActivate).toEqual([authGuard]);
    expect(route?.canDeactivate).toEqual([confirmCatDraftNavigation]);
    expect(route?.runGuardsAndResolvers).toBe('always');
    expect(route?.loadComponent).toBeDefined();
  });

  it('protects the sensitive activity route with the admin guard', () => {
    const route = routes.find((candidate) => candidate.path === 'sensitive-activity');
    expect(route).toBeDefined();
    expect(route?.canActivate).toEqual([adminGuard]);
    expect(route?.loadComponent).toBeDefined();
  });

  it('exposes only the authenticated pricing route for post-creation stay economics', () => {
    const pricing = routes.find((candidate) => candidate.path === 'stays/:id/pricing');
    expect(pricing?.canActivate).toEqual([authGuard]);
    expect(pricing?.loadComponent).toBeDefined();
    expect(routes.some((candidate) => candidate.path === 'stays/:id/edit')).toBe(false);
  });
});
