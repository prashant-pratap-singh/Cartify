import { Link, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

// Frontend guards are a convenience only; every protected API route is
// enforced by the backend as well.
export function RequireAuth({ children }) {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  return children;
}

export function RequireAdmin({ children }) {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  if (user.role !== 'admin') {
    return (
      <div className="empty-state" role="alert">
        <h3>Admins only</h3>
        <p>Your account doesn't have access to this page.</p>
        <Link to="/" className="btn btn-secondary">Back to the store</Link>
      </div>
    );
  }
  return children;
}
