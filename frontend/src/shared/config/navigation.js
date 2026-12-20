/**
 * Single source of truth for SafeRoute workspace routes, labels, and RBAC permissions.
 * Used by both App.jsx (route guards) and AppShell.jsx (sidebar navigation).
 */

export const WORKSPACE_ROUTES = [
  {
    id: 'dispatcher',
    to: '/dispatcher',
    label: 'Dispatcher Console',
    allowedRoles: ['Dispatcher', 'Admin'],
    requiredRoleHint: 'Dispatcher',
  },
  {
    id: 'driver',
    to: '/driver',
    label: 'Driver Console',
    allowedRoles: ['Driver', 'Admin'],
    requiredRoleHint: 'Driver',
  },
  {
    id: 'hospital',
    to: '/hospital',
    label: 'Hospital Desk',
    allowedRoles: ['Hospital', 'Admin'],
    requiredRoleHint: 'Hospital',
  },
  {
    id: 'analytics',
    to: '/analytics',
    label: 'Analytics & CN',
    allowedRoles: ['Dispatcher', 'Admin'],
    requiredRoleHint: 'Dispatcher',
  },
  {
    id: 'admin',
    to: '/admin',
    label: 'System Admin',
    allowedRoles: ['Admin'],
    requiredRoleHint: 'Admin',
  },
];

export const CHATBOT_ALLOWED_ROLES = ['Dispatcher', 'Admin'];

export function getAllowedRoutes(role) {
  return WORKSPACE_ROUTES.filter((route) => route.allowedRoles.includes(role));
}

export function getRestrictedRoutes(role) {
  return WORKSPACE_ROUTES.filter((route) => !route.allowedRoles.includes(role));
}
