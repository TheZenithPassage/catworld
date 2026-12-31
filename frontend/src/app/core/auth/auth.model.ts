export type UserRole = 'ADMIN' | 'STAFF';

export const DEMO_AUTHORIZATION = 'Demo';
export const DEMO_GENERATION_HEADER = 'X-CatWorld-Demo-Generation';
export const STAFF_ACCOUNT_HEADER = 'X-CatWorld-Account';
export const CSRF_HEADER = 'X-CSRF-TOKEN';
export const CSRF_INVALID = 'CSRF_INVALID';
export const SESSION_ALREADY_ACTIVE = 'SESSION_ALREADY_ACTIVE';

export interface AuthUser {
  accountId: string;
  username: string;
  role: UserRole;
}

export interface LoginRequest {
  username: string;
  password: string;
}

export interface StaffLoginRequest extends LoginRequest {
  rememberMe: boolean;
}

export interface PasswordChangeRequest {
  currentPassword: string;
  password: string;
  confirmation: string;
}

export interface RecoveryEmailState {
  available: boolean;
  address: {
    verifiedEmail: string | null;
    pendingEmail: string | null;
  };
}

export interface StaffSessionResponse {
  user: AuthUser | null;
  csrfToken: string;
  idleRemainingMillis?: number | null;
  idleTimeoutMillis?: number | null;
  accountRevision?: string | null;
  accessRevoked?: boolean;
}

export function basicAuthorization({ username, password }: LoginRequest): string {
  const bytes = new TextEncoder().encode(`${username}:${password}`);
  const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join('');
  return `Basic ${btoa(binary)}`;
}
