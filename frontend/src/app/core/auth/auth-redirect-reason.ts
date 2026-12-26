export const ACCOUNT_DELETION_FORBIDDEN_REASON = 'account-deletion-forbidden';

export function isLoginRoute(url: string): boolean {
  return /^\/login(?:[;/?#]|$)/.test(url);
}
