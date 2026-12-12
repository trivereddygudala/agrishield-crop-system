import React, { Suspense, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { AuthProvider, useAuth } from './context/AuthContext';
import { FarmProvider } from './context/FarmContext';
import { WebSocketProvider } from './context/WebSocketContext';
import ProtectedRoute from './components/ProtectedRoute';
import ErrorBoundary from './components/ErrorBoundary';
import { ToastProvider } from './components/ui/toast';
import { useColorTheme } from './hooks/useColorTheme';
import { lazyWithRetry } from './utils/lazyWithRetry';
import { getApiBaseUrl } from './services/api';
import i18n, { ensureLanguageLoaded } from './i18n/config';

// Critical-path Landing page — loaded eagerly for instant first-paint
import LandingPage from './pages/common/LandingPage';

// Auth, error, and layout shells — lazily loaded so `/` avoids heavy dashboard dependencies
const DashboardLayout = lazyWithRetry(() => import('./components/DashboardLayout'));
const LoginPage = lazyWithRetry(() => import('./pages/common/LoginPage'));
const RegisterPage = lazyWithRetry(() => import('./pages/common/RegisterPage'));
const ForgotPasswordPage = lazyWithRetry(() => import('./pages/common/ForgotPasswordPage'));
const ResetPasswordPage = lazyWithRetry(() => import('./pages/common/ResetPasswordPage'));
const NotFoundPage = lazyWithRetry(() => import('./pages/common/NotFoundPage'));
const ServerErrorPage = lazyWithRetry(() => import('./pages/common/ServerErrorPage'));
const FarmerWelcomeModal = lazyWithRetry(() => import('./components/onboarding/FarmerWelcomeModal'));

const RouteSuspenseFallback = () => (
  <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300">
    <div className="h-8 w-8 animate-spin rounded-full border-4 border-emerald-500 border-t-transparent" role="status" aria-label="Loading page" />
  </div>
);

const AuthenticatedWelcomeModal = () => {
  const { user } = useAuth();
  if (!user) return null;
  return (
    <Suspense fallback={null}>
      <FarmerWelcomeModal />
    </Suspense>
  );
};

// Lazily loaded pages (with auto-recovery on new deployment chunk hash mismatch)
const DashboardPage = lazyWithRetry(() => import('./pages/farmer/DashboardPage'));
const UploadImagePage = lazyWithRetry(() => import('./pages/farmer/UploadImagePage'));
const PredictionResultPage = lazyWithRetry(() => import('./pages/farmer/PredictionResultPage'));
const HistoryPage = lazyWithRetry(() => import('./pages/farmer/HistoryPage'));
const AdminPage = lazyWithRetry(() => import('./pages/admin/AdminPage'));
const AIAssistantPage = lazyWithRetry(() => import('./pages/common/AIAssistantPage'));
const AnalyticsPage = lazyWithRetry(() => import('./pages/common/AnalyticsPage'));
const FarmPage = lazyWithRetry(() => import('./pages/farmer/FarmPage'));
const ProfilePage = lazyWithRetry(() => import('./pages/common/ProfilePage'));
const SettingsPage = lazyWithRetry(() => import('./pages/common/SettingsPage'));
const DevicesPage = lazyWithRetry(() => import('./pages/common/DevicesPage'));
const SDCardPage = lazyWithRetry(() => import('./pages/common/SDCardPage'));
const NotificationsPage = lazyWithRetry(() => import('./pages/common/NotificationsPage'));
const ReportsPage = lazyWithRetry(() => import('./pages/farmer/ReportsPage'));
const FarmAnalyticsPage = lazyWithRetry(() => import('./pages/farmer/FarmAnalyticsPage'));
const CropAdvisoryPage = lazyWithRetry(() => import('./pages/farmer/CropAdvisoryPage'));
const MarketPricesPage = lazyWithRetry(() => import('./pages/farmer/MarketPricesPage'));
const NodeControlPage = lazyWithRetry(() => import('./pages/common/NodeControlPage'));
const MorePage = lazyWithRetry(() => import('./pages/common/MorePage'));
const LanguagesPage = lazyWithRetry(() => import('./pages/common/LanguagesPage'));
const FieldAreaCalculatorPage = lazyWithRetry(() => import('./pages/farmer/FieldAreaCalculatorPage'));
const HelpSupportPage = lazyWithRetry(() => import('./pages/common/HelpSupportPage'));
const EquipmentBookingPage = lazyWithRetry(() => import('./pages/farmer/EquipmentBookingPage'));
const ProviderDashboardPage = lazyWithRetry(() => import('./pages/provider/ProviderDashboardPage'));
const QAWorkbenchPage = lazyWithRetry(() => import('./pages/tester/QAWorkbenchPage'));

function ThemeInitializer({ children }) {
  useColorTheme(); // Initialize site-wide theme on html tag inside AuthProvider context

  useEffect(() => {
    const savedTheme = localStorage.getItem('theme');
    const prefersDark = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    if (savedTheme === 'dark' || (!savedTheme && prefersDark)) {
      document.documentElement.classList.add('dark');
    } else if (savedTheme === 'light') {
      document.documentElement.classList.remove('dark');
    }

    let stopSync = () => { };
    let cancelled = false;

    const startSyncAndWarmup = () => {
      if (cancelled) return;
      import('./services/crossDeviceSync')
        .then(({ initCrossDeviceAutoSync }) => {
          if (!cancelled) {
            stopSync = initCrossDeviceAutoSync();
          }
        })
        .catch(() => { });

      try {
        const baseUrl = getApiBaseUrl();
        const mainHealth = baseUrl ? `${baseUrl}/health` : '/health';
        const mainCluster = baseUrl ? `${baseUrl}/cluster/status` : '/cluster/status';
        fetch(mainHealth).catch(() => { });
        fetch(mainCluster).catch(() => { });
      } catch (_) { }
    };

    const hasSession = Boolean(localStorage.getItem('token'));
    const initDelay = hasSession ? 100 : 2500;
    const initTimer = setTimeout(startSyncAndWarmup, initDelay);

    // Keep alive pulse every 4 minutes while tab is open
    const interval = setInterval(() => {
      try {
        const baseUrl = getApiBaseUrl();
        const mainHealth = baseUrl ? `${baseUrl}/health` : '/health';
        const mainCluster = baseUrl ? `${baseUrl}/cluster/status` : '/cluster/status';
        fetch(mainHealth).catch(() => { });
        fetch(mainCluster).catch(() => { });
      } catch (_) { }
    }, 240000);

    return () => {
      cancelled = true;
      clearTimeout(initTimer);
      stopSync();
      clearInterval(interval);
    };
  }, []);

  return <>{children}</>;
}

function AppRoutesWithBoundary() {
  const location = useLocation();

  // Ensure full i18n dictionary is loaded immediately on app routes or when a non-English locale is active on `/`
  useEffect(() => {
    const activeLng = (i18n.language || 'en').split('-')[0].toLowerCase();
    if (location.pathname !== '/' || activeLng !== 'en') {
      ensureLanguageLoaded(activeLng).catch(() => { });
      return;
    }
    const timer = setTimeout(() => {
      ensureLanguageLoaded(activeLng).catch(() => { });
    }, 3000);
    return () => clearTimeout(timer);
  }, [location.pathname]);

  // Phase 1: Automated Background Keep-Alive Ping (Anti-Sleep for Render Free-Tier)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const pingWarmup = () => {
      if (navigator.onLine) {
        try {
          const base = getApiBaseUrl();
          fetch(`${base}/health/warmup`, { method: 'GET', keepalive: true }).catch(() => { });
        } catch (_) { }
      }
    };
    const hasSession = Boolean(localStorage.getItem('token'));
    const warmupDelay = hasSession ? 250 : 2800;
    const initialTimer = setTimeout(pingWarmup, warmupDelay);
    const interval = setInterval(pingWarmup, 420000); // 7 minutes
    return () => {
      clearTimeout(initialTimer);
      clearInterval(interval);
    };
  }, []);

  return (
    <ErrorBoundary locationKey={location.pathname}>
      <Suspense fallback={<RouteSuspenseFallback />}>
        <Routes>
          {/* Public Views */}
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />

          {/* Authenticated Dashboard Views */}
          <Route element={<ProtectedRoute><DashboardLayout /></ProtectedRoute>}>
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/more" element={<MorePage />} />
            <Route path="/node-control" element={<NodeControlPage />} />
            <Route path="/farm" element={<FarmPage />} />
            <Route path="/field-calculator" element={<FieldAreaCalculatorPage />} />
            <Route path="/equipment-booking" element={<EquipmentBookingPage />} />
            <Route path="/provider/dashboard" element={<ProtectedRoute allowedRoles={['equipment_provider', 'provider', 'admin']}><ProviderDashboardPage /></ProtectedRoute>} />
            <Route path="/provider/fleet" element={<ProtectedRoute allowedRoles={['equipment_provider', 'provider', 'admin']}><Navigate to="/provider/dashboard?tab=fleet" replace /></ProtectedRoute>} />
            <Route path="/provider/orders" element={<ProtectedRoute allowedRoles={['equipment_provider', 'provider', 'admin']}><Navigate to="/provider/dashboard?tab=orders" replace /></ProtectedRoute>} />
            <Route path="/provider/earnings" element={<ProtectedRoute allowedRoles={['equipment_provider', 'provider', 'admin']}><Navigate to="/provider/dashboard?tab=earnings" replace /></ProtectedRoute>} />
            <Route path="/provider" element={<ProtectedRoute allowedRoles={['equipment_provider', 'provider', 'admin']}><Navigate to="/provider/dashboard" replace /></ProtectedRoute>} />
            <Route path="/tractor-booking" element={<Navigate to="/equipment-booking" replace />} />
            <Route path="/drone-booking" element={<Navigate to="/equipment-booking" replace />} />
            <Route path="/area-calculator" element={<Navigate to="/field-calculator" replace />} />
            <Route path="/farm-settings" element={<Navigate to="/farm" replace />} />
            <Route path="/farm-info" element={<Navigate to="/farm" replace />} />
            <Route path="/crop-advisory" element={<CropAdvisoryPage />} />
            <Route path="/market" element={<MarketPricesPage />} />
            <Route path="/crop-prices" element={<Navigate to="/market" replace />} />
            <Route path="/upload" element={<UploadImagePage />} />
            <Route path="/upload/:tab" element={<UploadImagePage />} />
            <Route path="/result" element={<PredictionResultPage />} />
            <Route path="/history" element={<HistoryPage />} />
            <Route path="/devices" element={<DevicesPage />} />
            <Route path="/device" element={<Navigate to="/devices" replace />} />
            <Route path="/sdcard" element={<SDCardPage />} />
            <Route path="/notifications" element={<NotificationsPage />} />
            <Route path="/reports" element={<ReportsPage />} />
            <Route path="/assistant" element={<AIAssistantPage />} />
            <Route path="/analytics" element={<AnalyticsPage />} />
            <Route path="/telemetry" element={<Navigate to="/analytics" replace />} />
            <Route path="/farm-analytics" element={<FarmAnalyticsPage />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/languages" element={<LanguagesPage />} />
            <Route path="/language" element={<Navigate to="/languages" replace />} />
            <Route path="/support" element={<HelpSupportPage />} />
            <Route path="/help" element={<Navigate to="/support" replace />} />
            <Route path="/helpdesk" element={<Navigate to="/support" replace />} />
            <Route path="/qa" element={<ProtectedRoute allowedRoles={['admin']}><QAWorkbenchPage /></ProtectedRoute>} />
            <Route path="/admin" element={<ProtectedRoute allowedRoles={['admin']}><AdminPage /></ProtectedRoute>} />
            <Route path="/equipment" element={<Navigate to="/equipment-booking" replace />} />
            <Route path="/equipment/*" element={<Navigate to="/equipment-booking" replace />} />
            <Route path="/my-bookings" element={<Navigate to="/equipment-booking" replace />} />
            <Route path="/disease-detection" element={<Navigate to="/scan" replace />} />
            <Route path="/disease-detection/*" element={<Navigate to="/scan" replace />} />
            <Route path="/scan-leaf" element={<Navigate to="/scan" replace />} />
            <Route path="/sensors" element={<Navigate to="/devices" replace />} />
            <Route path="/sensor" element={<Navigate to="/devices" replace />} />
            <Route path="/scan" element={<UploadImagePage />} />
            <Route path="/scan/:tab" element={<UploadImagePage />} />
            <Route path="/ai-scan" element={<UploadImagePage />} />
            <Route path="/ai-scan/:tab" element={<UploadImagePage />} />
          </Route>

          {/* Error Pages */}
          <Route path="/error" element={<ServerErrorPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <ThemeInitializer>
          <FarmProvider>
            <WebSocketProvider>
              <ToastProvider>
                <MotionConfig reducedMotion="user">
                  <BrowserRouter>
                    <AuthenticatedWelcomeModal />
                    <AppRoutesWithBoundary />
                  </BrowserRouter>
                </MotionConfig>
              </ToastProvider>
            </WebSocketProvider>
          </FarmProvider>
        </ThemeInitializer>
      </AuthProvider>
    </ErrorBoundary>
  );
}

export default App;
