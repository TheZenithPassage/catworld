export function stayCatMembership(catIds: readonly string[] | undefined): string[] | undefined {
  return catIds == null ? undefined : [...new Set(catIds)].sort();
}
