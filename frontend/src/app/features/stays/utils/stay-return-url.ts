import type { Router } from '@angular/router';

export function calendarReturnUrl(router: Router, value?: string | null): string | null {
  return value?.startsWith('/calendar') ? stayCreationReturnUrl(router, value) : null;
}

export function stayCreationReturnUrl(router: Router, value?: string | null): string | null {
  if (!value || !/^\/(calendar|stays)(?:\?|$)/.test(value)) return null;
  try {
    const url = router.parseUrl(value);
    const segments = url.root.children['primary']?.segments;
    return segments?.length === 1 && ['calendar', 'stays'].includes(segments[0].path)
      ? value
      : null;
  } catch {
    return null;
  }
}
