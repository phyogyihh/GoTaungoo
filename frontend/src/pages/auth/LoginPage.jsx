import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Car, Loader2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { getErrorMessage } from '../../api/client';

const DEMO_ACCOUNTS = [
  { key: 'roleCustomer', id: 'customer@gotaungoo.com', pw: 'customer123' },
  { key: 'roleDriver', id: 'driver1@gotaungoo.com', pw: 'driver123' },
  { key: 'roleAdmin', id: 'admin@gotaungoo.com', pw: 'admin123' },
];

export default function LoginPage() {
  const { login } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const loggedUser = await login(identifier, password);
      if (loggedUser.role === 'admin') navigate('/admin');
      else if (loggedUser.role === 'driver') navigate('/driver');
      else navigate('/customer');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center px-4 py-12 bg-gradient-to-b from-emerald-50/60 to-slate-50">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-lg shadow-slate-200/60 border border-slate-200/70 p-8 sm:p-10">
        <div className="text-center mb-8">
          <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center mx-auto shadow-sm mb-4">
            <Car className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900">{t('welcomeBack')}</h1>
          <p className="text-sm text-slate-500 mt-1">{t('signInSub')}</p>
        </div>

        {error && (
          <div className="mb-5 px-4 py-3 rounded-2xl bg-rose-50 text-rose-700 text-xs font-medium">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              {t('emailOrPhone')}
            </label>
            <input
              type="text"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="name@example.com / 09..."
              className="w-full px-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none text-sm transition"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              {t('password')}
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none text-sm transition"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold text-sm shadow-sm transition flex items-center justify-center gap-2"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            {submitting ? t('signingIn') : t('signIn')}
          </button>
        </form>

        <div className="mt-7 pt-6 border-t border-slate-100">
          <p className="text-[11px] font-semibold text-slate-400 text-center mb-3">
            {t('quickDemo')}
          </p>
          <div className="grid grid-cols-3 gap-2">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.id}
                type="button"
                onClick={() => {
                  setIdentifier(acc.id);
                  setPassword(acc.pw);
                  setError('');
                }}
                className="py-2 px-2 rounded-xl bg-slate-50 hover:bg-emerald-50 text-slate-700 hover:text-emerald-700 border border-slate-200/80 hover:border-emerald-200 text-xs font-semibold transition"
              >
                {t(acc.key)}
              </button>
            ))}
          </div>
        </div>

        <p className="mt-6 text-center text-xs text-slate-500">
          {t('newHere')}{' '}
          <Link to="/register" className="font-bold text-emerald-600 hover:text-emerald-700">
            {t('createAccount')}
          </Link>
        </p>
      </div>
    </div>
  );
}
