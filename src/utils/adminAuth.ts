import type { AppSection, UserRole } from '../types/textile';

export const PRIMARY_ADMIN_EMAIL = 'abhishek141992@gmail.com';

export const NON_ADMIN_ROLES: readonly UserRole[] = ['operator', 'approver', 'accountant'];

export interface AdminAuthUserLike {
  uid: string;
  email: string | null;
  emailVerified?: boolean;
  displayName?: string | null;
}

export interface CloudTeamRoleRecord {
  role?: unknown;
  active?: unknown;
}

/**
 * Verifies whether a Firebase-authenticated user is authorized as a Mill Admin.
 * Matches Firestore security rules `isAdmin()` logic:
 * - Must have a verified email
 * - Either matches the primary admin email OR holds an active `admin` document in `teamRoles/{uid}`.
 */
export function isAuthorizedAdminAccount(
  user: AdminAuthUserLike | null | undefined,
  cloudTeamRole?: CloudTeamRoleRecord | null
): boolean {
  if (!user || !user.email) return false;
  if (user.emailVerified === false) return false;

  const normalizedEmail = user.email.trim().toLowerCase();
  if (normalizedEmail === PRIMARY_ADMIN_EMAIL) {
    return true;
  }

  if (
    cloudTeamRole &&
    cloudTeamRole.role === 'admin' &&
    cloudTeamRole.active === true
  ) {
    return true;
  }

  return false;
}

/**
 * Ensures the active role can never escalate to `admin` unless Admin authentication is verified.
 */
export function resolveAllowedRole(
  requestedRole: UserRole,
  isAdminAuthenticated: boolean
): UserRole {
  if (requestedRole === 'admin' && !isAdminAuthenticated) {
    return 'operator';
  }
  return requestedRole;
}

/**
 * Checks whether a section can be opened under current authentication state.
 * All operational sections open without login; Admin-only sections require Admin login.
 */
export function canAccessSection(
  section: AppSection,
  isAdminAuthenticated: boolean
): boolean {
  if (section === 'clientControl') {
    return isAdminAuthenticated;
  }
  return true;
}

/**
 * Resolves the safe initial section when opening the application without Admin login.
 */
export function resolveSafeSection(
  requestedSection: AppSection,
  isAdminAuthenticated: boolean
): AppSection {
  return canAccessSection(requestedSection, isAdminAuthenticated)
    ? requestedSection
    : 'dashboard';
}
