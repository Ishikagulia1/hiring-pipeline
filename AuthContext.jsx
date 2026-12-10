import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api, { TOKEN_KEY, setUnauthorizedHandler } from '../services/api';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(!!localStorage.getItem(TOKEN_KEY));
  const [alertCount, setAlertCount] = useState(0);

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    setUser(null); setAlertCount(0);
    navigate('/login');
  }, [navigate]);

  useEffect(() => { setUnauthorizedHandler(logout); }, [logout]);

  // Restore the session after a page refresh by asking the server who the token belongs to.
  useEffect(() => {
    if (!localStorage.getItem(TOKEN_KEY)) return;
    api.get('/auth/me').then((r) => setUser(r.data.user)).catch(() => localStorage.removeItem(TOKEN_KEY)).finally(() => setBooting(false));
  }, []);

  const refreshAlerts = useCallback(async () => {
    try { setAlertCount((await api.get('/alerts/count')).data.count); } catch { /* badge is best-effort */ }
  }, []);

  useEffect(() => { if (user?.role === 'recruiter') refreshAlerts(); }, [user, refreshAlerts]);

  const login = async (email, password) => {
    const { data } = await api.post('/auth/login', { email, password });
    localStorage.setItem(TOKEN_KEY, data.token);
    setUser(data.user);
    return data.user;
  };

  return <AuthContext.Provider value={{ user, booting, login, logout, alertCount, refreshAlerts }}>{children}</AuthContext.Provider>;
}
