import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Car,
  Check,
  FileText,
  Loader2,
  Upload,
} from 'lucide-react';
import api, { getErrorMessage } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { VEHICLE_ICONS } from '../../utils/taungoo';

const LICENSE_TYPES = [
  { value: 'A (Motorcycle)', label: 'A — Motorcycle (ဆိုင်ကယ်)' },
  { value: 'C (Three-Wheeler)', label: 'C — Three-Wheeler (သုံးဘီး)' },
  { value: 'B (Private / Taxi)', label: 'B — Private / Taxi (ကား)' },
  { value: 'D (Commercial)', label: 'D — Commercial (လုပ်ငန်းသုံး)' },
  { value: 'E (Heavy Vehicle)', label: 'E — Heavy Vehicle' },
];

const LICENSE_ALLOWED_VEHICLES = {
  A: ['motorcycle'],
  C: ['three_wheeler', 'motorcycle'],
  B: ['taxi', 'three_wheeler', 'motorcycle'],
  D: ['taxi', 'three_wheeler', 'motorcycle'],
  E: ['taxi', 'three_wheeler', 'motorcycle'],
};

function getAllowedVehicleCodes(licenseType) {
  const letter = (licenseType || '').trim().toUpperCase().charAt(0);
  return LICENSE_ALLOWED_VEHICLES[letter] || ['taxi', 'three_wheeler', 'motorcycle'];
}

