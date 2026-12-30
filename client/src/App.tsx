import React, { useState } from 'react';
import { HashRouter, Routes, Route, Navigate } from './lib/router';
import { ToastProvider } from './context/ToastContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { TimerProvider } from './context/TimerContext';
import { StartupSplash, shouldShowWebStartupSplash } from './components/StartupSplash';
import { ImbeLoader } from './components/ImbeLoader';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { CoursesPage } from './pages/CoursesPage';
import { FocusPage } from './pages/FocusPage';
import { StudyRoomsPage } from './pages/StudyRoomsPage';
import { AiAssistantPage } from './pages/AiAssistantPage';
import { TasksPage } from './pages/TasksPage';
import { ResourcesPage } from './pages/ResourcesPage';
import { CommunityPage } from './pages/CommunityPage';
import { CareerAndProfilePage } from './pages/CareerAndProfilePage';

function AppRoutes() {
  const { user, loading } = useAuth();

  if (loading) {
    return <ImbeLoader label="Loading IMBE" fullscreen />;
  }

  if (!user) {
    return <AuthPage />;
  }

  return (
    <Routes>
      <Route path="/" element={<DashboardPage />} />
      <Route path="/learn" element={<CoursesPage />} />
      <Route path="/ai" element={<AiAssistantPage />} />
      <Route path="/focus" element={<FocusPage />} />
      <Route path="/rooms" element={<StudyRoomsPage />} />
      <Route path="/tasks" element={<TasksPage />} />
      <Route path="/resources" element={<ResourcesPage />} />
      <Route path="/community" element={<CommunityPage />} />
      <Route path="/career" element={<CareerAndProfilePage defaultTab="career" />} />
      <Route path="/profile" element={<CareerAndProfilePage defaultTab="profile" />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export function App() {
  const [showSplash, setShowSplash] = useState(() => shouldShowWebStartupSplash());

  return (
    <ToastProvider>
      <AuthProvider>
        <TimerProvider>
          <HashRouter>
            <AppRoutes />
          </HashRouter>
          {showSplash && <StartupSplash onFinish={() => setShowSplash(false)} />}
        </TimerProvider>
      </AuthProvider>
    </ToastProvider>
  );
}

export default App;
