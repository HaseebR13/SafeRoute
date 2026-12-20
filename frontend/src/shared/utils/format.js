/**
 * Formatting helpers for SafeRoute (Asia/Karachi PKT timestamps, ETAs, staleness).
 */

export function formatTime(iso) {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Karachi',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatDateTime(iso) {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-GB', {
    timeZone: 'Asia/Karachi',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatMinutes(value) {
  return typeof value === 'number' && Number.isFinite(value)
    ? `${value.toFixed(1)} min`
    : 'Unavailable';
}

export function waitMinutes(createdIso) {
  if (!createdIso) return 0;
  const ms = new Date(createdIso).getTime();
  if (Number.isNaN(ms)) return 0;
  return Math.max(0, (Date.now() - ms) / 60000);
}

export function isStaleTimestamp(iso, maxMinutes = 5) {
  if (!iso) return true;
  const ms = new Date(iso).getTime();
  if (Number.isNaN(ms)) return true;
  return Date.now() - ms > maxMinutes * 60000;
}

export function formatWeightSourceLabel(source) {
  if (!source) return 'Unknown source';
  const s = String(source).toLowerCase();
  if (s.includes('static') || s.includes('fallback')) return 'Default Free-Flow Speeds';
  if (s.includes('baseline') || s.includes('historical')) return 'Historical Traffic Average';
  if (s.includes('forest') || s.includes('predict') || s.includes('ml')) return 'Predicted Traffic Speeds';
  return String(source);
}

export function getSiteCoords(site) {
  if (!site) return null;
  const lat = site.latitude ?? site.lat;
  const lng = site.longitude ?? site.lng;
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;
  return [lat, lng];
}
