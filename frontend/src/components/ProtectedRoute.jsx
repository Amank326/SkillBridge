import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

/**
 * Returns the dashboard path corresponding to a user's role.
 */
export const getDashboardByRole = (role) => {
  if (role === 'customer') return '/customer/dashboard';
  if (role === 'provider') return '/provider/dashboard';
  if (role === 'admin') return '/admin/dashboard';
  return '/unauthorized';
};

/**
 * Protects private routes and redirects users based on their role.
 */
export default function ProtectedRoute({ children, allowedRoles }) {
  const { isAuthenticated, role, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="animate-spin rounded-full h-9 w-9 border-b-2 border-indigo-600" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(role)) {
    return <Navigate to={getDashboardByRole(role)} replace />;
  }

  return children;
}
