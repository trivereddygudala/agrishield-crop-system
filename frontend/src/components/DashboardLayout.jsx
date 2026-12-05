import React, { useState, Suspense } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import ErrorBoundary from './ErrorBoundary';
import PageSkeleton from './PageSkeleton';
import { Sidebar, Navbar, BottomNav, Footer } from './AppLayout';
import OfflineStatusBar from './common/OfflineStatusBar';
import MaintenanceModeBanner from './common/MaintenanceModeBanner';
import PWAInstallPrompt from './common/PWAInstallPrompt';

const DashboardLayout = () => {
  const location = useLocation();
  const isAssistant = location.pathname.startsWith('/assistant');
  const isFieldArea = location.pathname.startsWith('/field-calculator') ||
                      location.pathname.startsWith('/area-calculator') ||
                      location.pathname.startsWith('/field-area');
  const isFullViewportPage = isAssistant || isFieldArea;

  const [sidebarOpen, setSidebarOpen] = useState(() => {
    return typeof window !== 'undefined' ? window.innerWidth >= 1024 : false;
  });

  React.useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth < 1024) {
        setSidebarOpen(false);
      } else {
        setSidebarOpen(true);
      }
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  React.useEffect(() => {
    if (window.innerWidth < 1024) {
      setSidebarOpen(false);
    }
  }, [location.pathname, location.search]);

  return (
    <div className={`${isFullViewportPage ? 'h-[100dvh] max-h-[100dvh] overflow-hidden' : 'min-h-screen'} pt-16 bg-slate-100/90 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col transition-colors duration-200`}>
      {/* Top Floating Offline Status & Auto-Sync Bar */}
      <OfflineStatusBar />

      {/* Top Navbar */}
      <Navbar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />

      {/* Platform Maintenance Mode Alert Banner */}
      <MaintenanceModeBanner />

      <div className={`flex flex-1 ${isFullViewportPage ? 'min-h-0 h-full max-h-full overflow-hidden' : ''}`}>
        {/* Left Navigation Sidebar */}
        <Sidebar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />

        {/* Main Content Area — full width on mobile (sidebar is overlay), indent only on lg+ */}
        <main
          className={`flex-1 w-full min-w-0 ${sidebarOpen ? 'lg:pl-64' : 'lg:pl-0'} transition-all duration-300 ${
            isFullViewportPage
              ? 'full-viewport-main'
              : 'min-h-[calc(100vh-4rem)] flex flex-col justify-between overflow-x-hidden'
          }`}
          role="main"
        >
          <div className={isFullViewportPage ? 'p-0 h-full max-h-full flex flex-col flex-1 min-h-0 overflow-hidden' : 'p-3 sm:p-6 lg:p-8 pb-[calc(6.5rem+env(safe-area-inset-bottom,0px))] lg:pb-8 w-full flex-1'}>
            <ErrorBoundary locationKey={location.pathname}>
              <Suspense fallback={<PageSkeleton />}>
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={location.pathname}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.18, ease: 'easeOut' }}
                    className={`w-full ${isFullViewportPage ? 'h-full max-h-full flex-1 flex flex-col min-h-0 overflow-hidden' : ''}`}
                    style={isFullViewportPage ? { height: '100%', minHeight: '100%' } : undefined}
                  >
                    <Outlet />
                  </motion.div>
                </AnimatePresence>
              </Suspense>
            </ErrorBoundary>
          </div>
          {!isFullViewportPage && <Footer />}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <BottomNav />

      {/* 1-Click PWA Install Prompt (Android & iOS Home Screen) */}
      <PWAInstallPrompt />
    </div>
  );
};

export default DashboardLayout;
