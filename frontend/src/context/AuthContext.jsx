import { createContext, useContext, useEffect, useState } from 'react';
import api from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('gotaungoo_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(true);

  const refreshUser = async () => {
    const token = localStorage.getItem('gotaungoo_token');
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const { data } = await api.get('/auth/me');
      setUser(data);
      localStorage.setItem('gotaungoo_user', JSON.stringify(data));
    } catch {
      localStorage.removeItem('gotaungoo_token');
      localStorage.removeItem('gotaungoo_user');
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshUser();
  }, []);

  const login = async (identifier, password) => {
    const { data } = await api.post('/auth/login', { identifier, password });
    localStorage.setItem('gotaungoo_token', data.access_token);
    localStorage.setItem('gotaungoo_user', JSON.stringify(data.user));
    setUser(data.user);
    return data.user;
  };

  const register = async (payload) => {
    const { data } = await api.post('/auth/register', payload);
    localStorage.setItem('gotaungoo_token', data.access_token);
    localStorage.setItem('gotaungoo_user', JSON.stringify(data.user));
    setUser(data.user);
    return data.user;
  };

  const registerDriver = async (formData) => {
    const { data } = await api.post('/auth/register-driver', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    localStorage.setItem('gotaungoo_token', data.access_token);
    localStorage.setItem('gotaungoo_user', JSON.stringify(data.user));
    setUser(data.user);
    return data.user;
  };

  const logout = () => {
    localStorage.removeItem('gotaungoo_token');
    localStorage.removeItem('gotaungoo_user');
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, registerDriver, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
