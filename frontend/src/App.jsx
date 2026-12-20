import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth, ROLE_HOME, WORKSPACE_ROUTES } from './shared/index.js';
import { LoginPage, GuestLoginPage } from './modules/auth/index.js';

const PAGE_COMPONENTS = {
  dispatcher: lazy(() =>
    import('./modules/dispatcher/DispatcherPage.jsx').then((m) => ({ default: m.DispatcherPage })),
  ),
  driver: lazy(() =>
    import('./modules/driver/DriverPage.jsx').then((m) => ({ default: m.DriverPage })),
  ),
  hospital: lazy(() =>
    import('./modules/hospital/HospitalPage.jsx').then((m) => ({ default: m.HospitalPage })),
  ),
  analytics: lazy(() =>
    import('./modules/analytics/AnalyticsPage.jsx').then((m) => ({ default: m.AnalyticsPage })),
  ),
  admin: lazy(() =>
    import('./modules/admin/AdminPage.jsx').then((m) => ({ default: m.AdminPage })),
  ),
};

function RouteFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC]">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#1D4ED8] border-t-transparent" />
    </div>
  );
}

function ProtectedRoute({ allowedRoles, children }) {
  const { user, loading } = useAuth();
  if (loading) return <RouteFallback />;
  if (!user) return <Navigate to="/login" replace />;
  const isOfflineGuest = Boolean(user.isGuest && user.isPreviewSession);
  if (!isOfflineGuest && allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to={ROLE_HOME[user.role] || '/login'} replace />;
  }
  return <Suspense fallback={<RouteFallback />}>{children}</Suspense>;
}

function HomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) return <RouteFallback />;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={ROLE_HOME[user.role] || '/login'} replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<HomeRedirect />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/guest-login" element={<GuestLoginPage />} />

          {WORKSPACE_ROUTES.map(({ id, to, allowedRoles }) => {
            const Page = PAGE_COMPONENTS[id];
            return (
              <Route
                key={id}
                path={to}
                element={
                  <ProtectedRoute allowedRoles={allowedRoles}>
                    <Page />
                  </ProtectedRoute>
                }
              />
            );
          })}

          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
