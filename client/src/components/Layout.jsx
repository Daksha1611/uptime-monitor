import { Link, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { isDemo } from '../demo/flag.js';
import ThemeToggle from './ThemeToggle.jsx';

export default function Layout() {
  const { user, logout } = useAuth();
  return (
    <div className="app">
      <header className="topbar">
        <Link to="/" className="brand">
          <span className="brand-mark" aria-hidden="true" />
          Uptime Monitor
        </Link>
        <div className="topbar-user">
          {user && (
            <>
              {user.statusSlug && <Link to={`/status/${user.statusSlug}`}>Status page</Link>}
              <span className="topbar-name">{user.name}</span>
              {!isDemo && (
                <button type="button" className="btn btn-small" onClick={logout}>
                  Log out
                </button>
              )}
            </>
          )}
          <ThemeToggle />
        </div>
      </header>
      <main className="container">
        <Outlet />
      </main>
    </div>
  );
}
