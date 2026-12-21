import { NavLink, Outlet } from 'react-router-dom';
import '../styles/admin.css';

const LINKS = [
  { to: '/admin', label: 'Dashboard', end: true },
  { to: '/admin/orders', label: 'Orders' },
  { to: '/admin/products', label: 'Products' },
  { to: '/admin/users', label: 'Users' },
];

// Shell for every admin page. Access is checked by RequireAdmin around this
// route and, independently, by the API on every request.
const AdminLayout = () => (
  <div className="admin-layout">
    <aside className="admin-nav" aria-label="Admin">
      <p className="admin-nav-title">Admin</p>
      <nav>
        {LINKS.map((l) => (
          <NavLink key={l.to} to={l.to} end={l.end} className={({ isActive }) => `admin-nav-link${isActive ? ' active' : ''}`}>
            {l.label}
          </NavLink>
        ))}
      </nav>
    </aside>
    <div className="admin-content">
      <Outlet />
    </div>
  </div>
);

export default AdminLayout;
