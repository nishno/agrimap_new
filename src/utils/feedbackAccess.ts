import type { Membership, User } from '../types';
import { isRootSuperAdminEmail } from '../types/aiGovernance';

const PRIVILEGED_FEEDBACK_ROLES = new Set([
  'root_super_admin',
  'super admin',
  'super_admin',
  'system admin',
  'system_admin',
  'admin',
  'support',
  'technical support',
  'tech_support'
]);

export function canAccessFeedbackAgentHub(params: {
  currentUser?: User | null;
  isSystemAdmin?: boolean;
  isRoot?: boolean;
  memberships?: Membership[];
}): boolean {
  const { currentUser, isSystemAdmin, isRoot, memberships = [] } = params;
  if (isRoot || isSystemAdmin) return true;
  if (!currentUser) return false;
  if (isRootSuperAdminEmail(currentUser.email)) return true;

  const userRoles = Array.isArray(currentUser.roles) ? currentUser.roles : [];
  if (userRoles.some((r) => PRIVILEGED_FEEDBACK_ROLES.has(String(r).trim().toLowerCase()))) {
    return true;
  }

  const hasMembershipRole = memberships.some(
    (m) =>
      m.userId === currentUser.id &&
      PRIVILEGED_FEEDBACK_ROLES.has(String(m.role || '').trim().toLowerCase())
  );
  return hasMembershipRole;
}
