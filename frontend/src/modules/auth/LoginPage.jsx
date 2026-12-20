import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useFormik } from 'formik';
import * as Yup from 'yup';
import { QRCodeSVG } from 'qrcode.react';
import {
  ArrowPathIcon,
  ArrowRightIcon,
  DevicePhoneMobileIcon,
  ShieldCheckIcon,
  SparklesIcon,
} from '@heroicons/react/24/outline';
import {
  useAuth,
  ROLE_HOME,
  getPublicOrigin,
  HAS_CUSTOM_PUBLIC_ORIGIN,
  Alert,
  BrandLogo,
} from '../../shared/index.js';

const signInSchema = Yup.object({
  username: Yup.string().trim().required('Username is required.'),
  password: Yup.string().required('Password is required.'),
});

const signUpSchema = Yup.object({
  name: Yup.string().trim().min(2, 'Enter at least 2 characters.').required('Full name is required.'),
  email: Yup.string().trim().email('Enter a valid email address.').required('Email is required.'),
  password: Yup.string()
    .min(12, 'Password must be at least 12 characters.')
    .max(128, 'Password is too long.')
    .required('Password is required.'),
  role: Yup.string()
    .oneOf(['Dispatcher', 'Driver', 'Hospital', 'Admin'], 'Select a valid role.')
    .required('Role is required.'),
});

