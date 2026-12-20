import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth, Alert, BrandLogo } from '../../shared/index.js';

export function GuestLoginPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { guestSignIn, loading } = useAuth();
  const [error, setError] = useState('');
  const startedRef = useRef(false);

  useEffect(() => {
    // Wait until initial session/health check resolves so offline guest skips failing network calls
    if (loading || startedRef.current) return;
    startedRef.current = true;

    const token = params.get('token') || 'demo';
    guestSignIn(token)
      .then(() => navigate('/dispatcher', { replace: true }))
      .catch((err) => setError(err.message || 'Unable to start guest session.'));
  }, [loading, params, guestSignIn, navigate]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F8FAFC] p-6">
      <div className="w-full max-w-sm space-y-4 rounded-2xl border border-[#E2E8F0] bg-white p-8 text-center shadow-sm">
        <div className="flex justify-center">
          <BrandLogo />
        </div>
        {error ? (
          <>
            <Alert tone="error" message={error} />
            <button
              type="button"
              onClick={() => navigate('/login', { replace: true })}
              className="w-full rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1E40AF]"
            >
              Return to Sign In
            </button>
          </>
        ) : (
          <div className="space-y-2 py-2">
            <div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-[#1D4ED8] border-t-transparent" />
            <p className="text-sm font-medium text-slate-700">Opening Guest Dispatcher workspace…</p>
          </div>
        )}
      </div>
    </div>
  );
}
