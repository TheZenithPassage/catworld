import { HttpErrorResponse } from '@angular/common/http';
import { CatsTranslations } from '../../../core/i18n/translations/cats.translations';

type PhotoErrors = CatsTranslations['photo']['errors'];

const errorKeys = {
  CAT_PHOTO_FILE_TOO_LARGE: 'fileTooLarge',
  CAT_PHOTO_UNSUPPORTED_FORMAT: 'unsupportedFormat',
  CAT_PHOTO_DIMENSIONS_TOO_LARGE: 'dimensionsTooLarge',
  CAT_PHOTO_UNDECODABLE: 'undecodable',
  CAT_PHOTO_INTENT_CONFLICT: 'intentConflict',
  DEMO_PHOTO_UPLOAD_LIMIT_REACHED: 'demoUploadLimitReached',
} as const satisfies Record<string, keyof PhotoErrors>;

export function catPhotoErrorMessage(error: unknown, errors: PhotoErrors): string | null {
  const key = catPhotoErrorKey(error);
  return key ? errors[key] : null;
}

export function catPhotoErrorKey(error: unknown): keyof PhotoErrors | null {
  if (!(error instanceof HttpErrorResponse)) return null;
  if (error.status === 413) return 'requestTooLarge';
  const body: unknown = error.error;
  if (!isErrorBody(body)) return null;
  return errorKeys[body.code as keyof typeof errorKeys] ?? null;
}

function isErrorBody(value: unknown): value is { code: string } {
  return (
    typeof value === 'object' && value !== null && 'code' in value && typeof value.code === 'string'
  );
}
