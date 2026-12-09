import { LogOut } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useInventory } from '../context/InventoryContext';
import { useLanguage } from '../context/LanguageContext';
import type { MessageKey } from '../i18n/translations';
import { NavIcon, RoleIcon } from './Icons';

export function Sidebar() {
  const { role, email, logout } = useAuth();
  const { preCartLines } = useInventory();
  const { lang, setLang, t } = useLanguage();
  const cartCount = preCartLines(email, role?.id).length;
  if (!role) return null;

  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <img className="sidebar-logo" src="/logo-light.png?v=5" alt="Mabrouk Riad & Spa" />
      </div>

      <div className="sidebar-role">
        <div className="sidebar-role-main">
          <RoleIcon role={role.id} size={18} />
          <span>{t(`role.${role.id}` as MessageKey)}</span>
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
            <span>{t(`nav.${item.label}` as MessageKey)}</span>
            {item.path === '/cart' && cartCount > 0 && (
              <em className="cart-count">{cartCount}</em>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="sidebar-foot">
        <div className="lang-switch" role="group" aria-label={t('common.language')}>
          <button
            type="button"
            className={lang === 'en' ? 'active' : undefined}
            aria-pressed={lang === 'en'}
            onClick={() => setLang('en')}
          >
            EN
          </button>
          <button
            type="button"
            className={lang === 'fr' ? 'active' : undefined}
            aria-pressed={lang === 'fr'}
            onClick={() => setLang('fr')}
          >
            FR
          </button>
        </div>
        <button type="button" className="sidebar-logout" onClick={logout}>
          <LogOut size={16} />
          {t('common.switchUser')}
        </button>
      </div>
    </aside>
  );
}
