export function keepsMatchingDraftEdit<T>(
  draft: T,
  baseline: T,
  latest: T,
  wasMatchingEdit: boolean,
  same: (left: T, right: T) => boolean = Object.is,
): boolean {
  return same(draft, latest) && (wasMatchingEdit || !same(draft, baseline));
}
