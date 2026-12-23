export type Permission =
  | 'read:stats'
  | 'read:members' | 'create:members' | 'update:members' | 'delete:members' | 'update:savings' | 'impersonate:members'
  | 'read:loans' | 'create:loans' | 'approve:loans' | 'delete:loans' | 'create:payments'
  | 'read:cashflow'
  | 'read:expenses' | 'create:expenses' | 'update:expenses' | 'delete:expenses'
  | 'read:npl'
  | 'read:reports' | 'export:reports'
  | 'read:shu'
  | 'read:settings' | 'update:settings'
  | 'read:accounting' | 'create:accounting' | 'manage:accounting' | 'delete:accounting'
  | 'read:documents' | 'manage:documents'
  | 'manage:users';

export const ROLE_PERMISSIONS: Record<string, Permission[]> = {
  viewer: [
    'read:stats',
    'read:members',
    'read:loans',
    'read:shu',
    'read:settings',
    'read:documents',
  ],
  admin: [
    'read:stats',
    'read:members', 'create:members', 'update:members', 'update:savings', 'impersonate:members',
    'read:loans', 'create:loans', 'approve:loans', 'create:payments',
    'read:cashflow',
    'read:expenses', 'create:expenses', 'update:expenses',
    'read:npl',
    'read:reports', 'export:reports',
    'read:shu',
    'read:settings',
    'read:accounting', 'create:accounting', 'manage:accounting',
    'read:documents', 'manage:documents',
  ],
  superadmin: [
    'read:stats',
    'read:members', 'create:members', 'update:members', 'delete:members', 'update:savings', 'impersonate:members',
    'read:loans', 'create:loans', 'approve:loans', 'delete:loans', 'create:payments',
    'read:cashflow',
    'read:expenses', 'create:expenses', 'update:expenses', 'delete:expenses',
    'read:npl',
    'read:reports', 'export:reports',
    'read:shu',
    'read:settings', 'update:settings',
    'read:accounting', 'create:accounting', 'manage:accounting', 'delete:accounting',
    'read:documents', 'manage:documents',
    'manage:users',
  ],
};

export function hasPermission(role: string, permission: Permission): boolean {
  const permissions = ROLE_PERMISSIONS[role] || [];
  return permissions.includes(permission);
}