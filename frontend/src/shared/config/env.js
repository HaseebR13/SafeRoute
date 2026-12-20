/**
 * Centralized runtime environment config for SafeRoute frontend (Live API mode only).
 */

export const RAW_PUBLIC_ORIGIN = String(import.meta.env.VITE_PUBLIC_ORIGIN || '')
  .trim()
  .replace(/\/+$/, '');

export function getPublicOrigin() {
  return RAW_PUBLIC_ORIGIN || window.location.origin;
}

export const HAS_CUSTOM_PUBLIC_ORIGIN = Boolean(RAW_PUBLIC_ORIGIN);

const parsedPoll = Number(import.meta.env.VITE_POLL_INTERVAL_MS || 4000);
export const POLL_INTERVAL_MS = Number.isFinite(parsedPoll) && parsedPoll >= 2000 ? parsedPoll : 4000;
