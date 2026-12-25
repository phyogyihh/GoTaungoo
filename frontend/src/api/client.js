import axios from 'axios';

export function getApiBaseUrl() {
  const configured = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api';
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host && host !== 'localhost' && host !== '127.0.0.1' && configured.includes('localhost')) {
      return configured.replace('localhost', host);
    }
  }
  return configured;
}

const api = axios.create({
  baseURL: getApiBaseUrl(),
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('gotaungoo_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      const isAuthRoute =
        error.config?.url?.includes('/auth/login') || error.config?.url?.includes('/auth/register');
      if (!isAuthRoute) {
        localStorage.removeItem('gotaungoo_token');
        localStorage.removeItem('gotaungoo_user');
      }
    }
    return Promise.reject(error);
  }
);

export function getErrorMessage(error, fallback = 'Something went wrong. Please try again.') {
  if (!error) return fallback;
  if (error.response?.data?.detail) {
    return typeof error.response.data.detail === 'string'
      ? error.response.data.detail
      : fallback;
  }
  if (error.message === 'Network Error') {
    return 'Cannot connect to GoTaungoo server. Please check if the backend is running.';
  }
  return error.message || fallback;
}

export default api;
