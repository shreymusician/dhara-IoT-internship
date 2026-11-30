// Remembers who is logged in and shares it with every page.
import { createContext, useContext, useEffect, useState } from 'react';
import { api } from './api.js';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  // undefined = still checking, null = logged out
  const [user, setUser] = useState(undefined);

  useEffect(() => {
    api('/auth/me')
      .then((data) => setUser(data.user))
      .catch(() => setUser(null));
    const onLogout = () => setUser(null);
    window.addEventListener('logged-out', onLogout);
    return () => window.removeEventListener('logged-out', onLogout);
  }, []);

  async function login(email, password, rememberMe) {
    const data = await api('/auth/login', { method: 'POST', body: { email, password, rememberMe } });
    setUser(data.user);
  }

  async function logout() {
    await api('/auth/logout', { method: 'POST' });
    setUser(null);
  }

  return <AuthContext.Provider value={{ user, setUser, login, logout }}>{children}</AuthContext.Provider>;
}
