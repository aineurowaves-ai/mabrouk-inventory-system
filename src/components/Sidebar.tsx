import { LogOut } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useInventory } from '../context/InventoryContext';
import { NavIcon, RoleIcon } from './Icons';

export function Sidebar() {
  const { role, email, logout } = useAuth();
  const { preCartLines } = useInventory();
  const cartCount = preCartLines(email, role?.id).length;
  if (!role) return null;

  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <span className="sidebar-brand-mark">M</span>
        <div>
          <strong>Mabrouk</strong>
          <span>Inventory</span>
        </div>
      </div>

      <div className="sidebar-role">
        <div className="sidebar-role-main">
          <RoleIcon role={role.id} size={18} />
          <span>{role.name}</span>
        </div>
        {email && <span className="sidebar-role-email">{email}</span>}
      </div>

      <nav className="sidebar-nav">
        {role.nav.map((item) => (
          <NavLink
            key={item.id}
            to={item.path}
            className={({ isActive }) =>
              `sidebar-link${isActive ? ' active' : ''}`
            }
          >
            <NavIcon name={item.icon} />
            <span>{item.label}</span>
            {item.path === '/cart' && cartCount > 0 && (
              <em className="cart-count">{cartCount}</em>
            )}
          </NavLink>
        ))}
      </nav>

      <button type="button" className="sidebar-logout" onClick={logout}>
        <LogOut size={16} />
        Switch user
      </button>
    </aside>
  );
}
