// Remembers who is logged in and shares it with every page.
import { createContext, useContext, useEffect, useState } from 'react';
import { api } from './api.js';
import { connectLive, onChange } from './live.js';
import { forgetDevice } from './push.js';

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

  // While logged in, listen for changes. Our own account may be one of them, for
  // example an approval, a deactivation or a password reset.
  const userId = user?.id;
  useEffect(() => {
    if (!userId) return undefined;
    const stopListening = onChange(() => {
      api('/auth/me')
        .then((data) => setUser((old) => old && data.user))
        .catch((error) => error.status === 401 && setUser(null));
    });
    const disconnect = connectLive();
    return () => {
      stopListening();
      disconnect();
    };
  }, [userId]);

  async function login(email, password, rememberMe, humanToken) {
    const data = await api('/auth/login', { method: 'POST', body: { email, password, rememberMe, humanToken } });
    setUser(data.user);
  }

  async function logout() {
    await forgetDevice();
    await api('/auth/logout', { method: 'POST' });
    setUser(null);
  }

  return <AuthContext.Provider value={{ user, setUser, login, logout }}>{children}</AuthContext.Provider>;
}
