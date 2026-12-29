import React, { useEffect } from 'react';
import { Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { App as CapacitorApp } from '@capacitor/app';
import { hideSplashScreen, isNativeApp } from '@/lib/mobile-native';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { AppProvider } from '@/contexts/AppContext';
import { AlarmProvider } from '@/contexts/AlarmContext';
import { AppLayout } from '@/components/layout/AppLayout';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { ToastContainer } from '@/components/ui/toast';
import { LoadingSpinner } from '@/components/ui/loading-spinner';

// Pages
import Dashboard from '@/pages/Dashboard';
import DailyPlanner from '@/pages/DailyPlanner';
import Tasks from '@/pages/Tasks';
import Timetable from '@/pages/Timetable';
import StudyGoals from '@/pages/StudyGoals';
import Examinations from '@/pages/Examinations';
import Assignments from '@/pages/Assignments';
import FocusMode from '@/pages/FocusMode';
import Alarms from '@/pages/Alarms';
import CalendarPage from '@/pages/Calendar';
import Analytics from '@/pages/Analytics';
import Notes from '@/pages/Notes';
import Settings from '@/pages/Settings';
import Login from '@/pages/Login';
import SignUp from '@/pages/SignUp';
import ForgotPassword from '@/pages/ForgotPassword';
import ResetPassword from '@/pages/ResetPassword';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-gray-50 dark:bg-gray-950">
        <LoadingSpinner text="Starting STUDYFLOW..." />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}

function NativeAppBridge() {
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    void hideSplashScreen();
  }, []);

  useEffect(() => {
    if (!isNativeApp()) return;
    const listenerPromise = CapacitorApp.addListener('backButton', ({ canGoBack }) => {
      const isRootRoute = location.pathname === '/dashboard' || location.pathname === '/login';
      if (canGoBack && !isRootRoute) {
        navigate(-1);
      } else {
        void CapacitorApp.exitApp();
      }
    });

    return () => {
      void listenerPromise.then((handle) => handle.remove());
    };
  }, [location.pathname, navigate]);

  return null;
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <AppProvider>
          <AlarmProvider>
            <ToastContainer />
            <NativeAppBridge />
            <Routes>
            {/* Public Auth Routes */}
            <Route element={<AuthLayout />}>
              <Route path="/login" element={<Login />} />
              <Route path="/signup" element={<SignUp />} />
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route path="/reset-password" element={<ResetPassword />} />
            </Route>

            {/* Protected Student SaaS Routes */}
            <Route
              element={
                <ProtectedRoute>
                  <AppLayout />
                </ProtectedRoute>
              }
            >
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/planner" element={<DailyPlanner />} />
              <Route path="/tasks" element={<Tasks />} />
              <Route path="/timetable" element={<Timetable />} />
              <Route path="/goals" element={<StudyGoals />} />
              <Route path="/examinations" element={<Examinations />} />
              <Route path="/assignments" element={<Assignments />} />
              <Route path="/focus" element={<FocusMode />} />
              <Route path="/alarms" element={<Alarms />} />
              <Route path="/calendar" element={<CalendarPage />} />
              <Route path="/analytics" element={<Analytics />} />
              <Route path="/notes" element={<Notes />} />
              <Route path="/settings" element={<Settings />} />
            </Route>

            {/* Root & Catch-all redirect */}
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
          </AlarmProvider>
        </AppProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