function FileUploadBox({ label, accept, file, onChange, hint, changeLabel }) {
  const [preview, setPreview] = useState(null);

  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    if (file.type?.startsWith('image/')) {
      const url = URL.createObjectURL(file);
      setPreview(url);
      return () => URL.revokeObjectURL(url);
    }
    setPreview(null);
  }, [file]);

  return (
    <div>
      <label className="block text-xs font-semibold text-slate-600 mb-1.5">{label}</label>
      <label className="block cursor-pointer rounded-2xl border-2 border-dashed border-slate-200 hover:border-emerald-400 bg-slate-50/80 hover:bg-emerald-50/40 transition p-3 text-center">
        <input
          type="file"
          accept={accept}
          className="hidden"
          onChange={(e) => onChange(e.target.files?.[0] || null)}
        />
        {file ? (
          <div className="flex items-center gap-3 text-left">
            {preview ? (
              <img
                src={preview}
                alt={label}
                className="w-14 h-14 rounded-xl object-cover border border-slate-200 shrink-0"
              />
            ) : (
              <div className="w-12 h-12 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <FileText className="w-5 h-5" />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-slate-800 truncate">{file.name}</p>
              <p className="text-[11px] text-emerald-600 font-semibold mt-0.5">{changeLabel}</p>
            </div>
          </div>
        ) : (
          <div className="py-2 flex flex-col items-center gap-1 text-slate-400">
            <Upload className="w-5 h-5 text-emerald-600" />
            <span className="text-xs font-medium text-slate-600">{hint}</span>
          </div>
        )}
      </label>
    </div>
  );
}

export default function RegisterPage() {
  const { register, registerDriver } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();

  const [role, setRole] = useState('customer');
  const [step, setStep] = useState(1); // 1 = A, 2 = B, 3 = C
  const [vehicleTypes, setVehicleTypes] = useState([]);

  // Customer simple form
  const [custForm, setCustForm] = useState({
    full_name: '',
    email: '',
    phone: '',
    password: '',
    confirm_password: '',
  });

  // Driver 3-step form (A, B, C)
  const [driverForm, setDriverForm] = useState({
    // A. Personal Info
    full_name: '',
    phone: '',
    email: '',
    password: '',
    confirm_password: '',
    address: '',
    // B. Driving License
    license_type: 'B (Private / Taxi)',
    license_number: '',
    license_issue_date: '',
    license_expiry_date: '',
    // C. Vehicle Info
    vehicle_type_id: '',
    vehicle_model: '',
    plate_number: '',
  });

  const [files, setFiles] = useState({
    profile_photo: null,
    license_front_photo: null,
    license_back_photo: null,
    vehicle_registration_doc: null,
    vehicle_photo: null,
  });

  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    api
      .get('/customer/vehicle-types')
      .then(({ data }) => {
        setVehicleTypes(data);
      })
      .catch(() => {});
  }, []);

  const allowedCodes = getAllowedVehicleCodes(driverForm.license_type);

  // Auto-switch selected vehicle type if license changes to one that doesn't allow the current vehicle
  useEffect(() => {
    if (vehicleTypes.length === 0) return;
    const currentVt = vehicleTypes.find((v) => String(v.id) === String(driverForm.vehicle_type_id));
    if (!currentVt || !allowedCodes.includes(currentVt.code)) {
      const firstAllowed = vehicleTypes.find((v) => allowedCodes.includes(v.code));
      if (firstAllowed) {
        setDriverForm((prev) => ({ ...prev, vehicle_type_id: String(firstAllowed.id) }));
      }
    }
  }, [driverForm.license_type, vehicleTypes]);

  const handleCustomerSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (custForm.password !== custForm.confirm_password) {
      setError(t('passwordsMismatch'));
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        full_name: custForm.full_name,
        phone: custForm.phone,
        password: custForm.password,
        role: 'customer',
      };
      if (custForm.email.trim()) payload.email = custForm.email.trim();
      await register(payload);
      navigate('/customer');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const validateStep = (currentStep) => {
    if (currentStep === 1) {
      if (
        driverForm.full_name.trim().length < 2 ||
        driverForm.phone.trim().length < 6 ||
        driverForm.password.length < 6 ||
        driverForm.address.trim().length < 2
      ) {
        setError(t('fillRequired'));
        return false;
      }
      if (driverForm.password !== driverForm.confirm_password) {
        setError(t('passwordsMismatch'));
        return false;
      }
    } else if (currentStep === 2) {
      if (!driverForm.license_type.trim() || driverForm.license_number.trim().length < 3) {
        setError(t('fillRequired'));
        return false;
      }
    } else if (currentStep === 3) {
      if (
        !driverForm.vehicle_type_id ||
        driverForm.vehicle_model.trim().length < 2 ||
        driverForm.plate_number.trim().length < 3
      ) {
        setError(t('fillRequired'));
        return false;
      }
      const chosenVt = vehicleTypes.find((v) => String(v.id) === String(driverForm.vehicle_type_id));
      if (chosenVt && !allowedCodes.includes(chosenVt.code)) {
        setError(t('licenseIncompatibleErr'));
        return false;
      }
    }
    setError('');
    return true;
  };

  const handleNext = () => {
    if (validateStep(step)) {
      setStep((s) => Math.min(3, s + 1));
    }
  };

  const handleDriverSubmit = async (e) => {
    e.preventDefault();
    if (!validateStep(3)) return;

    setError('');
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('full_name', driverForm.full_name.trim());
      fd.append('phone', driverForm.phone.trim());
      fd.append('password', driverForm.password);
      if (driverForm.email.trim()) fd.append('email', driverForm.email.trim());
      fd.append('address', driverForm.address.trim());

      fd.append('license_type', driverForm.license_type);
      fd.append('license_number', driverForm.license_number.trim());
      if (driverForm.license_issue_date) fd.append('license_issue_date', driverForm.license_issue_date);
      if (driverForm.license_expiry_date) fd.append('license_expiry_date', driverForm.license_expiry_date);

      fd.append('vehicle_type_id', driverForm.vehicle_type_id);
      fd.append('vehicle_model', driverForm.vehicle_model.trim());
      fd.append('plate_number', driverForm.plate_number.trim());

      if (files.profile_photo) fd.append('profile_photo', files.profile_photo);
      if (files.license_front_photo) fd.append('license_front_photo', files.license_front_photo);
      if (files.license_back_photo) fd.append('license_back_photo', files.license_back_photo);
      if (files.vehicle_registration_doc) fd.append('vehicle_registration_doc', files.vehicle_registration_doc);
      if (files.vehicle_photo) fd.append('vehicle_photo', files.vehicle_photo);

      await registerDriver(fd);
      navigate('/driver');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const stepsMeta = [
    { num: 1, letter: 'A', label: t('stepATitle') },
    { num: 2, letter: 'B', label: t('stepBTitle') },
    { num: 3, letter: 'C', label: t('stepCTitle') },
  ];

  const progressPct = Math.round((step / 3) * 100);

  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center px-4 py-10 bg-gradient-to-b from-emerald-50/60 to-slate-50">
      <div
        className={`w-full ${
          role === 'driver' ? 'max-w-xl' : 'max-w-md'
        } bg-white rounded-3xl shadow-lg shadow-slate-200/60 border border-slate-200/70 p-7 sm:p-9 transition-all`}
      >
        {/* Header */}
        <div className="text-center mb-6">
          <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center mx-auto shadow-sm mb-3">
            <Car className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900">{t('createTitle')}</h1>
          <p className="text-sm text-slate-500 mt-1">{t('createSub')}</p>
        </div>

        {/* Role Selector */}
        <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-2xl mb-6">
          <button
            type="button"
            onClick={() => {
              setRole('customer');
              setError('');
            }}
            className={`py-2.5 rounded-xl text-xs font-bold transition ${
              role === 'customer' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-500'
            }`}
          >
            {t('rider')}
          </button>
          <button
            type="button"
            onClick={() => {
              setRole('driver');
              setError('');
            }}
            className={`py-2.5 rounded-xl text-xs font-bold transition ${
              role === 'driver' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-500'
            }`}
          >
            {t('driverPartner')}
          </button>
        </div>

        {/* Error Alert */}
        {error && (
          <div className="mb-5 px-4 py-3 rounded-2xl bg-rose-50 text-rose-700 text-xs font-semibold">
            {error}
          </div>
        )}

        {role === 'customer' ? (
          /* Simple Customer Registration */
          <form onSubmit={handleCustomerSubmit} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">{t('fullName')}</label>
              <input
                required
                minLength={2}
                value={custForm.full_name}
                onChange={(e) => setCustForm((p) => ({ ...p, full_name: e.target.value }))}
                className="w-full px-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-emerald-500 outline-none text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">{t('phone')}</label>
                <input
                  required
                  minLength={6}
                  value={custForm.phone}
                  onChange={(e) => setCustForm((p) => ({ ...p, phone: e.target.value }))}
                  placeholder="09..."
                  className="w-full px-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-emerald-500 outline-none text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">{t('emailOptional')}</label>
                <input
                  type="email"
                  value={custForm.email}
                  onChange={(e) => setCustForm((p) => ({ ...p, email: e.target.value }))}
                  placeholder="you@example.com"
                  className="w-full px-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-emerald-500 outline-none text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">{t('password')}</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={custForm.password}
                  onChange={(e) => setCustForm((p) => ({ ...p, password: e.target.value }))}
                  placeholder="••••••"
                  className="w-full px-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-emerald-500 outline-none text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">{t('confirmPassword')}</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={custForm.confirm_password}
                  onChange={(e) => setCustForm((p) => ({ ...p, confirm_password: e.target.value }))}
                  placeholder="••••••"
                  className="w-full px-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-emerald-500 outline-none text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3.5 mt-1 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold text-sm shadow-sm transition flex items-center justify-center gap-2"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {submitting ? t('creating') : t('registerAsCustomer')}
            </button>
          </form>
        ) : (
          /* 3-Step Driver Registration Wizard (A -> B -> C) with Progress Bar */
          <form onSubmit={handleDriverSubmit} className="space-y-6">
            {/* Progress Bar Header */}
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-emerald-700">
                  {t('stepProgress')} {stepsMeta[step - 1].letter} ({step} {t('ofThree')})
                </span>
                <span className="font-bold text-slate-400">{progressPct}%</span>
              </div>

              {/* Animated Progress Track */}
              <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-500 rounded-full transition-all duration-300 ease-out"
                  style={{ width: `${progressPct}%` }}
                />
              </div>

              {/* A / B / C Step Indicators */}
              <div className="grid grid-cols-3 gap-2 pt-1">
                {stepsMeta.map((s) => {
                  const done = step > s.num;
                  const current = step === s.num;
                  return (
                    <button
                      key={s.letter}
                      type="button"
                      onClick={() => {
                        if (s.num < step) {
                          setError('');
                          setStep(s.num);
                        }
                      }}
                      className={`flex items-center gap-2 p-2 rounded-2xl border text-left transition ${
                        current
                          ? 'border-emerald-500 bg-emerald-50/70'
                          : done
                          ? 'border-emerald-200 bg-white cursor-pointer'
                          : 'border-slate-100 bg-slate-50/60 opacity-60 cursor-default'
                      }`}
                    >
                      <span
                        className={`w-7 h-7 rounded-full text-xs font-extrabold flex items-center justify-center shrink-0 ${
                          done
                            ? 'bg-emerald-600 text-white'
                            : current
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-200 text-slate-500'
                        }`}
                      >
                        {done ? <Check className="w-3.5 h-3.5" /> : s.letter}
                      </span>
                      <span className="text-[11px] font-bold text-slate-700 leading-tight truncate">
                        {s.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* STEP A: Personal Information */}
            {step === 1 && (
              <div className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      {t('fullName')} *
                    </label>
                    <input
                      required
                      value={driverForm.full_name}
                      onChange={(e) => setDriverForm((p) => ({ ...p, full_name: e.target.value }))}
                      className="w-full px-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-emerald-500 outline-none text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      {t('phone')} *
                    </label>
                    <input
                      required
                      value={driverForm.phone}
                      onChange={(e) => setDriverForm((p) => ({ ...p, phone: e.target.value }))}
                      placeholder="09..."
                      className="w-full px-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-emerald-500 outline-none text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    {t('emailOptional')}
                  </label>
                  <input
                    type="email"
                    value={driverForm.email}
                    onChange={(e) => setDriverForm((p) => ({ ...p, email: e.target.value }))}
                    placeholder="optional@email.com"
                    className="w-full px-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-emerald-500 outline-none text-sm"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      {t('password')} *
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={driverForm.password}
                      onChange={(e) => setDriverForm((p) => ({ ...p, password: e.target.value }))}
                      placeholder="••••••"
                      className="w-full px-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-emerald-500 outline-none text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      {t('confirmPassword')} *
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={driverForm.confirm_password}
                      onChange={(e) => setDriverForm((p) => ({ ...p, confirm_password: e.target.value }))}
                      placeholder="••••••"
                      className="w-full px-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-emerald-500 outline-none text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    {t('address')} *
                  </label>
                  <input
                    required
                    value={driverForm.address}
                    onChange={(e) => setDriverForm((p) => ({ ...p, address: e.target.value }))}
                    placeholder={t('addressPlaceholder')}
                    className="w-full px-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-emerald-500 outline-none text-sm"
                  />
                </div>

                <FileUploadBox
                  label={t('profilePhoto')}
                  accept="image/*"
                  file={files.profile_photo}
                  onChange={(f) => setFiles((p) => ({ ...p, profile_photo: f }))}
                  hint={t('uploadTap')}
                  changeLabel={t('changeFile')}
                />
              </div>
            )}

            {/* STEP B: Driving License Information */}
            {step === 2 && (
              <div className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      {t('licenseType')} *
                    </label>
                    <select
                      value={driverForm.license_type}
                      onChange={(e) => setDriverForm((p) => ({ ...p, license_type: e.target.value }))}
                      className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-emerald-500 outline-none text-sm"
                    >
                      {LICENSE_TYPES.map((lt) => (
                        <option key={lt.value} value={lt.value}>
                          {lt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      {t('licenseNumberReq')} *
                    </label>
                    <input
                      required
                      value={driverForm.license_number}
                      onChange={(e) => setDriverForm((p) => ({ ...p, license_number: e.target.value }))}
                      placeholder="e.g. BGO-123456"
                      className="w-full px-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-emerald-500 outline-none text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      {t('issueDate')}
                    </label>
                    <input
                      type="date"
                      value={driverForm.license_issue_date}
                      onChange={(e) => setDriverForm((p) => ({ ...p, license_issue_date: e.target.value }))}
                      className="w-full px-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-emerald-500 outline-none text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      {t('expiryDate')}
                    </label>
                    <input
                      type="date"
                      value={driverForm.license_expiry_date}
                      onChange={(e) => setDriverForm((p) => ({ ...p, license_expiry_date: e.target.value }))}
                      className="w-full px-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-emerald-500 outline-none text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <FileUploadBox
                    label={t('licenseFrontPhoto')}
                    accept="image/*"
                    file={files.license_front_photo}
                    onChange={(f) => setFiles((p) => ({ ...p, license_front_photo: f }))}
                    hint={t('uploadTap')}
                    changeLabel={t('changeFile')}
                  />
                  <FileUploadBox
                    label={t('licenseBackPhoto')}
                    accept="image/*"
                    file={files.license_back_photo}
                    onChange={(f) => setFiles((p) => ({ ...p, license_back_photo: f }))}
                    hint={t('uploadTap')}
                    changeLabel={t('changeFile')}
                  />
                </div>
              </div>
            )}

            {/* STEP C: Vehicle Information */}
            {step === 3 && (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    {t('vehicleType')} *
                  </label>
                  <p className="text-[11px] text-slate-400 mb-2">
                    {driverForm.license_type} — {t('licenseRuleHint')}
                  </p>
                  <div className="grid grid-cols-3 gap-2.5">
                    {vehicleTypes.map((vt) => {
                      const isAllowed = allowedCodes.includes(vt.code);
                      const active = isAllowed && String(vt.id) === String(driverForm.vehicle_type_id);
                      return (
                        <button
                          key={vt.id}
                          type="button"
                          disabled={!isAllowed}
                          onClick={() => {
                            if (isAllowed) {
                              setError('');
                              setDriverForm((p) => ({ ...p, vehicle_type_id: String(vt.id) }));
                            }
                          }}
                          className={`p-3 rounded-2xl border text-center transition ${
                            !isAllowed
                              ? 'border-slate-100 bg-slate-50 opacity-45 cursor-not-allowed'
                              : active
                              ? 'border-emerald-500 bg-emerald-50/70 shadow-sm'
                              : 'border-slate-200 hover:border-slate-300 bg-white'
                          }`}
                        >
                          <div className="text-2xl">{VEHICLE_ICONS[vt.code] || '🚗'}</div>
                          <p className="text-xs font-bold text-slate-800 mt-1 truncate">{vt.name}</p>
                          {!isAllowed && (
                            <p className="text-[10px] font-semibold text-rose-500 mt-0.5 leading-tight">
                              🔒 {t('licenseLocked')}
                            </p>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      {t('vehicleModel')} *
                    </label>
                    <input
                      required
                      value={driverForm.vehicle_model}
                      onChange={(e) => setDriverForm((p) => ({ ...p, vehicle_model: e.target.value }))}
                      placeholder={t('vehicleModelPlaceholder')}
                      className="w-full px-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-emerald-500 outline-none text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      {t('vehiclePlateNumber')} *
                    </label>
                    <input
                      required
                      value={driverForm.plate_number}
                      onChange={(e) => setDriverForm((p) => ({ ...p, plate_number: e.target.value }))}
                      placeholder="e.g. BGO-4K-5521"
                      className="w-full px-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-emerald-500 outline-none text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <FileUploadBox
                    label={t('vehicleRegDoc')}
                    accept="image/*,.pdf"
                    file={files.vehicle_registration_doc}
                    onChange={(f) => setFiles((p) => ({ ...p, vehicle_registration_doc: f }))}
                    hint={t('uploadDocTap')}
                    changeLabel={t('changeFile')}
                  />
                  <FileUploadBox
                    label={t('vehiclePhoto')}
                    accept="image/*"
                    file={files.vehicle_photo}
                    onChange={(f) => setFiles((p) => ({ ...p, vehicle_photo: f }))}
                    hint={t('uploadTap')}
                    changeLabel={t('changeFile')}
                  />
                </div>
              </div>
            )}

            {/* Wizard Navigation Buttons */}
            <div className="flex items-center justify-between gap-3 pt-2">
              {step > 1 ? (
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setStep((s) => s - 1);
                  }}
                  className="inline-flex items-center gap-1.5 px-5 py-3 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition"
                >
                  <ArrowLeft className="w-4 h-4" />
                  {t('prevStep')}
                </button>
              ) : (
                <div />
              )}

              {step < 3 ? (
                <button
                  type="button"
                  onClick={handleNext}
                  className="inline-flex items-center gap-1.5 px-6 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm transition"
                >
                  {t('nextStep')}
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold text-xs shadow-sm transition"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  {submitting ? t('creating') : t('completeReg')}
                </button>
              )}
            </div>
          </form>
        )}

        <p className="mt-6 text-center text-xs text-slate-500">
          {t('haveAccount')}{' '}
          <Link to="/login" className="font-bold text-emerald-600 hover:text-emerald-700">
            {t('signIn')}
          </Link>
        </p>
      </div>
    </div>
  );
}
