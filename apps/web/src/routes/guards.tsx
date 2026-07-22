import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '@/features/auth/AuthProvider';

function AuthLoading() {
  return (
    <div style={{ padding: 48, textAlign: 'center', color: '#6b7280' }}>
      Loading...
    </div>
  );
}

export function ProtectedRoute() {
  const { isAuthenticated, isBootstrapping } = useAuth();
  const location = useLocation();

  if (isBootstrapping) return <AuthLoading />;
  if (!isAuthenticated) {
    const redirect = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?redirect=${redirect}`} replace />;
  }

  return <Outlet />;
}

export function GuestRoute() {
  const { isAuthenticated, isBootstrapping } = useAuth();
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const redirect = params.get('redirect');

  if (isBootstrapping) return <AuthLoading />;
  if (isAuthenticated) {
    return <Navigate to={redirect || '/ecommerce/video'} replace />;
  }

  return <Outlet />;
}
