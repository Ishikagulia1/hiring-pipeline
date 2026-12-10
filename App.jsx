import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import AppLayout from './layouts/AppLayout';
import { Spinner } from './components/ui';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Jobs from './pages/Jobs';
import JobDetail from './pages/JobDetail';
import Applications from './pages/Applications';
import ApplicationDetail from './pages/ApplicationDetail';
import Assignments from './pages/Assignments';
import Alerts from './pages/Alerts';
import Users from './pages/Users';

function Protected({ roles, children }) {
  const { user, booting } = useAuth();
  if (booting) return <Spinner label="Restoring your session…" />;
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  const R = ['recruiter'];
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<Protected><AppLayout /></Protected>}>
        <Route index element={<Dashboard />} />
        <Route path="applications" element={<Applications />} />
        <Route path="applications/:id" element={<ApplicationDetail />} />
        <Route path="jobs" element={<Protected roles={R}><Jobs /></Protected>} />
        <Route path="jobs/:id" element={<Protected roles={R}><JobDetail /></Protected>} />
        <Route path="assignments" element={<Protected roles={R}><Assignments /></Protected>} />
        <Route path="alerts" element={<Protected roles={R}><Alerts /></Protected>} />
        <Route path="users" element={<Protected roles={R}><Users /></Protected>} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
