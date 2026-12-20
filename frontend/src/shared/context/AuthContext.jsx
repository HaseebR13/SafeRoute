import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { POLL_INTERVAL_MS } from '../config/env.js';
import { authApi, checkHealth } from '../services/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(undefined);
  const [backendOnline, setBackendOnline] = useState(true);
  const [apiError, setApiError] = useState('');

  const clearApiError = useCallback(() => setApiError(''), []);

  const checkSession = useCallback(async () => {
    const result = await authApi.me();
    setUser(result.user);
    setBackendOnline(!result.offline);
    if (result.error && !result.offline) setApiError(result.error);
  }, []);

  useEffect(() => {
    checkSession();
  }, [checkSession]);

  // Listen to backend availability and API error events from api.js
  useEffect(() => {
    const onStatus = (event) => {
      const online = Boolean(event.detail?.online);
      setBackendOnline(online);
      if (online) {
        setApiError((prev) => (prev.startsWith('Waiting for backend connection') ? '' : prev));
      }
    };
    const onError = (event) => {
      setApiError(event.detail?.message || 'Unable to complete request.');
    };
    const onClear = () => setApiError('');
    const onSessionEnded = () => {
      setUser((prev) => (prev?.isPreviewSession ? prev : null));
      setApiError((prev) => prev || 'Your session expired. Please sign in again.');
    };

    window.addEventListener('saferoute:backend-status', onStatus);
    window.addEventListener('saferoute:api-error', onError);
    window.addEventListener('saferoute:api-clear', onClear);
    window.addEventListener('saferoute:session-ended', onSessionEnded);
    return () => {
      window.removeEventListener('saferoute:backend-status', onStatus);
      window.removeEventListener('saferoute:api-error', onError);
      window.removeEventListener('saferoute:api-clear', onClear);
      window.removeEventListener('saferoute:session-ended', onSessionEnded);
    };
  }, []);

  // Poll /health while offline so the UI recovers automatically when the backend starts
  useEffect(() => {
    if (backendOnline) return undefined;
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') {
        checkHealth().then((ok) => {
          if (ok) checkSession();
        });
      }
    }, POLL_INTERVAL_MS);
    return () => clearInterval(id);
  }, [backendOnline, checkSession]);

  const signIn = useCallback(async (username, password) => {
    const nextUser = await authApi.login(username, password);
    setApiError('');
    if (!nextUser?.isPreviewSession) setBackendOnline(true);
    setUser(nextUser);
    return nextUser;
  }, []);

  const signUp = useCallback(async (payload) => {
    const nextUser = await authApi.register(payload);
    setApiError('');
    setBackendOnline(true);
    setUser(nextUser);
    return nextUser;
  }, []);

  const guestSignIn = useCallback(
    async (token = 'demo') => {
      const nextUser = await authApi.guest(token, { preferLocal: !backendOnline });
      setApiError('');
      if (!nextUser?.isPreviewSession) setBackendOnline(true);
      setUser(nextUser);
      return nextUser;
    },
    [backendOnline],
  );

  const signOut = useCallback(async () => {
    await authApi.logout();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        backendOnline,
        apiError,
        clearApiError,
        loading: user === undefined,
        signIn,
        signUp,
        guestSignIn,
        signOut,
        retryConnection: () => checkHealth().then((ok) => ok && checkSession()),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
