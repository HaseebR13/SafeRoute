/**
 * Design tokens matching SafeRoute Implementation Plan (Section 3).
 */
export const TOKENS = {
  canvas: '#F8FAFC',
  surface: '#FFFFFF',
  border: '#E2E8F0',
  emergencyBlue: '#1D4ED8',
  criticalCrimson: '#DC2626',
  cautionAmber: '#D97706',
  availableEmerald: '#059669',
};

export const ROLES = {
  ADMIN: 'Admin',
  DISPATCHER: 'Dispatcher',
  DRIVER: 'Driver',
  HOSPITAL: 'Hospital',
};

export const ROLE_HOME = {
  Admin: '/admin',
  Dispatcher: '/dispatcher',
  Driver: '/driver',
  Hospital: '/hospital',
};

export const EMERGENCY_TYPES = [
  'Cardiac Arrest',
  'Road Traffic Accident',
  'Trauma / Bleeding',
  'Respiratory Distress',
  'Stroke / Neurological',
  'General Emergency',
];

export const INCIDENT_STATES = [
  'Registered',
  'Assigned',
  'EnRoute',
  'AtScene',
  'Transporting',
  'HospitalArrived',
  'Closed',
  'Cancelled',
];

export const STATE_LABELS = {
  Registered: 'Queued',
  Assigned: 'Assigned',
  EnRoute: 'En Route',
  AtScene: 'At Scene',
  Transporting: 'Transporting',
  HospitalArrived: 'Hospital Arrived',
  Reselect: 'Reroute Needed',
  Closed: 'Closed',
  Cancelled: 'Cancelled',
};
