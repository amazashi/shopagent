import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '@/features/auth/AuthProvider';

export function ProtectedRoute() {
  const { admin, loading } = useAuth();
  const location = useLocation();
  if (loading) return <div className="page-loading">Loading…</div>;
  if (!admin) {
    return <Navigate to={`/login?redirect=${encodeURIComponent(location.pathname)}`} replace />;
  }
  return <Outlet />;
}

export function GuestRoute() {
  const { admin, loading } = useAuth();
  if (loading) return <div className="page-loading">Loading…</div>;
  if (admin) return <Navigate to="/" replace />;
  return <Outlet />;
}
