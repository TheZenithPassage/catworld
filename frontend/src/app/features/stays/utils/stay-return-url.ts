import type { Router } from '@angular/router';

export function calendarReturnUrl(router: Router, value?: string | null): string | null {
  if (!value || !/^\/calendar(?:\?|$)/.test(value)) return null;
  try {
    const url = router.parseUrl(value);
    const segments = url.root.children['primary']?.segments;
    return segments?.length === 1 && segments[0].path === 'calendar' ? value : null;
  } catch {
    return null;
  }
}
