import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { AuthProvider } from './context/AuthContext';
import { SocketProvider } from './context/SocketContext';
import { PwaProvider } from './context/PwaContext';
import OfflineBanner from './components/atoms/OfflineBanner';
import ProtectedRoute from './components/ProtectedRoute';
import ErrorBoundary from './components/ErrorBoundary';

import HomePage from './pages/HomePage';
import LoginPage from './pages/LoginPage';
import SignupPage from './pages/SignupPage';
import UnauthorizedPage from './pages/UnauthorizedPage';
import NotFoundPage from './pages/NotFoundPage';
import ProfilePage from './pages/ProfilePage';
import ProviderProfilePage from './pages/ProviderProfilePage';
import CustomerDashboard from './pages/CustomerDashboard';
import ProviderDashboard from './pages/ProviderDashboard';
import AdminDashboard from './pages/AdminDashboard';
import TransparencyPage from './pages/TransparencyPage';
import SecurityDashboard from './pages/SecurityDashboard';

function ThemedToaster() {
  const { isDark } = useTheme();
  return (
    <Toaster
      position="top-right"
      toastOptions={{
        duration: 4000,
        style: isDark
          ? {
              background: '#0f172a',
              color: '#f1f5f9',
              border: '1px solid #334155',
            }
          : undefined,
      }}
    />
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ErrorBoundary>
        <AuthProvider>
          <PwaProvider>
            <SocketProvider>
              <BrowserRouter>
                <OfflineBanner />
                <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/transparency" element={<TransparencyPage />} />
                <Route path="/providers/:id" element={<ProviderProfilePage />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/signup" element={<SignupPage />} />
                <Route path="/unauthorized" element={<UnauthorizedPage />} />

                <Route
                  path="/profile"
                  element={
                    <ProtectedRoute allowedRoles={['customer', 'provider', 'admin']}>
                      <ProfilePage />
                    </ProtectedRoute>
                  }
                />

                <Route
                  path="/security"
                  element={
                    <ProtectedRoute allowedRoles={['customer', 'provider', 'admin']}>
                      <SecurityDashboard />
                    </ProtectedRoute>
                  }
                />

                <Route
                  path="/customer/dashboard"
                  element={
                    <ProtectedRoute allowedRoles={['customer']}>
                      <CustomerDashboard />
                    </ProtectedRoute>
                  }
                />

                <Route
                  path="/provider/dashboard"
                  element={
                    <ProtectedRoute allowedRoles={['provider']}>
                      <ProviderDashboard />
                    </ProtectedRoute>
                  }
                />

                <Route
                  path="/admin/dashboard"
                  element={
                    <ProtectedRoute allowedRoles={['admin']}>
                      <AdminDashboard />
                    </ProtectedRoute>
                  }
                />

                <Route path="*" element={<NotFoundPage />} />
              </Routes>
              <ThemedToaster />
            </BrowserRouter>
          </SocketProvider>
        </PwaProvider>
      </AuthProvider>
      </ErrorBoundary>
    </ThemeProvider>
  );
}
