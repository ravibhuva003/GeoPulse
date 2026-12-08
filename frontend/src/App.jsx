import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { ThemeProvider } from './context/ThemeContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AdminSocketProvider, useAdminSocket } from './context/AdminSocketContext';
import { AdminLayout } from './components/AdminLayout';
import { AdminLoginPage } from './pages/AdminLoginPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { GenerateLinkPage } from './pages/GenerateLinkPage';
import { ManageLinksPage } from './pages/ManageLinksPage';
import { LiveMapPage } from './pages/LiveMapPage';
import { LocationHistoryPage } from './pages/LocationHistoryPage';
import { PublicSharePage } from './pages/PublicSharePage';
import { PrivacyPolicyPage } from './pages/PrivacyPolicyPage';

function ProtectedAdminRoute() {
  const { admin, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  if (!admin) {
    return <Navigate to="/admin/login" replace />;
  }

  return (
    <AdminSocketProvider>
      <ConnectedAdminShell />
    </AdminSocketProvider>
  );
}

function ConnectedAdminShell() {
  const { connected } = useAdminSocket();
  return <AdminLayout socketConnected={connected} />;
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<Navigate to="/admin" replace />} />
            <Route path="/admin/login" element={<AdminLoginPage />} />
            <Route path="/share/:token" element={<PublicSharePage />} />
            <Route path="/privacy" element={<PrivacyPolicyPage />} />

            <Route path="/admin" element={<ProtectedAdminRoute />}>
              <Route index element={<AdminDashboardPage />} />
              <Route path="generate" element={<GenerateLinkPage />} />
              <Route path="links" element={<ManageLinksPage />} />
              <Route path="map" element={<LiveMapPage />} />
              <Route path="history" element={<LocationHistoryPage />} />
            </Route>

            <Route path="*" element={<Navigate to="/admin" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}
