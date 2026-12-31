import { HttpContext, HttpContextToken } from '@angular/common/http';

export const BACKGROUND_READ = new HttpContextToken(() => false);
export const BACKGROUND_HEADER = 'X-CatWorld-Background';

export function backgroundReadContext(background: boolean): HttpContext | undefined {
  return background ? new HttpContext().set(BACKGROUND_READ, true) : undefined;
}
