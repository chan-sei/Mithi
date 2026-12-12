import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { authApi, setAuthToken } from '../../api/auth';
import Icon from './Icon';

const NAV = [
  { key: 'dashboard', to: '/seller/dashboard', label: 'Dashboard', icon: 'layout-grid' },
  { key: 'store', to: '/seller/store', label: 'Store Setting', icon: 'store' },
  { key: 'products', to: '/seller/products', label: 'Inventory', icon: 'box' },
  { key: 'orders', to: '/seller/orders', label: 'Orders', icon: 'receipt-text' },
  { key: 'notifications', to: '/seller/notifications', label: 'Notifications', icon: 'circle' },
  { key: 'reports', to: '/seller/reports', label: 'Reports', icon: 'layout-grid' },
];

export default function SellerSidebar({ active }) {
  const navigate = useNavigate();
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState('');

  async function logout() {
    setLoggingOut(true);
    setLogoutError('');
    try {
      const result = await authApi.logout();
      if (!result.success) throw new Error(result.message || 'Could not log out.');
      navigate('/seller/login', { replace: true });
    } catch (error) {
      setAuthToken(null);
      setLogoutError(error.message || 'Could not reach the server. Please try again.');
      setLoggingOut(false);
    }
  }

  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <p className="sidebar-title">Your seller<br />corner</p>
        <p className="sidebar-sub">SELLER CENTER</p>
      </div>
      <nav className="sidebar-nav" aria-label="Seller Center">
        <ul>
          {NAV.map((n) => {
            const isActive = n.key === active;
            return (
              <li key={n.key}>
                <Link
                  to={n.to}
                  className={`nav-link${isActive ? ' is-active' : ''}`}
                  aria-current={isActive ? 'page' : undefined}
                >
                  <Icon name={n.icon} /> {n.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <div style={{ padding: '12px 20px' }}>
        <button type="button" className="help-btn" onClick={logout} disabled={loggingOut}>
          {loggingOut ? 'Logging out…' : 'Log out'}
        </button>
        {logoutError && <p role="alert" style={{ color: '#b42318', marginTop: 8 }}>{logoutError}</p>}
      </div>
      <div className="sidebar-help">
        <p className="help-title">A little help?</p>
        <p className="help-text">Support is here when you need a hand.</p>
        <a className="help-btn" href="mailto:sellers@mithi.ph">
          Help center
        </a>
      </div>
    </aside>
  );
}
