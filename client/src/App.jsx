import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import DemoBanner from './components/DemoBanner.jsx';
import Layout from './components/Layout.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import { isDemo } from './demo/flag.js';
import AuthPage from './pages/AuthPage.jsx';
import Dashboard from './pages/Dashboard.jsx';
import MonitorDetail from './pages/MonitorDetail.jsx';
import StatusPage from './pages/StatusPage.jsx';

function NotFound() {
  return (
    <div className="empty-state">
      <h2>Page not found</h2>
      <Link to="/" className="btn">
        Go to monitors
      </Link>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      {isDemo && <DemoBanner />}
      {/* "/" normally; the demo lives under a sub-path. */}
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <Routes>
          <Route path="/status/:slug" element={<StatusPage />} />
          <Route element={<Layout />}>
            <Route path="/login" element={<AuthPage mode="login" />} />
            <Route path="/register" element={<AuthPage mode="register" />} />
            <Route element={<ProtectedRoute />}>
              <Route path="/" element={<Dashboard />} />
              <Route path="/monitors/:id" element={<MonitorDetail />} />
            </Route>
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
