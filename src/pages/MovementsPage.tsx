import { Navigate } from 'react-router-dom';

/** Alias for Softr Logs_general / Inventory movements */
export function MovementsPage() {
  return <Navigate to="/logs/general" replace />;
}
