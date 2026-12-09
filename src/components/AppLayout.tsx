import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Sidebar } from './Sidebar';

export function AppLayout() {
  const { role } = useAuth();
  const location = useLocation();

  if (!role) return <Navigate to="/login" replace />;

  const allowed = role.nav.some(
    (n) =>
      location.pathname === n.path ||
      location.pathname.startsWith(`${n.path}/`),
  );

  const isHome = location.pathname === '/' || location.pathname === '';

  if (!isHome && !allowed) {
    return <Navigate to={role.nav[0]?.path ?? '/'} replace />;
  }

  return (
    <div className="app-shell">
      <Sidebar />
      <main className="main-area">
        <Outlet />
      </main>
    </div>
  );
}
