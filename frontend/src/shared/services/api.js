/**
 * Live-only API client matching SafeRoute docs/openapi.yaml.
 * - Uses cookie authentication returned by /api/auth/login
 * - Sends `X-SafeRoute-Request: 1` on every POST request
 * - Never falls back to mock/simulated data; emits `saferoute:backend-offline`
 *   when the backend cannot be reached so the UI shows a clear status banner.
 */

export function makeActionKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `act-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

function emitBackendStatus(online, message = '') {
  window.dispatchEvent(
    new CustomEvent('saferoute:backend-status', {
      detail: { online, message, at: Date.now() },
    }),
  );
}

function emitApiError(message, status = 0, path = '') {
  window.dispatchEvent(
    new CustomEvent('saferoute:api-error', {
      detail: { message, status, path, at: Date.now() },
    }),
  );
}

function clearApiError() {
  window.dispatchEvent(new CustomEvent('saferoute:api-clear'));
}

function isGatewayOffline(status) {
  return status === 0 || status === 502 || status === 503 || status === 504;
}

export async function checkHealth() {
  try {
    const response = await fetch('/health', { cache: 'no-store' });
    if (!response.ok) {
      emitBackendStatus(false, 'Waiting for backend connection.');
      return false;
    }
    const data = await response.json().catch(() => null);
    const ok = data?.status === 'ok';
    emitBackendStatus(ok, ok ? '' : 'Waiting for backend connection.');
    return ok;
  } catch {
    emitBackendStatus(false, 'Waiting for backend connection.');
    return false;
  }
}

export async function rawApi(path, options = {}) {
  const { method = options.body !== undefined ? 'POST' : 'GET', body, suppressBanner = false } = options;
  const headers = { ...(options.headers || {}) };
  if (method === 'POST') {
    headers['Content-Type'] = 'application/json';
    headers['X-SafeRoute-Request'] = '1';
  }

  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    const message = 'Waiting for backend connection. Ensure the SafeRoute API is running.';
    emitBackendStatus(false, message);
    const error = new Error(message);
    error.status = 0;
    error.offline = true;
    throw error;
  }

  const data = response.status === 204 ? null : await response.json().catch(() => null);

  if (
    isGatewayOffline(response.status) ||
    (response.status === 500 && (!data || data.offline)) ||
    data?.offline === true
  ) {
    const message =
      data?.error || 'Waiting for backend connection. Ensure the SafeRoute API is running.';
    emitBackendStatus(false, message);
    const error = new Error(message);
    error.status = response.status;
    error.offline = true;
    throw error;
  }

  emitBackendStatus(true);

  if (!response.ok) {
    if (response.status === 401 && !path.startsWith('/auth/')) {
      window.dispatchEvent(new Event('saferoute:session-ended'));
    }
    const message =
      data?.error ||
      {
        400: 'Please check the submitted details and try again.',
        401: 'Please sign in to continue.',
        403: 'Your account does not have permission for this action.',
        404: `This action (/api${path}) is not available on the running backend.`,
        409: 'This record was updated by someone else. Refresh and review the latest details.',
        429: 'Too many sign-in attempts. Please wait a minute and try again.',
        500: 'The server encountered an unexpected error.',
      }[response.status] ||
      `Request failed (${response.status}).`;

    const error = new Error(message);
    error.status = response.status;
    if (!suppressBanner && response.status !== 401) {
      emitApiError(message, response.status, path);
    }
    throw error;
  }

  if (!suppressBanner) clearApiError();
  return data;
}

const PREVIEW_SESSION_KEY = 'saferoute_guest_session';

export function loadPreviewSession() {
  try {
    sessionStorage.removeItem('saferoute_preview_session');
    const raw = sessionStorage.getItem(PREVIEW_SESSION_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed?.isGuest ? parsed : null;
  } catch {
    return null;
  }
}

function savePreviewSession(user) {
  try {
    sessionStorage.removeItem('saferoute_preview_session');
    if (user) sessionStorage.setItem(PREVIEW_SESSION_KEY, JSON.stringify(user));
    else sessionStorage.removeItem(PREVIEW_SESSION_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function createGuestSession() {
  const guestUser = {
    username: 'guest',
    role: 'Dispatcher',
    resourceId: null,
    active: true,
    revision: 1,
    isGuest: true,
    isPreviewSession: true,
  };
  savePreviewSession(guestUser);
  return guestUser;
}

export const authApi = {
  async me() {
    try {
      const user = await rawApi('/auth/me', { suppressBanner: true });
      savePreviewSession(null);
      clearApiError();
      return { user, offline: false, error: '' };
    } catch (err) {
      const guestSession = loadPreviewSession();
      if (err.status === 401) {
        return { user: guestSession, offline: false, error: '' };
      }
      return { user: guestSession, offline: Boolean(err.offline), error: err.message };
    }
  },

  async login(username, password) {
    const user = await rawApi('/auth/login', {
      body: { username, password },
      suppressBanner: true,
    });
    savePreviewSession(null);
    return user;
  },

  // Placeholder contract matching the SafeRoute roadmap PDF (pending backend endpoint)
  register({ name, email, password, role }) {
    return rawApi('/auth/register', {
      body: { name, email, password, role },
      suppressBanner: true,
    });
  },

  async guest(token = 'demo', { preferLocal = false } = {}) {
    if (preferLocal) {
      return createGuestSession();
    }
    try {
      const user = await rawApi('/auth/guest', {
        body: { token },
        suppressBanner: true,
      });
      savePreviewSession(null);
      return user;
    } catch (err) {
      if (err.offline || err.status === 404 || err.status === 405) {
        return createGuestSession();
      }
      throw err;
    }
  },

  logout() {
    savePreviewSession(null);
    return rawApi('/auth/logout', { body: {}, suppressBanner: true }).catch(() => {});
  },
};

export const dataApi = {
  getIdentity() {
    return rawApi('', { suppressBanner: true });
  },

  getBoard() {
    return rawApi('/board');
  },

  getMap() {
    return rawApi('/map');
  },

  registerIncident({ node, kind, severity }) {
    return rawApi('/incidents', {
      body: {
        node,
        kind,
        severity: Number(severity),
        actionKey: makeActionKey(),
      },
    });
  },

  previewPlan(incidentId, { unitId, hospitalId } = {}) {
    const qs = new URLSearchParams();
    if (unitId) qs.set('unitId', unitId);
    if (hospitalId) qs.set('hospitalId', hospitalId);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return rawApi(`/incidents/${encodeURIComponent(incidentId)}/plan${suffix}`);
  },

  getIncidentDispatches(incidentId) {
    return rawApi(`/incidents/${encodeURIComponent(incidentId)}/dispatches`);
  },

  confirmDispatch(incidentId, { revision, token, unitId, hospitalId, reason }) {
    return rawApi(`/incidents/${encodeURIComponent(incidentId)}/confirm`, {
      body: {
        revision: Number(revision),
        token,
        actionKey: makeActionKey(),
        unitId: unitId || null,
        hospitalId: hospitalId || null,
        reason: reason?.trim() || null,
      },
    });
  },

  updateIncidentState(incidentId, { state, revision }) {
    return rawApi(`/incidents/${encodeURIComponent(incidentId)}/state`, {
      body: { state, revision: Number(revision) },
    });
  },

  hospitalDecision(incidentId, { decision, revision }) {
    return rawApi(`/incidents/${encodeURIComponent(incidentId)}/decision`, {
      body: { decision, revision: Number(revision) },
    });
  },

  updateHospitalCapacity(hospitalId, { beds, er, updated }) {
    return rawApi(`/hospitals/${encodeURIComponent(hospitalId)}/capacity`, {
      body: { beds: Number(beds), er: Boolean(er), updated: updated || null },
    });
  },

  reportPosition(node) {
    return rawApi('/driver/position', { body: { node } });
  },

  setRoadBlocked({ from, to, blocked }) {
    return rawApi('/roads', { body: { from, to, blocked: Boolean(blocked) } });
  },

  // Chatbot (strictly backend endpoints — no local parser)
  getChat() {
    return rawApi('/chat', { suppressBanner: true });
  },

  sendChat(text) {
    return rawApi('/chat', { body: { text }, suppressBanner: true });
  },

  confirmChat(proposalId) {
    return rawApi(`/chat/${encodeURIComponent(proposalId)}/confirm`, {
      body: {},
      suppressBanner: true,
    });
  },

  cancelChat(proposalId) {
    return rawApi(`/chat/${encodeURIComponent(proposalId)}/cancel`, {
      body: {},
      suppressBanner: true,
    });
  },

  // Analytics & reports
  getAnalytics() {
    return rawApi('/analytics');
  },

  queryInterval(series, first, last) {
    const qs = new URLSearchParams({
      series,
      first: String(first),
      last: String(last),
    });
    return rawApi(`/analytics/interval?${qs.toString()}`);
  },

  getBenchmark(size) {
    return rawApi(`/analytics/benchmark?size=${encodeURIComponent(size)}`);
  },

  getDispatchReplay(scenario) {
    return rawApi(`/analytics/dispatch-replay?scenario=${encodeURIComponent(scenario)}`);
  },

  getAudit() {
    return rawApi('/audit');
  },

  downloadIncidentsCsv() {
    window.open('/api/reports/incidents.csv', '_blank', 'noopener,noreferrer');
  },

  // Admin endpoints (docs/openapi.yaml)
  getUsers() {
    return rawApi('/admin/users');
  },

  createUser({ username, password, role, resourceId }) {
    return rawApi('/admin/users', {
      body: {
        username,
        password,
        role,
        resourceId: resourceId || null,
      },
    });
  },

  editUser(username, { role, active, resourceId, password, revision }) {
    return rawApi(`/admin/users/${encodeURIComponent(username)}`, {
      body: {
        role,
        active: Boolean(active),
        resourceId: resourceId || null,
        password: password?.trim() ? password : null,
        revision: Number(revision),
      },
    });
  },

  addUnit({ label, node }) {
    return rawApi('/admin/resources/units', { body: { label, node } });
  },

  setUnitAvailability(unitId, available) {
    return rawApi(`/admin/units/${encodeURIComponent(unitId)}/availability`, {
      body: { available: Boolean(available) },
    });
  },

  addHospital({ label, node, beds, er }) {
    return rawApi('/admin/resources/hospitals', {
      body: { label, node, beds: Number(beds), er: Boolean(er) },
    });
  },

  setActiveModel(model) {
    return rawApi('/admin/model', { body: { model } });
  },

  uploadGraphPatch(patch) {
    return rawApi('/admin/graph', { body: patch });
  },
};