export function LoginPage() {
  const { signIn, signUp, guestSignIn, backendOnline, apiError, retryConnection } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const requestedRole = searchParams.get('role');
  const [tab, setTab] = useState('signin');
  const [error, setError] = useState('');
  const [guestLoading, setGuestLoading] = useState(false);

  const publicOrigin = getPublicOrigin();
  const guestUrl = `${publicOrigin}/guest-login?token=demo`;

  const signInForm = useFormik({
    initialValues: { username: '', password: '' },
    validationSchema: signInSchema,
    onSubmit: async (values, { setSubmitting }) => {
      setError('');
      try {
        const user = await signIn(values.username, values.password);
        navigate(ROLE_HOME[user.role] || '/dispatcher', { replace: true });
      } catch (err) {
        setError(err.message);
      } finally {
        setSubmitting(false);
      }
    },
  });

  const signUpForm = useFormik({
    initialValues: { name: '', email: '', password: '', role: 'Dispatcher' },
    validationSchema: signUpSchema,
    onSubmit: async (values, { setSubmitting }) => {
      setError('');
      try {
        const user = await signUp(values);
        navigate(ROLE_HOME[user.role] || '/dispatcher', { replace: true });
      } catch (err) {
        setError(err.message);
      } finally {
        setSubmitting(false);
      }
    },
  });

  async function handleGuest() {
    setError('');
    setGuestLoading(true);
    try {
      await guestSignIn('demo');
      navigate('/dispatcher', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setGuestLoading(false);
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      {/* Left hero panel — clean operational language */}
      <section className="relative flex flex-col justify-between bg-[#1D4ED8] p-8 text-white sm:p-12">
        <BrandLogo inverted />

        <div className="my-10 max-w-lg space-y-5">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-medium text-blue-50">
            <ShieldCheckIcon className="h-4 w-4" />
            Emergency Dispatch Coordination
          </span>
          <h1 className="text-3xl font-bold leading-tight tracking-tight sm:text-4xl">
            Smart Ambulance &amp; Emergency Response Platform
          </h1>
          <p className="text-sm leading-relaxed text-blue-100 sm:text-base">
            Coordinate emergency calls, view live traffic speeds and recommended routes, confirm
            ambulance and hospital bed reservations, and track field arrivals in one place.
          </p>

          <div className="grid grid-cols-3 gap-3 pt-2">
            {[
              ['Live ETAs', 'Traffic-aware routes'],
              ['4 Roles', 'Tailored workspaces'],
              ['Real-Time', 'Bed & fleet status'],
            ].map(([stat, desc]) => (
              <div key={stat} className="rounded-xl border border-white/15 bg-white/10 p-3">
                <div className="text-sm font-bold">{stat}</div>
                <div className="mt-0.5 text-[11px] text-blue-100">{desc}</div>
              </div>
            ))}
          </div>
        </div>

        <p className="text-xs text-blue-200">
          University of Engineering &amp; Technology, Lahore · SafeRoute
        </p>
      </section>

      {/* Right 4-way authentication panel */}
      <section className="flex items-center justify-center bg-[#F8FAFC] p-6 sm:p-10">
        <div className="w-full max-w-md space-y-4">
          {!backendOnline && (
            <div
              role="status"
              className="flex items-center justify-between gap-3 rounded-xl border border-[#D97706]/30 bg-[#D97706]/10 px-4 py-3 text-xs text-[#92400E]"
            >
              <span className="font-medium">
                Waiting for backend connection… Start the SafeRoute API to sign in.
              </span>
              <button
                type="button"
                onClick={retryConnection}
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#D97706]/30 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#92400E] hover:bg-amber-50"
              >
                <ArrowPathIcon className="h-3 w-3" />
                Retry
              </button>
            </div>
          )}

          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-sm sm:p-8">
            <div className="mb-5 flex items-start justify-between gap-2">
              <div>
                <h2 className="text-xl font-bold tracking-tight text-slate-900">Sign in to SafeRoute</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Access your assigned Dispatcher, Driver, Hospital, or Admin workspace.
                </p>
              </div>
              <span
                className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                  backendOnline
                    ? 'border-[#059669]/25 bg-[#059669]/10 text-[#065F46]'
                    : 'border-[#D97706]/30 bg-[#D97706]/10 text-[#92400E]'
                }`}
              >
                {backendOnline ? 'API Online' : 'Offline'}
              </span>
            </div>

            <div className="mb-5 grid grid-cols-2 rounded-lg bg-slate-100 p-1" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'signin'}
                onClick={() => { setTab('signin'); setError(''); }}
                className={`rounded-md py-2 text-xs font-semibold transition ${
                  tab === 'signin' ? 'bg-white text-[#1D4ED8] shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'signup'}
                onClick={() => { setTab('signup'); setError(''); }}
                className={`rounded-md py-2 text-xs font-semibold transition ${
                  tab === 'signup' ? 'bg-white text-[#1D4ED8] shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sign Up
              </button>
            </div>

            <div className="mb-4 space-y-2">
              {requestedRole && (
                <Alert
                  tone="info"
                  message={`Sign in with a ${requestedRole} account to access that workspace.`}
                />
              )}
              <Alert tone="error" message={error || (backendOnline ? apiError : '')} />
            </div>

            {tab === 'signin' ? (
              <form onSubmit={signInForm.handleSubmit} className="space-y-4" noValidate>
                <div>
                  <label htmlFor="login-username" className="block text-xs font-semibold text-slate-700">
                    Username
                  </label>
                  <input
                    id="login-username"
                    name="username"
                    type="text"
                    autoComplete="username"
                    placeholder="Enter username"
                    value={signInForm.values.username}
                    onChange={signInForm.handleChange}
                    onBlur={signInForm.handleBlur}
                    className="mt-1.5 w-full rounded-lg border border-[#E2E8F0] px-3 py-2.5 text-sm focus:border-[#1D4ED8] focus:outline-none"
                  />
                  {signInForm.touched.username && signInForm.errors.username && (
                    <p className="mt-1 text-xs font-medium text-[#DC2626]" role="alert">
                      {signInForm.errors.username}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="login-password" className="block text-xs font-semibold text-slate-700">
                    Password
                  </label>
                  <input
                    id="login-password"
                    name="password"
                    type="password"
                    autoComplete="current-password"
                    placeholder="Enter password"
                    value={signInForm.values.password}
                    onChange={signInForm.handleChange}
                    onBlur={signInForm.handleBlur}
                    className="mt-1.5 w-full rounded-lg border border-[#E2E8F0] px-3 py-2.5 text-sm focus:border-[#1D4ED8] focus:outline-none"
                  />
                  {signInForm.touched.password && signInForm.errors.password && (
                    <p className="mt-1 text-xs font-medium text-[#DC2626]" role="alert">
                      {signInForm.errors.password}
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={signInForm.isSubmitting}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#1E40AF] disabled:opacity-60"
                >
                  {signInForm.isSubmitting ? 'Signing in…' : 'Sign In'}
                  <ArrowRightIcon className="h-4 w-4" />
                </button>
              </form>
            ) : (
              <form onSubmit={signUpForm.handleSubmit} className="space-y-3.5" noValidate>
                <div>
                  <label htmlFor="signup-name" className="block text-xs font-semibold text-slate-700">
                    Full Name
                  </label>
                  <input
                    id="signup-name"
                    name="name"
                    type="text"
                    placeholder="Full name"
                    value={signUpForm.values.name}
                    onChange={signUpForm.handleChange}
                    onBlur={signUpForm.handleBlur}
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                  />
                  {signUpForm.touched.name && signUpForm.errors.name && (
                    <p className="mt-1 text-xs font-medium text-[#DC2626]" role="alert">
                      {signUpForm.errors.name}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="signup-email" className="block text-xs font-semibold text-slate-700">
                    Email
                  </label>
                  <input
                    id="signup-email"
                    name="email"
                    type="email"
                    placeholder="name@example.com"
                    value={signUpForm.values.email}
                    onChange={signUpForm.handleChange}
                    onBlur={signUpForm.handleBlur}
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                  />
                  {signUpForm.touched.email && signUpForm.errors.email && (
                    <p className="mt-1 text-xs font-medium text-[#DC2626]" role="alert">
                      {signUpForm.errors.email}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="signup-password" className="block text-xs font-semibold text-slate-700">
                    Password
                  </label>
                  <input
                    id="signup-password"
                    name="password"
                    type="password"
                    placeholder="Minimum 12 characters"
                    value={signUpForm.values.password}
                    onChange={signUpForm.handleChange}
                    onBlur={signUpForm.handleBlur}
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                  />
                  {signUpForm.touched.password && signUpForm.errors.password && (
                    <p className="mt-1 text-xs font-medium text-[#DC2626]" role="alert">
                      {signUpForm.errors.password}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="signup-role" className="block text-xs font-semibold text-slate-700">
                    Role
                  </label>
                  <select
                    id="signup-role"
                    name="role"
                    value={signUpForm.values.role}
                    onChange={signUpForm.handleChange}
                    className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm focus:border-[#1D4ED8] focus:outline-none"
                  >
                    <option value="Dispatcher">Dispatcher</option>
                    <option value="Driver">Driver</option>
                    <option value="Hospital">Hospital Staff</option>
                    <option value="Admin">Administrator</option>
                  </select>
                </div>

                <button
                  type="submit"
                  disabled={signUpForm.isSubmitting}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#1D4ED8] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#1E40AF] disabled:opacity-60"
                >
                  {signUpForm.isSubmitting ? 'Creating account…' : 'Create Account'}
                  <ArrowRightIcon className="h-4 w-4" />
                </button>
              </form>
            )}

            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-[#E2E8F0]" />
              <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Guest Access
              </span>
              <div className="h-px flex-1 bg-[#E2E8F0]" />
            </div>

            <button
              type="button"
              onClick={handleGuest}
              disabled={guestLoading}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#059669]/30 bg-[#059669]/10 px-4 py-2.5 text-sm font-semibold text-[#065F46] transition hover:bg-[#059669]/15 disabled:opacity-60"
            >
              <SparklesIcon className="h-4 w-4" />
              {guestLoading ? 'Starting session…' : 'Continue as Guest Dispatcher'}
            </button>

            <div className="mt-4 flex items-center gap-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
              <div className="shrink-0 rounded-lg border border-[#E2E8F0] bg-white p-1.5">
                <QRCodeSVG value={guestUrl} size={72} level="M" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                  <DevicePhoneMobileIcon className="h-4 w-4 text-[#1D4ED8]" />
                  Open on Mobile
                </div>
                <p className="mt-1 text-[11px] leading-snug text-slate-500">
                  Scans <code className="break-all rounded bg-slate-200/70 px-1 py-0.5 text-[10px]">{guestUrl}</code>
                  {!HAS_CUSTOM_PUBLIC_ORIGIN && ' — set VITE_PUBLIC_ORIGIN in .env.local for LAN phone access.'}
                </p>
              </div>
            </div>
          </div>

          <p className="text-center text-[11px] text-slate-500">
            Standard sign-in requires the SafeRoute API. Guest access works offline for previewing.
          </p>
        </div>
      </section>
    </div>
  );
}
