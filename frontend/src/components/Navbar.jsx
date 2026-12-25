import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Car, Languages, LogOut } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useNotifications } from '../context/NotificationContext';

export default function Navbar() {
  const { user, logout } = useAuth();
  const { lang, toggleLang, t } = useLanguage();
  const { wsStatus } = useNotifications();
  const navigate = useNavigate();
  const { pathname } = useLocation();

  const navLinkClass = (path) =>
    pathname === path
      ? 'px-3.5 py-1.5 rounded-full bg-emerald-600 text-white shadow-sm transition'
      : 'px-3.5 py-1.5 rounded-full text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 transition';

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  const homePath = user
    ? user.role === 'admin'
      ? '/admin'
      : user.role === 'driver'
      ? '/driver'
      : '/customer'
    : '/';

  const roleLabel = user
    ? user.role === 'admin'
      ? t('roleAdmin')
      : user.role === 'driver'
      ? t('roleDriver')
      : t('roleCustomer')
    : '';

  return (
    <header className="sticky top-0 z-30 bg-white/85 backdrop-blur-md border-b border-slate-200/70">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        <Link to={homePath} className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-sm">
            <Car className="w-5 h-5" />
          </div>
          <span className="text-lg font-extrabold tracking-tight text-slate-900">
            Go<span className="text-emerald-600">Taungoo</span>
          </span>
        </Link>

        {!user && (
          <nav className="hidden md:flex items-center gap-1.5 text-xs font-bold">
            <Link to="/" className={navLinkClass('/')}>
              {lang === 'my' ? 'ပင်မစာမျက်နှာ' : 'Home'}
            </Link>
            <Link to="/about" className={navLinkClass('/about')}>
              {lang === 'my' ? 'ကျွန်ုပ်တို့အကြောင်း' : 'About Us'}
            </Link>
            <Link to="/contact" className={navLinkClass('/contact')}>
              {lang === 'my' ? 'ဆက်သွယ်ရန်' : 'Contact Us'}
            </Link>
          </nav>
        )}

        <div className="flex items-center gap-2 sm:gap-3">
          {/* English / Burmese Translate Toggle Icon */}
          <button
            type="button"
            onClick={toggleLang}
            title="Switch Language (English / မြန်မာ)"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-100 hover:bg-emerald-50 text-slate-700 hover:text-emerald-700 border border-slate-200 hover:border-emerald-200 text-xs font-bold transition"
          >
            <Languages className="w-4 h-4 text-emerald-600" />
            <span>{lang === 'en' ? 'မြန်မာ' : 'EN'}</span>
          </button>

          {user ? (
            <>
              <span
                title={wsStatus === 'connected' ? t('wsLive') : t('wsReconnecting')}
                className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                  wsStatus === 'connected'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-amber-50 text-amber-700 border-amber-200'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    wsStatus === 'connected' ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'
                  }`}
                />
                {wsStatus === 'connected' ? t('wsLive') : t('wsReconnecting')}
              </span>
              <Link
                to="/profile"
                title={t('profileTitle')}
                className="flex items-center gap-2 pl-1 pr-2 py-1 rounded-full hover:bg-slate-100 transition"
              >
                <div className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-700 font-bold text-xs flex items-center justify-center overflow-hidden">
                  {user.profile_photo_url ? (
                    <img
                      src={`${(import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api').replace(/\/api\/?$/, '')}${user.profile_photo_url}`}
                      alt={user.full_name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    user.full_name?.charAt(0)?.toUpperCase() || 'U'
                  )}
                </div>
                <div className="hidden sm:block leading-tight">
                  <p className="text-xs font-bold text-slate-800">{user.full_name}</p>
                  <p className="text-[11px] text-slate-400">{roleLabel}</p>
                </div>
              </Link>
              <button
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold text-slate-600 hover:text-rose-600 hover:bg-rose-50 border border-slate-200 hover:border-rose-200 transition"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t('logout')}</span>
              </button>
            </>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                to="/login"
                className={
                  pathname === '/login'
                    ? 'px-3.5 py-1.5 rounded-full text-xs font-bold bg-emerald-600 text-white shadow-sm transition'
                    : 'px-3.5 py-1.5 rounded-full text-xs font-semibold text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 transition'
                }
              >
                {t('signIn')}
              </Link>
              <Link
                to="/register"
                className={
                  pathname === '/register'
                    ? 'px-4 py-1.5 rounded-full text-xs font-bold bg-emerald-700 text-white ring-2 ring-emerald-300 shadow-sm transition'
                    : 'px-4 py-1.5 rounded-full text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm transition'
                }
              >
                {t('getStarted')}
              </Link>
            </div>
          )}
        </div>
      </div>

      {/* Mobile public menu bar with active green highlight */}
      {!user && (
        <div className="md:hidden border-t border-slate-100 px-3 py-2 flex items-center justify-center gap-2 text-xs font-bold bg-white/95">
          <Link to="/" className={navLinkClass('/')}>
            {lang === 'my' ? 'ပင်မစာမျက်နှာ' : 'Home'}
          </Link>
          <Link to="/about" className={navLinkClass('/about')}>
            {lang === 'my' ? 'ကျွန်ုပ်တို့အကြောင်း' : 'About Us'}
          </Link>
          <Link to="/contact" className={navLinkClass('/contact')}>
            {lang === 'my' ? 'ဆက်သွယ်ရန်' : 'Contact Us'}
          </Link>
        </div>
      )}
    </header>
  );
}
