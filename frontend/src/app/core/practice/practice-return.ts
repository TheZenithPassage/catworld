import { Injectable, effect, inject } from '@angular/core';
import {
  ActivatedRoute,
  ActivatedRouteSnapshot,
  BaseRouteReuseStrategy,
  DetachedRouteHandle,
  destroyDetachedRouteHandle,
} from '@angular/router';
import { filter, map, Subject } from 'rxjs';
import { AuthSessionService } from '../auth/auth-session.service';

// Keep only the form that opened Help. Its component instance and unsaved controls
// never enter the practice database, a URL parameter or browser storage.
@Injectable({ providedIn: 'root' })
export class PracticeReturn extends BaseRouteReuseStrategy {
  private readonly auth = inject(AuthSessionService);
  private parked?: { route: ActivatedRouteSnapshot; handle: DetachedRouteHandle };
  private readonly parking = new Subject<{ route: ActivatedRouteSnapshot; parked: boolean }>();
  private leaving = false;
  private returning = false;

  constructor() {
    super();
    effect(() => {
      if (!this.auth.authenticated()) this.clear();
    });
  }

  park() {
    this.leaving = true;
  }
  cancel() {
    this.leaving = false;
  }
  restore() {
    this.returning = true;
  }

  clear() {
    this.returning = this.leaving = false;
    if (this.parked) destroyDetachedRouteHandle(this.parked.handle);
    this.parked = undefined;
  }

  parkingChanges(route: ActivatedRoute) {
    return this.parking.pipe(
      filter((change) => change.route === route.snapshot),
      map((change) => change.parked),
    );
  }

  keepsEditor(url: string) {
    const path = url.split(/[?#]/)[0].replace(/^\//, '');
    return (
      /\/(new|edit|quote|pricing)$/.test(path) ||
      ['cat-intake', 'nightly-rates', 'catalogs', 'accounts'].includes(path)
    );
  }

  override shouldDetach(route: ActivatedRouteSnapshot) {
    return this.leaving && !!route.component && this.keepsEditor(this.path(route));
  }

  override store(route: ActivatedRouteSnapshot, handle: DetachedRouteHandle | null) {
    this.leaving = false;
    const previous = this.parked;
    this.parked = handle ? { route, handle } : undefined;
    if (handle) this.parking.next({ route, parked: true });
    else if (previous) this.parking.next({ route: previous.route, parked: false });
  }

  override shouldAttach(route: ActivatedRouteSnapshot) {
    return this.returning && !!this.parked && this.path(this.parked.route) === this.path(route);
  }

  override retrieve(route: ActivatedRouteSnapshot) {
    return this.shouldAttach(route) ? this.parked!.handle : null;
  }

  private path(route: ActivatedRouteSnapshot) {
    return route.url.map((segment) => segment.path).join('/');
  }
}
