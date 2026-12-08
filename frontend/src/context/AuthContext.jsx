import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest, getStoredToken, setStoredToken } from '../utils/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [admin, setAdmin] = useState(null);
  const [token, setToken] = useState(() => getStoredToken());
  const [loading, setLoading] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);

  const refreshAuth = useCallback(async () => {
    setLoading(true);
    try {
      const setupRes = await apiRequest('/api/auth/setup-status');
      setNeedsSetup(Boolean(setupRes.needsSetup));

      const currentToken = getStoredToken();
      if (!currentToken) {
        setAdmin(null);
        setToken(null);
        return;
      }

      const meRes = await apiRequest('/api/auth/me', { auth: true, token: currentToken });
      setAdmin(meRes.admin);
      setToken(currentToken);
    } catch {
      setStoredToken(null);
      setAdmin(null);
      setToken(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAuth();
  }, [refreshAuth]);

  const login = async (email, password) => {
    const data = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: { email, password },
    });
    setStoredToken(data.token);
    setToken(data.token);
    setAdmin(data.admin);
    setNeedsSetup(false);
    return data.admin;
  };

  const setupAdmin = async (email, password) => {
    const data = await apiRequest('/api/auth/setup', {
      method: 'POST',
      body: { email, password },
    });
    setStoredToken(data.token);
    setToken(data.token);
    setAdmin(data.admin);
    setNeedsSetup(false);
    return data.admin;
  };

  const logout = () => {
    setStoredToken(null);
    setToken(null);
    setAdmin(null);
  };

  return (
    <AuthContext.Provider
      value={{
        admin,
        token,
        loading,
        needsSetup,
        login,
        setupAdmin,
        logout,
        refreshAuth,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
