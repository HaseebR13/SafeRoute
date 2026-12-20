import React, { Suspense, lazy, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  ArrowPathIcon,
  ArrowRightOnRectangleIcon,
  Bars3Icon,
  BuildingOffice2Icon,
  ChartBarIcon,
  ChatBubbleLeftRightIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  Cog6ToothIcon,
  LockClosedIcon,
  SignalIcon,
  Squares2X2Icon,
  TruckIcon,
  UserCircleIcon,
  WifiIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import {
  useAuth,
  BrandLogo,
  CHATBOT_ALLOWED_ROLES,
  WORKSPACE_ROUTES,
  formatTime,
} from '../../shared/index.js';

const ChatbotPanel = lazy(() =>
  import('../chatbot/ChatbotPanel.jsx').then((m) => ({ default: m.ChatbotPanel })),
);

const SIDEBAR_PREF_KEY = 'saferoute_sidebar_collapsed';

const ROUTE_ICONS = {
  dispatcher: Squares2X2Icon,
  driver: TruckIcon,
  hospital: BuildingOffice2Icon,
  analytics: ChartBarIcon,
  admin: Cog6ToothIcon,
};

function readInitialCollapsed() {
  try {
    return localStorage.getItem(SIDEBAR_PREF_KEY) === '1';
  } catch {
    return false;
  }
}

export function AppShell({
  children,
  trafficHealthy = true,
  trafficLabel = '',
  lastSyncAt = null,
  onRefresh,
}) {
  const { user, backendOnline, apiError, clearApiError, signOut, retryConnection } = useAuth();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(readInitialCollapsed);
  const [chatOpen, setChatOpen] = useState(false);

  const isOfflineGuest = Boolean(user?.isGuest && user?.isPreviewSession);
  const canUseChat = isOfflineGuest || CHATBOT_ALLOWED_ROLES.includes(user?.role);

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_PREF_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }

  async function handleLogout() {
    await signOut();
    navigate('/login');
  }

  return (
    <div className="flex min-h-screen bg-[#F8FAFC] text-slate-900">
      {/* Mobile drawer backdrop */}
      {drawerOpen && (
        <button
          type="button"
          aria-label="Close navigation"
          onClick={() => setDrawerOpen(false)}
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
        />
      )}

      {/* Collapsible desktop sidebar / responsive mobile drawer */}
      <aside
        aria-label="Sidebar"
        className={`fixed inset-y-0 left-0 z-40 flex flex-col border-r border-[#E2E8F0] bg-white transition-all duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          collapsed ? 'lg:w-[76px]' : 'lg:w-64'
        } w-64 ${drawerOpen ? 'translate-x-0' : '-translate-x-full'}`}
      >
        {/* Brand header + collapse/close buttons */}
        <div
          className={`flex items-center border-b border-[#E2E8F0] py-4 ${
            collapsed ? 'lg:justify-center lg:px-2 px-5 justify-between' : 'justify-between px-5'
          }`}
        >
          <BrandLogo compact={collapsed} />
          <button
            type="button"
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 lg:hidden"
            onClick={() => setDrawerOpen(false)}
            aria-label="Close menu"
          >
            <XMarkIcon className="h-5 w-5" />
          </button>
          {!collapsed && (
            <button
              type="button"
              onClick={toggleCollapsed}
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
              aria-expanded={true}
              className="hidden rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 lg:inline-flex"
            >
              <ChevronLeftIcon className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Expand button when collapsed on desktop */}
        {collapsed && (
          <div className="hidden justify-center border-b border-[#E2E8F0] py-2 lg:flex">
            <button
              type="button"
              onClick={toggleCollapsed}
              title="Expand sidebar"
              aria-label="Expand sidebar"
              aria-expanded={false}
              className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
            >
              <ChevronRightIcon className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Primary navigation listing ALL modules */}
        <nav className="flex-1 space-y-1 overflow-y-auto p-3" aria-label="Primary navigation">
          {!collapsed && (
            <div className="px-3 pb-1.5 pt-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Modules
            </div>
          )}

          {WORKSPACE_ROUTES.map(({ id, to, label, allowedRoles, requiredRoleHint }) => {
            const Icon = ROUTE_ICONS[id] || Squares2X2Icon;
            const accessible = isOfflineGuest || allowedRoles.includes(user?.role);

            if (!accessible) {
              return (
                <button
                  key={id}
                  type="button"
                  onClick={async () => {
                    setDrawerOpen(false);
                    await signOut();
                    navigate(`/login?role=${encodeURIComponent(requiredRoleHint)}`);
                  }}
                  title={`Sign in as ${requiredRoleHint} to access ${label}`}
                  aria-label={`${label} (requires ${requiredRoleHint} role)`}
                  className={`flex w-full items-center rounded-lg py-2.5 text-sm text-slate-400 transition hover:bg-slate-50 hover:text-slate-600 ${
                    collapsed ? 'lg:justify-center lg:px-2 px-3 justify-between' : 'justify-between px-3'
                  }`}
                >
                  <span className={`flex items-center gap-2.5 truncate ${collapsed ? 'lg:gap-0' : ''}`}>
                    <Icon className="h-5 w-5 shrink-0" />
                    <span className={`truncate ${collapsed ? 'lg:hidden' : ''}`}>{label}</span>
                  </span>
                  <LockClosedIcon
                    className={`h-3.5 w-3.5 shrink-0 ${collapsed ? 'lg:hidden' : ''}`}
                    aria-hidden="true"
                  />
                </button>
              );
            }

            return (
              <NavLink
                key={to}
                to={to}
                title={label}
                aria-label={label}
                onClick={() => setDrawerOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 rounded-lg py-2.5 text-sm font-medium transition ${
                    collapsed ? 'lg:justify-center lg:px-2 px-3' : 'px-3'
                  } ${
                    isActive
                      ? 'bg-[#1D4ED8] text-white shadow-xs'
                      : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                  }`
                }
              >
                <Icon className="h-5 w-5 shrink-0" />
                <span className={`truncate ${collapsed ? 'lg:hidden' : ''}`}>{label}</span>
              </NavLink>
            );
          })}

          {/* Dispatcher Chatbot module entry */}
          <div className={collapsed ? 'my-2 border-t border-[#E2E8F0] pt-2' : 'pt-4'}>
            {!collapsed && (
              <div className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Assistant &amp; Account
              </div>
            )}

            {canUseChat ? (
              <button
                type="button"
                title="Dispatcher Chatbot"
                aria-label="Open Dispatcher Chatbot"
                onClick={() => {
                  setDrawerOpen(false);
                  setChatOpen(true);
                }}
                className={`flex w-full items-center gap-2.5 rounded-lg py-2.5 text-left text-sm font-medium text-slate-700 transition hover:bg-slate-100 hover:text-slate-900 ${
                  collapsed ? 'lg:justify-center lg:px-2 px-3' : 'px-3'
                }`}
              >
                <ChatBubbleLeftRightIcon className="h-5 w-5 shrink-0 text-[#1D4ED8]" />
                <span className={`truncate ${collapsed ? 'lg:hidden' : ''}`}>Dispatcher Chatbot</span>
              </button>
            ) : (
              <button
                type="button"
                title="Sign in as Dispatcher or Admin to use Dispatcher Chatbot"
                aria-label="Dispatcher Chatbot (restricted)"
                onClick={async () => {
                  setDrawerOpen(false);
                  await signOut();
                  navigate('/login?role=Dispatcher');
                }}
                className={`flex w-full items-center rounded-lg py-2.5 text-sm text-slate-400 transition hover:bg-slate-50 hover:text-slate-600 ${
                  collapsed ? 'lg:justify-center lg:px-2 px-3 justify-between' : 'justify-between px-3'
                }`}
              >
                <span className={`flex items-center gap-2.5 truncate ${collapsed ? 'lg:gap-0' : ''}`}>
                  <ChatBubbleLeftRightIcon className="h-5 w-5 shrink-0" />
                  <span className={`truncate ${collapsed ? 'lg:hidden' : ''}`}>Dispatcher Chatbot</span>
                </span>
                <LockClosedIcon className={`h-3.5 w-3.5 shrink-0 ${collapsed ? 'lg:hidden' : ''}`} aria-hidden="true" />
              </button>
            )}

            <button
              type="button"
              title="Switch Account / Login"
              aria-label="Switch Account"
              onClick={() => {
                setDrawerOpen(false);
                navigate('/login');
              }}
              className={`mt-1 flex w-full items-center gap-2.5 rounded-lg py-2 text-left text-sm font-medium text-slate-700 transition hover:bg-slate-100 hover:text-slate-900 ${
                collapsed ? 'lg:justify-center lg:px-2 px-3' : 'px-3'
              }`}
            >
              <UserCircleIcon className="h-5 w-5 shrink-0 text-slate-500" />
              <span className={`truncate ${collapsed ? 'lg:hidden' : ''}`}>Switch Account</span>
            </button>
          </div>
        </nav>

        {/* User footer */}
        <div className="border-t border-[#E2E8F0] p-3">
          <div className={`flex items-center gap-3 ${collapsed ? 'lg:flex-col lg:gap-2' : ''}`}>
            <div
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#1D4ED8]/10 text-xs font-bold text-[#1D4ED8]"
              title={`${user?.username || 'User'} (${user?.isGuest ? 'Guest Dispatcher' : user?.role})`}
            >
              {(user?.username || 'SR').slice(0, 2).toUpperCase()}
            </div>
            <div className={`min-w-0 flex-1 ${collapsed ? 'lg:hidden' : ''}`}>
              <p className="truncate text-sm font-semibold text-slate-900">{user?.username}</p>
              <p className="truncate text-xs text-slate-500">
                {user?.isGuest ? 'Guest Dispatcher' : user?.role}
              </p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              aria-label="Sign out"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-[#DC2626]"
            >
              <ArrowRightOnRectangleIcon className="h-5 w-5" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] bg-white px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            {/* Mobile drawer button */}
            <button
              type="button"
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
            >
              <Bars3Icon className="h-5 w-5" />
            </button>
            {/* Desktop sidebar toggle button (always easy to find in top bar too) */}
            <button
              type="button"
              onClick={toggleCollapsed}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-expanded={!collapsed}
              className="hidden rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:inline-flex"
            >
              <Bars3Icon className="h-5 w-5" />
            </button>
            <span className="inline-flex items-center rounded-full border border-[#1D4ED8]/25 bg-[#1D4ED8]/10 px-2.5 py-0.5 text-xs font-semibold text-[#1D4ED8]">
              Role: {user?.isGuest ? 'Guest Dispatcher' : user?.role}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                backendOnline
                  ? 'border-[#059669]/25 bg-[#059669]/10 text-[#065F46]'
                  : 'border-[#D97706]/30 bg-[#D97706]/10 text-[#92400E]'
              }`}
            >
              <WifiIcon className="h-3.5 w-3.5" />
              {backendOnline ? 'Live API' : 'Offline'}
            </span>

            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                trafficHealthy
                  ? 'border-[#E2E8F0] bg-[#F8FAFC] text-slate-700'
                  : 'border-[#D97706]/30 bg-[#D97706]/10 text-[#92400E]'
              }`}
            >
              <SignalIcon className="h-3.5 w-3.5" />
              {trafficLabel || (trafficHealthy ? 'Traffic: Live' : 'Traffic: Default Speeds')}
            </span>

            {lastSyncAt && (
              <span className="hidden text-[11px] text-slate-400 sm:inline">
                Synced {formatTime(lastSyncAt)}
              </span>
            )}

            {canUseChat && (
              <button
                type="button"
                onClick={() => setChatOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <ChatBubbleLeftRightIcon className="h-4 w-4 text-[#1D4ED8]" />
                Chatbot
              </button>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">
          {!backendOnline && (
            <div
              role="status"
              className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#D97706]/30 bg-[#D97706]/10 px-4 py-3 text-sm text-[#92400E]"
            >
              <span className="font-medium">
                Waiting for backend connection… Start the SafeRoute API server and this page will reconnect automatically.
              </span>
              <button
                type="button"
                onClick={retryConnection}
                className="inline-flex items-center gap-1 rounded-md border border-[#D97706]/30 bg-white px-2.5 py-1 text-xs font-semibold text-[#92400E] hover:bg-amber-50"
              >
                <ArrowPathIcon className="h-3.5 w-3.5" />
                Retry
              </button>
            </div>
          )}

          {apiError && backendOnline && (
            <div
              role="alert"
              className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#DC2626]/30 bg-[#DC2626]/10 px-4 py-3 text-sm text-[#991B1B]"
            >
              <span className="font-medium">{apiError}</span>
              <button
                type="button"
                onClick={clearApiError}
                className="rounded-md border border-[#DC2626]/25 bg-white px-2.5 py-1 text-xs font-semibold text-[#991B1B] hover:bg-red-50"
              >
                Dismiss
              </button>
            </div>
          )}

          {children}
        </main>
      </div>

      {canUseChat && chatOpen && (
        <Suspense fallback={null}>
          <ChatbotPanel
            open={chatOpen}
            onClose={() => setChatOpen(false)}
            onIncidentCreated={onRefresh}
          />
        </Suspense>
      )}
    </div>
  );
}
