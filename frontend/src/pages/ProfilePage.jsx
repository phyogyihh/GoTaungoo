import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Camera, Car, CheckCircle2, Loader2, Lock, Star, X } from 'lucide-react';
import api, { getErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import StatusBadge from '../components/StatusBadge';
import { VEHICLE_ICONS } from '../utils/taungoo';

const API_ORIGIN = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api').replace(/\/api\/?$/, '');

export default function ProfilePage() {
  const { user, refreshUser } = useAuth();
  const { t } = useLanguage();

  const [form, setForm] = useState({
    full_name: user?.full_name || '',
    phone: user?.phone || '',
    email: user?.email || '',
    address: user?.address || '',
  });
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(null);

  const [pwForm, setPwForm] = useState({
    current_password: '',
    new_password: '',
    confirm_password: '',
  });

  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPw, setSavingPw] = useState(false);
  const [driverProfile, setDriverProfile] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    if (user?.role === 'driver') {
      api
        .get('/driver/profile')
        .then(({ data }) => setDriverProfile(data))
        .catch(() => {});
    }
  }, [user?.role]);

  const homePath =
    user?.role === 'admin' ? '/admin' : user?.role === 'driver' ? '/driver' : '/customer';

  const roleLabel =
    user?.role === 'admin'
      ? t('roleAdmin')
      : user?.role === 'driver'
      ? t('roleDriver')
      : t('roleCustomer');

  const handlePhotoChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setSavingProfile(true);
    try {
      const fd = new FormData();
      fd.append('full_name', form.full_name.trim());
      fd.append('phone', form.phone.trim());
      if (form.email.trim()) fd.append('email', form.email.trim());
      if (form.address.trim()) fd.append('address', form.address.trim());
      if (photoFile) fd.append('profile_photo', photoFile);

      await api.put('/auth/profile', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      await refreshUser();
      setPhotoFile(null);
      setSuccess(t('profileSaved'));
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (pwForm.new_password !== pwForm.confirm_password) {
      setError(t('passwordsMismatch'));
      return;
    }
    setSavingPw(true);
    try {
      await api.put('/auth/change-password', {
        current_password: pwForm.current_password,
        new_password: pwForm.new_password,
      });
      setPwForm({ current_password: '', new_password: '', confirm_password: '' });
      setSuccess(t('passwordUpdated'));
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSavingPw(false);
    }
  };

  const avatarSrc =
    photoPreview || (user?.profile_photo_url ? `${API_ORIGIN}${user.profile_photo_url}` : null);

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">{t('profileTitle')}</h1>
          <p className="text-sm text-slate-500 mt-0.5">{t('profileSub')}</p>
        </div>
        <Link
          to={homePath}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          {t('backToHome')}
        </Link>
      </div>

      {error && (
        <div className="px-4 py-3 rounded-2xl bg-rose-50 text-rose-700 text-xs font-semibold flex justify-between">
          <span>{error}</span>
          <button onClick={() => setError('')}><X className="w-4 h-4" /></button>
        </div>
      )}
      {success && (
        <div className="px-4 py-3 rounded-2xl bg-emerald-50 text-emerald-800 text-xs font-semibold flex justify-between">
          <span className="flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            {success}
          </span>
          <button onClick={() => setSuccess('')}><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* Profile Details Card */}
      <form
        onSubmit={handleSaveProfile}
        className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-6 space-y-5"
      >
        <div className="flex items-center gap-4">
          <label className="relative cursor-pointer group">
            <input type="file" accept="image/*" className="hidden" onChange={handlePhotoChange} />
            {avatarSrc ? (
              <img
                src={avatarSrc}
                alt={user?.full_name}
                className="w-16 h-16 rounded-full object-cover border-2 border-emerald-200"
              />
            ) : (
              <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-700 font-extrabold text-xl flex items-center justify-center">
                {user?.full_name?.charAt(0)?.toUpperCase() || 'U'}
              </div>
            )}
            <span className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-emerald-600 text-white flex items-center justify-center shadow group-hover:bg-emerald-700 transition">
              <Camera className="w-3.5 h-3.5" />
            </span>
          </label>
          <div>
            <p className="text-base font-extrabold text-slate-900">{user?.full_name}</p>
            <span className="inline-block mt-0.5 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-bold">
              {roleLabel}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">{t('fullName')}</label>
            <input
              required
              minLength={2}
              value={form.full_name}
              onChange={(e) => setForm((p) => ({ ...p, full_name: e.target.value }))}
              className="w-full px-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-emerald-500 outline-none text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">{t('phone')}</label>
            <input
              required
              minLength={6}
              value={form.phone}
              onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
              className="w-full px-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-emerald-500 outline-none text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">{t('emailOptional')}</label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
              className="w-full px-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-emerald-500 outline-none text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">{t('address')}</label>
            <input
              value={form.address}
              onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))}
              placeholder={t('addressPlaceholder')}
              className="w-full px-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-emerald-500 outline-none text-sm"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={savingProfile}
          className="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold text-sm transition flex items-center justify-center gap-2"
        >
          {savingProfile && <Loader2 className="w-4 h-4 animate-spin" />}
          {t('saveProfile')}
        </button>
      </form>

      {/* Driver & Vehicle Info Card (Visible for Drivers) */}
      {user?.role === 'driver' && driverProfile && (
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-6 space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Car className="w-4 h-4 text-emerald-600" />
              {t('driverAndVehicleInfo')}
            </h2>
            <div className="flex items-center gap-2">
              <StatusBadge status={driverProfile.approval_status} />
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 text-xs font-bold">
                <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                {driverProfile.rating_avg} · {driverProfile.total_trips} {t('trips')}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="rounded-2xl bg-slate-50 p-3.5 space-y-1">
              <p className="text-[11px] font-bold uppercase text-slate-400">{t('stepBTitle')}</p>
              <p className="font-bold text-slate-800">{driverProfile.license_type || '—'}</p>
              <p className="text-slate-500">
                {t('licenseNumberReq')}: <strong className="text-slate-700">{driverProfile.license_number || '—'}</strong>
              </p>
              {driverProfile.license_expiry_date && (
                <p className="text-slate-400">
                  {t('expiryDate')}: {driverProfile.license_expiry_date}
                </p>
              )}
            </div>

            {driverProfile.vehicle ? (
              <div className="rounded-2xl bg-slate-50 p-3.5 flex items-center gap-3">
                {driverProfile.vehicle.vehicle_photo_url ? (
                  <img
                    src={`${API_ORIGIN}${driverProfile.vehicle.vehicle_photo_url}`}
                    alt={driverProfile.vehicle.model}
                    className="w-16 h-16 rounded-2xl object-cover border border-slate-200 shrink-0"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-2xl bg-white border border-slate-200 flex items-center justify-center text-2xl shrink-0">
                    {VEHICLE_ICONS[driverProfile.vehicle.vehicle_type?.code] || '🚗'}
                  </div>
                )}
                <div className="min-w-0 space-y-0.5">
                  <p className="font-extrabold text-slate-900 truncate">
                    {driverProfile.vehicle.vehicle_type?.name}
                  </p>
                  <p className="text-slate-700 font-semibold truncate">
                    {driverProfile.vehicle.brand} {driverProfile.vehicle.model}
                    {driverProfile.vehicle.color ? ` (${driverProfile.vehicle.color})` : ''}
                  </p>
                  <p className="text-emerald-700 font-bold">{driverProfile.vehicle.plate_number}</p>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl bg-amber-50 p-3.5 text-amber-800 flex items-center">
                {t('approvalNote')}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Change Password Card */}
      <form
        onSubmit={handleChangePassword}
        className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-6 space-y-4"
      >
        <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <Lock className="w-4 h-4 text-emerald-600" />
          {t('changePasswordTitle')}
        </h2>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">{t('currentPassword')}</label>
          <input
            type="password"
            required
            value={pwForm.current_password}
            onChange={(e) => setPwForm((p) => ({ ...p, current_password: e.target.value }))}
            className="w-full px-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-emerald-500 outline-none text-sm"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">{t('newPassword')}</label>
            <input
              type="password"
              required
              minLength={6}
              value={pwForm.new_password}
              onChange={(e) => setPwForm((p) => ({ ...p, new_password: e.target.value }))}
              className="w-full px-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-emerald-500 outline-none text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">{t('confirmPassword')}</label>
            <input
              type="password"
              required
              minLength={6}
              value={pwForm.confirm_password}
              onChange={(e) => setPwForm((p) => ({ ...p, confirm_password: e.target.value }))}
              className="w-full px-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-emerald-500 outline-none text-sm"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={savingPw}
          className="w-full py-3 rounded-2xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white font-bold text-sm transition flex items-center justify-center gap-2"
        >
          {savingPw && <Loader2 className="w-4 h-4 animate-spin" />}
          {t('updatePassword')}
        </button>
      </form>
    </div>
  );
}
