import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  Car,
  CheckCircle2,
  Copy,
  ExternalLink,
  Heart,
  History,
  Home,
  Loader2,
  LocateFixed,
  MapPin,
  Navigation,
  Phone,
  RefreshCw,
  Search,
  Share2,
  Sparkles,
  Star,
  User,
  UserCheck,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import api, { getErrorMessage } from '../../api/client';
import { useLanguage } from '../../context/LanguageContext';
import { useNotifications } from '../../context/NotificationContext';
import TaungooMap from '../../components/TaungooMap';
import StatusBadge from '../../components/StatusBadge';
import BookingTimeline from '../../components/BookingTimeline';
import {
  TAUNGOO_LANDMARKS,
  VEHICLE_ICONS,
  formatDateTime,
  formatMMK,
  reverseGeocode,
} from '../../utils/taungoo';

const API_ORIGIN = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api').replace(/\/api\/?$/, '');
const OFFLINE_DIRECTORY_KEY = 'gotaungoo_offline_driver_directory';

function readCachedDirectory() {
  try {
    const raw = localStorage.getItem(OFFLINE_DIRECTORY_KEY);
    if (!raw) return { categories: [], syncedAt: null };
    const parsed = JSON.parse(raw);
    return {
      categories: Array.isArray(parsed.categories) ? parsed.categories : [],
      syncedAt: parsed.syncedAt || null,
    };
  } catch {
    return { categories: [], syncedAt: null };
  }
}

export default function CustomerDashboard() {
  const { lang, t } = useLanguage();
  const { lastEvent } = useNotifications();
  const [isOffline, setIsOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [activeTab, setActiveTab] = useState(() =>
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'book'
  ); // 'book' | 'order' | 'offline' | 'history'
  const [bookStep, setBookStep] = useState(1); // 1 = Route (Pickup/Dropoff), 2 = Ride & Confirm

  const cachedInit = readCachedDirectory();
  const [driverDirectory, setDriverDirectory] = useState(cachedInit.categories);
  const [directorySyncedAt, setDirectorySyncedAt] = useState(cachedInit.syncedAt);
  const [offlineCategoryFilter, setOfflineCategoryFilter] = useState('all');
  const [offlineSearch, setOfflineSearch] = useState('');

  const [vehicleTypes, setVehicleTypes] = useState([]);
  const [selectedVehicleTypeId, setSelectedVehicleTypeId] = useState(null);
  const [bookingMode, setBookingMode] = useState('smart');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [requireCustomerConfirmation, setRequireCustomerConfirmation] = useState(true);
  const [passengerCount, setPassengerCount] = useState(1);
  const [notes, setNotes] = useState('');
  const [scheduleMode, setScheduleMode] = useState('now');
  const [scheduledDate, setScheduledDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [scheduledTime, setScheduledTime] = useState(() => {
    const d = new Date(Date.now() + 30 * 60000);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  });

  const [pickup, setPickup] = useState({
    address: TAUNGOO_LANDMARKS[0].name,
    lat: TAUNGOO_LANDMARKS[0].lat,
    lng: TAUNGOO_LANDMARKS[0].lng,
  });
  const [destination, setDestination] = useState({
    address: TAUNGOO_LANDMARKS[3].name,
    lat: TAUNGOO_LANDMARKS[3].lat,
    lng: TAUNGOO_LANDMARKS[3].lng,
  });
  const [pinMode, setPinMode] = useState('pickup');

  const [availableDrivers, setAvailableDrivers] = useState([]);
  const [favoriteDrivers, setFavoriteDrivers] = useState([]);
  const [selectedDriverId, setSelectedDriverId] = useState(null);
  const [previewDriver, setPreviewDriver] = useState(null);
  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const [fareEstimate, setFareEstimate] = useState(null);
  const [bookings, setBookings] = useState([]);

  const [loadingInit, setLoadingInit] = useState(true);
  const [loadingDrivers, setLoadingDrivers] = useState(false);
  const [locatingGps, setLocatingGps] = useState(false);
  const [gpsActive, setGpsActive] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmingStatus, setConfirmingStatus] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [reviewBookingId, setReviewBookingId] = useState(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  const loadFavorites = useCallback(async () => {
    try {
      const { data } = await api.get('/customer/favorites');
      setFavoriteDrivers(data);
    } catch {
      // silent
    }
  }, []);

  const toggleFavoriteDriver = async (driverId) => {
    const already = favoriteDrivers.some((f) => f.driver_id === driverId);
    try {
      if (already) {
        await api.delete(`/customer/favorites/${driverId}`);
      } else {
        await api.post(`/customer/favorites/${driverId}`);
      }
      await loadFavorites();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const handleShareTrip = async (booking) => {
    const trackUrl = booking.share_token
      ? `${window.location.origin}/track/${booking.share_token}`
      : window.location.href;
    const driverLine = booking.driver
      ? `${booking.driver.full_name} (${booking.driver.phone}) · ${booking.driver.vehicle?.plate_number || ''}`
      : t('waitingDriver');
    const shareText = [
      `🚕 GoTaungoo Live Ride (${booking.id})`,
      `From: ${booking.pickup_address}`,
      `To: ${booking.destination_address}`,
      `Driver: ${driverLine}`,
      `Fare: ${formatMMK(booking.final_fare || booking.estimated_fare)}`,
      `Live Track: ${trackUrl}`,
    ].join('\n');

    if (navigator.share) {
      try {
        await navigator.share({
          title: `GoTaungoo Ride ${booking.id}`,
          text: shareText,
          url: trackUrl,
        });
        return;
      } catch {
        // user cancelled or unsupported, fall back to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(shareText);
      setSuccessMsg(t('tripSharedCopied'));
    } catch {
      setSuccessMsg(trackUrl);
    }
  };

  const loadBookings = useCallback(async () => {
    try {
      const { data } = await api.get('/bookings/my');
      setBookings(data);
    } catch {
      // silent background refresh
    }
  }, []);

  const loadDrivers = useCallback(async (vtId, pLat, pLng) => {
    if (!vtId) return;
    setLoadingDrivers(true);
    try {
      const { data } = await api.get('/customer/available-drivers', {
        params: { vehicle_type_id: vtId, pickup_lat: pLat, pickup_lng: pLng },
      });
      setAvailableDrivers(data);
      setSelectedDriverId((prev) =>
        data.some((d) => d.driver_id === prev) ? prev : data[0]?.driver_id || null
      );
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoadingDrivers(false);
    }
  }, []);

  const loadEstimate = useCallback(async (vtId, p, d) => {
    if (!vtId || !p || !d) return;
    try {
      const { data } = await api.get('/customer/estimate-fare', {
        params: {
          vehicle_type_id: vtId,
          pickup_lat: p.lat,
          pickup_lng: p.lng,
          destination_lat: d.lat,
          destination_lng: d.lng,
        },
      });
      setFareEstimate(data);
    } catch {
      setFareEstimate(null);
    }
  }, []);

  const detectUserGps = useCallback(
    (silent = false) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        if (!silent) setError(t('gpsUnavailable'));
        return;
      }
      setLocatingGps(true);
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const lat = Number(pos.coords.latitude.toFixed(5));
          const lng = Number(pos.coords.longitude.toFixed(5));
          setPickup({
            address: `${t('myCurrentLocation')} (${lat}, ${lng})`,
            lat,
            lng,
          });
          setGpsActive(true);
          setLocatingGps(false);
          const placeName = await reverseGeocode(lat, lng, t('myCurrentLocation'));
          setPickup((prev) =>
            prev.lat === lat && prev.lng === lng ? { ...prev, address: placeName } : prev
          );
        },
        () => {
          setLocatingGps(false);
          if (!silent) setError(t('gpsUnavailable'));
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 }
      );
    },
    [t]
  );

  const loadDriverDirectory = useCallback(async () => {
    try {
      const { data } = await api.get('/customer/driver-directory');
      if (Array.isArray(data)) {
        const syncedAt = new Date().toISOString();
        setDriverDirectory(data);
        setDirectorySyncedAt(syncedAt);
        try {
          localStorage.setItem(
            OFFLINE_DIRECTORY_KEY,
            JSON.stringify({ categories: data, syncedAt })
          );
        } catch {
          // storage quota ignore
        }
      }
    } catch {
      const cached = readCachedDirectory();
      if (cached.categories.length > 0) {
        setDriverDirectory(cached.categories);
        setDirectorySyncedAt(cached.syncedAt);
      }
    }
  }, []);

  const handleTriggerSos = async (booking) => {
    try {
      await api.post('/safety/alerts', {
        booking_id: booking.id,
        alert_type: 'manual_sos',
        severity: 'critical',
        latitude: booking.pickup_lat,
        longitude: booking.pickup_lng,
      });
      setSuccessMsg('🚨 Emergency SOS sent to GoTaungoo Admin & live family tracking!');
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const handleConfirmStatus = async (bookingId) => {
    if (confirmingStatus) return;
    setConfirmingStatus(true);
    setError('');
    try {
      const { data } = await api.post(`/bookings/${bookingId}/confirm-status`);
      setBookings((prev) => prev.map((b) => (b.id === data.id ? data : b)));
      setSuccessMsg(t('statusConfirmedSuccess'));
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setConfirmingStatus(false);
    }
  };

  const handleCopyPhone = async (phone) => {
    try {
      await navigator.clipboard.writeText(phone);
      setSuccessMsg(`${t('numberCopied')} (${phone})`);
    } catch {
      setSuccessMsg(phone);
    }
  };

  useEffect(() => {
    const onOffline = () => {
      setIsOffline(true);
      setActiveTab('offline');
    };
    const onOnline = () => {
      setIsOffline(false);
      loadDriverDirectory();
    };
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, [loadDriverDirectory]);

  useEffect(() => {
    const init = async () => {
      setLoadingInit(true);
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setIsOffline(true);
        setActiveTab('offline');
        setLoadingInit(false);
        return;
      }
      try {
        const [vtRes, bRes, favRes] = await Promise.all([
          api.get('/customer/vehicle-types'),
          api.get('/bookings/my'),
          api.get('/customer/favorites').catch(() => ({ data: [] })),
        ]);
        setVehicleTypes(vtRes.data);
        if (vtRes.data.length > 0) setSelectedVehicleTypeId(vtRes.data[0].id);
        setBookings(bRes.data);
        setFavoriteDrivers(favRes.data || []);
        loadDriverDirectory();
      } catch (err) {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          setIsOffline(true);
          setActiveTab('offline');
        } else {
          setError(getErrorMessage(err));
        }
      } finally {
        setLoadingInit(false);
      }
    };
    init();
    // Automatically take user's real GPS location on startup
    detectUserGps(true);
  }, []);

  const selectedVehicleType = vehicleTypes.find((vt) => vt.id === selectedVehicleTypeId) || null;
  const maxPassengers = selectedVehicleType?.capacity || 1;

  useEffect(() => {
    if (passengerCount > maxPassengers) {
      setPassengerCount(maxPassengers);
    }
  }, [maxPassengers, passengerCount]);

  useEffect(() => {
    if (selectedVehicleTypeId) {
      loadDrivers(selectedVehicleTypeId, pickup.lat, pickup.lng);
      loadEstimate(selectedVehicleTypeId, pickup, destination);
    }
  }, [selectedVehicleTypeId, pickup, destination, loadDrivers, loadEstimate]);

  useEffect(() => {
    const timer = setInterval(() => loadBookings(), 4000);
    return () => clearInterval(timer);
  }, [loadBookings]);

  useEffect(() => {
    if (!lastEvent) return;
    if (lastEvent.type === 'status_confirmation_requested' && lastEvent.data?.booking_id) {
      const { booking_id, requested_status } = lastEvent.data;
      setBookings((prev) =>
        prev.map((b) =>
          b.id === booking_id ? { ...b, pending_confirmation_status: requested_status } : b
        )
      );
      setSelectedOrderId(booking_id);
      setActiveTab('order');
    }
    loadBookings();
    if (selectedVehicleTypeId) {
      loadDrivers(selectedVehicleTypeId, pickup.lat, pickup.lng);
    }
  }, [lastEvent, loadBookings, loadDrivers, selectedVehicleTypeId, pickup.lat, pickup.lng]);

  const openBookings = bookings.filter((b) =>
    ['pending', 'accepted', 'driver_arrived', 'in_progress'].includes(b.status)
  );
  const activeBooking =
    openBookings.find((b) => b.id === selectedOrderId) || openBookings[0] || null;

  const isSameLocation =
    pickup.address.trim().toLowerCase() === destination.address.trim().toLowerCase() ||
    (Math.abs(pickup.lat - destination.lat) < 0.0004 &&
      Math.abs(pickup.lng - destination.lng) < 0.0004);

  const handleMapClick = async ({ lat, lng }) => {
    const mode = pinMode;
    if (mode === 'pickup') {
      setPickup({ address: `Taungoo (${lat}, ${lng})`, lat, lng });
    } else {
      setDestination({ address: `Taungoo (${lat}, ${lng})`, lat, lng });
    }
    const placeName = await reverseGeocode(lat, lng, 'Taungoo');
    if (mode === 'pickup') {
      setPickup((prev) =>
        prev.lat === lat && prev.lng === lng ? { ...prev, address: placeName } : prev
      );
    } else {
      setDestination((prev) =>
        prev.lat === lat && prev.lng === lng ? { ...prev, address: placeName } : prev
      );
    }
  };

  const handleLandmarkSelect = (type, name) => {
    const lm = TAUNGOO_LANDMARKS.find((l) => l.name === name);
    if (!lm) return;
    if (type === 'pickup') setPickup({ address: lm.name, lat: lm.lat, lng: lm.lng });
    else setDestination({ address: lm.name, lat: lm.lat, lng: lm.lng });
  };

  const handleCreateBooking = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    if (!selectedVehicleTypeId) return;
    if (isSameLocation) {
      setError(t('sameLocationErr'));
      return;
    }
    if (bookingMode === 'manual' && !selectedDriverId) return;

    setSubmitting(true);
    try {
      let scheduledAtIso = null;
      if (scheduleMode === 'later') {
        if (!scheduledDate || !scheduledTime) {
          setError(t('fillRequired'));
          setSubmitting(false);
          return;
        }
        scheduledAtIso = new Date(`${scheduledDate}T${scheduledTime}`).toISOString();
      }

      const basePayload = {
        vehicle_type_id: selectedVehicleTypeId,
        pickup_address: pickup.address,
        pickup_lat: pickup.lat,
        pickup_lng: pickup.lng,
        destination_address: destination.address,
        destination_lat: destination.lat,
        destination_lng: destination.lng,
        payment_method: paymentMethod,
        passenger_count: passengerCount,
        scheduled_at: scheduledAtIso,
        require_customer_confirmation: requireCustomerConfirmation,
        notes: notes.trim() || null,
      };
      const endpoint = bookingMode === 'smart' ? '/bookings/smart' : '/bookings/manual';
      const payload =
        bookingMode === 'manual' ? { ...basePayload, driver_id: selectedDriverId } : basePayload;

      const { data: created } = await api.post(endpoint, payload);
      if (scheduledAtIso) {
        setSuccessMsg(`${t('scheduleSuccess')} (${formatDateTime(scheduledAtIso)})`);
      } else {
        setSuccessMsg(bookingMode === 'smart' ? t('smartSuccess') : t('manualSuccess'));
      }
      setNotes('');
      setBookStep(1);
      if (created?.id) setSelectedOrderId(created.id);
      setActiveTab('order');
      await Promise.all([loadBookings(), loadDrivers(selectedVehicleTypeId, pickup.lat, pickup.lng)]);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelBooking = async (bookingId) => {
    setError('');
    try {
      await api.post(`/bookings/${bookingId}/cancel`);
      setSuccessMsg(t('bookingCancelled'));
      await Promise.all([loadBookings(), loadDrivers(selectedVehicleTypeId, pickup.lat, pickup.lng)]);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const handleSubmitReview = async (e) => {
    e.preventDefault();
    if (!reviewBookingId) return;
    setSubmittingReview(true);
    try {
      await api.post(`/bookings/${reviewBookingId}/review`, {
        rating: reviewRating,
        comment: reviewComment.trim() || null,
      });
      setSuccessMsg(t('reviewThanks'));
      setReviewBookingId(null);
      setReviewComment('');
      setReviewRating(5);
      await loadBookings();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmittingReview(false);
    }
  };

  if (loadingInit) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <Loader2 className="w-7 h-7 animate-spin text-emerald-600" />
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-5 pb-24 md:pb-8 space-y-5">
      {/* Header (Desktop Tabs hidden on mobile since mobile uses App Bottom Bar) */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">
            {activeTab === 'order'
              ? t('liveOrderTitle')
              : activeTab === 'offline'
              ? t('offlineCallTitle')
              : activeTab === 'history'
              ? t('myBookings')
              : t('bookRideTitle')}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            {activeTab === 'order'
              ? t('liveOrderSub')
              : activeTab === 'offline'
              ? t('offlineCallSub')
              : t('bookRideSub')}
          </p>
        </div>

        <div className="hidden md:inline-flex gap-1 bg-slate-100 p-1 rounded-full self-start">
          <button
            onClick={() => setActiveTab('book')}
            className={`px-4 py-2 rounded-full text-xs font-bold transition ${
              activeTab === 'book' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-500'
            }`}
          >
            {t('tabBook')}
          </button>
          <button
            onClick={() => setActiveTab('order')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold transition ${
              activeTab === 'order' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-500'
            }`}
          >
            {openBookings.length > 0 && (
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            )}
            {t('tabActiveOrder')} {openBookings.length > 0 ? `(${openBookings.length})` : ''}
          </button>
          <button
            onClick={() => setActiveTab('offline')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold transition ${
              activeTab === 'offline'
                ? 'bg-white text-emerald-700 shadow-sm'
                : isOffline
                ? 'bg-amber-100 text-amber-800'
                : 'text-slate-500'
            }`}
          >
            <Phone className="w-3.5 h-3.5" />
            {t('tabOfflineCall')}
          </button>
          <button
            onClick={() => setActiveTab('history')}
            className={`px-4 py-2 rounded-full text-xs font-bold transition ${
              activeTab === 'history' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-500'
            }`}
          >
            {t('tabHistory')} ({bookings.length})
          </button>
        </div>
      </div>

      {/* Offline Mode Alert Banner */}
      {isOffline && (
        <div className="px-4 py-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <div className="flex items-start gap-2.5">
            <WifiOff className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-extrabold">{t('offlineBannerTitle')}</p>
              <p className="text-[11px] text-amber-800 mt-0.5">{t('offlineBannerSub')}</p>
            </div>
          </div>
          {activeTab !== 'offline' && (
            <button
              type="button"
              onClick={() => setActiveTab('offline')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shrink-0 self-start sm:self-auto"
            >
              <Phone className="w-3.5 h-3.5" />
              {t('openOfflineCall')}
            </button>
          )}
        </div>
      )}

      {/* Toast Banners */}
      {error && (
        <div className="px-4 py-3 rounded-2xl bg-rose-50 text-rose-700 text-xs font-semibold flex items-center justify-between">
          <span>{error}</span>
          <button onClick={() => setError('')}><X className="w-4 h-4" /></button>
        </div>
      )}
      {successMsg && (
        <div className="px-4 py-3 rounded-2xl bg-emerald-50 text-emerald-800 text-xs font-semibold flex items-center justify-between">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            {successMsg}
          </span>
          <button onClick={() => setSuccessMsg('')}><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* TAB: OFFLINE DRIVER CALL DIRECTORY */}
      {activeTab === 'offline' ? (
        <div className="space-y-4">
          {/* Controls: Search + Category Filter Pills + Sync Badge */}
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 justify-between">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={offlineSearch}
                  onChange={(e) => setOfflineSearch(e.target.value)}
                  placeholder={t('searchDriverPlaceholder')}
                  className="w-full pl-9 pr-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-xs sm:text-sm outline-none focus:border-emerald-500"
                />
              </div>
              <div className="flex items-center gap-2 text-[11px] text-slate-500 shrink-0">
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold">
                  <WifiOff className="w-3.5 h-3.5" />
                  {t('savedOfflineAt')}
                  {directorySyncedAt ? ` · ${formatDateTime(directorySyncedAt)}` : ''}
                </span>
                {!isOffline && (
                  <button
                    type="button"
                    onClick={loadDriverDirectory}
                    className="p-2 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 transition"
                    title={t('refresh')}
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Category Filter Pills */}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setOfflineCategoryFilter('all')}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold border transition ${
                  offlineCategoryFilter === 'all'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-emerald-300'
                }`}
              >
                {t('allCategories')} (
                {driverDirectory.reduce((sum, cat) => sum + (cat.drivers?.length || 0), 0)})
              </button>
              {driverDirectory.map((cat) => (
                <button
                  key={cat.vehicle_type_id}
                  type="button"
                  onClick={() => setOfflineCategoryFilter(String(cat.vehicle_type_id))}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-bold border transition ${
                    offlineCategoryFilter === String(cat.vehicle_type_id)
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-emerald-300'
                  }`}
                >
                  {VEHICLE_ICONS[cat.vehicle_type_code] || '🚗'} {cat.vehicle_type_name} (
                  {cat.drivers?.length || 0})
                </button>
              ))}
            </div>
          </div>

          {driverDirectory.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center space-y-2">
              <WifiOff className="w-9 h-9 text-slate-300 mx-auto" />
              <p className="text-sm font-bold text-slate-700">{t('noOfflineDrivers')}</p>
            </div>
          ) : (
            <div className="space-y-4">
              {driverDirectory
                .filter(
                  (cat) =>
                    offlineCategoryFilter === 'all' ||
                    String(cat.vehicle_type_id) === offlineCategoryFilter
                )
                .map((cat) => {
                  const q = offlineSearch.trim().toLowerCase();
                  const filteredDrivers = (cat.drivers || []).filter(
                    (d) =>
                      !q ||
                      d.full_name.toLowerCase().includes(q) ||
                      (d.phone || '').toLowerCase().includes(q) ||
                      (d.plate_number || '').toLowerCase().includes(q) ||
                      (d.vehicle_model || '').toLowerCase().includes(q)
                  );
                  return (
                    <div
                      key={cat.vehicle_type_id}
                      className="bg-white rounded-3xl border border-slate-200 shadow-sm p-4 sm:p-5 space-y-3"
                    >
                      <div className="flex items-center justify-between flex-wrap gap-2 border-b border-slate-100 pb-3">
                        <div className="flex items-center gap-2">
                          <span className="text-xl">
                            {VEHICLE_ICONS[cat.vehicle_type_code] || '🚗'}
                          </span>
                          <div>
                            <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                              {cat.vehicle_type_name}
                            </h3>
                            <p className="text-[11px] text-slate-500">
                              {formatMMK(cat.base_fare)} + {formatMMK(cat.per_km_rate)}/km ·{' '}
                              {cat.capacity} {t('passengersUnit')}
                            </p>
                          </div>
                        </div>
                        <span className="px-3 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-bold">
                          {filteredDrivers.length}
                        </span>
                      </div>

                      {filteredDrivers.length === 0 ? (
                        <p className="text-xs text-slate-400 py-3 text-center">{t('noDrivers')}</p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                          {filteredDrivers.map((drv) => (
                            <div
                              key={drv.driver_id}
                              className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 flex flex-col justify-between gap-3"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <p className="text-sm font-extrabold text-slate-900 truncate">
                                      {drv.full_name}
                                    </p>
                                    {drv.is_online && (
                                      <span
                                        className="w-2 h-2 rounded-full bg-emerald-500 shrink-0"
                                        title="Online"
                                      />
                                    )}
                                  </div>
                                  <p className="text-xs font-bold text-emerald-700 mt-0.5">
                                    📞 {drv.phone}
                                  </p>
                                  <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                                    {drv.vehicle_model} ·{' '}
                                    <span className="font-bold text-slate-700">
                                      {drv.plate_number}
                                    </span>
                                  </p>
                                </div>
                                <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 text-[11px] font-bold shrink-0">
                                  ★ {drv.rating_avg}
                                </span>
                              </div>

                              <div className="flex items-center gap-2">
                                <a
                                  href={`tel:${drv.phone}`}
                                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition shadow-sm"
                                >
                                  <Phone className="w-3.5 h-3.5" />
                                  {t('callDriver')}
                                </a>
                                <button
                                  type="button"
                                  onClick={() => handleCopyPhone(drv.phone)}
                                  className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold transition"
                                >
                                  <Copy className="w-3.5 h-3.5" />
                                  {t('copyNumber')}
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      ) : activeTab === 'order' ? (
        activeBooking ? (
          <div className="space-y-4">
            {openBookings.length > 1 && (
              <div className="flex flex-wrap gap-2">
                {openBookings.map((ob) => (
                  <button
                    key={ob.id}
                    type="button"
                    onClick={() => setSelectedOrderId(ob.id)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-bold border transition ${
                      ob.id === activeBooking.id
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-emerald-300'
                    }`}
                  >
                    {ob.id} · {ob.scheduled_at ? formatDateTime(ob.scheduled_at) : t('rideNow')}
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-5 bg-white rounded-3xl border border-emerald-200 shadow-sm p-5 space-y-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs font-extrabold text-emerald-700">
                      {t('activeRide')} {activeBooking.id}
                    </span>
                    <StatusBadge status={activeBooking.status} />
                    <StatusBadge status={activeBooking.booking_mode} />
                  </div>
                  <span className="text-base font-extrabold text-emerald-600">
                    {formatMMK(activeBooking.estimated_fare)}
                  </span>
                </div>

                <BookingTimeline status={activeBooking.status} />

                {['accepted', 'driver_arrived', 'in_progress'].includes(activeBooking.status) && (
                  <button
                    type="button"
                    onClick={() => handleTriggerSos(activeBooking)}
                    className="w-full py-2.5 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold shadow-sm transition"
                  >
                    🚨 Emergency SOS / Accident Alert
                  </button>
                )}

                {activeBooking.pending_confirmation_status && (
                  <div className="rounded-2xl bg-amber-50 border-2 border-amber-300 p-4 space-y-3">
                    <div className="flex items-start gap-2.5">
                      <CheckCircle2 className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        <p className="text-xs font-extrabold text-amber-900">
                          {t('confirmDriverStepTitle')}
                        </p>
                        <p className="text-[11px] text-amber-800 mt-0.5">
                          {t('confirmDriverStepSub')}:{' '}
                          <strong>{t(`status_${activeBooking.pending_confirmation_status}`)}</strong>
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={confirmingStatus}
                      onClick={() => handleConfirmStatus(activeBooking.id)}
                      className="w-full py-2.5 rounded-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-extrabold shadow-sm transition"
                    >
                      {confirmingStatus
                        ? t('bookingSending')
                        : `✓ ${t('confirmStepBtn')} (${t(`status_${activeBooking.pending_confirmation_status}`)})`}
                    </button>
                  </div>
                )}

                {activeBooking.scheduled_at && (
                  <div className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl bg-indigo-50 text-indigo-700 text-xs font-bold">
                    <CalendarClock className="w-4 h-4" />
                    {t('scheduledFor')}: {formatDateTime(activeBooking.scheduled_at)}
                  </div>
                )}

                <div className="rounded-2xl bg-slate-50 p-4 space-y-2.5 text-xs">
                  <p className="text-[11px] font-bold uppercase text-slate-400">{t('routeDetails')}</p>
                  <div className="flex items-start gap-2">
                    <MapPin className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-[11px] text-slate-400">{t('pickup')}</p>
                      <p className="font-bold text-slate-900">{activeBooking.pickup_address}</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-2">
                    <Navigation className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-[11px] text-slate-400">{t('destination')}</p>
                      <p className="font-bold text-slate-900">{activeBooking.destination_address}</p>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-slate-200/70 flex items-center justify-between text-slate-500">
                    <span>
                      {activeBooking.vehicle_type?.name} · {activeBooking.passenger_count || 1}{' '}
                      {t('personsUnit')}
                    </span>
                    <span>
                      {activeBooking.distance_km} km
                      {activeBooking.estimated_trip_min
                        ? ` (~${activeBooking.estimated_trip_min} ${t('tripTimeLabel')})`
                        : ''}
                    </span>
                    <span className="uppercase font-semibold">
                      {activeBooking.payment?.payment_method || 'cash'}
                    </span>
                  </div>
                </div>

                {activeBooking.driver ? (
                  <div className="rounded-2xl border border-slate-200 p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <p className="text-[11px] font-bold uppercase text-slate-400">{t('driverAssigned')}</p>
                      <button
                        type="button"
                        onClick={() => toggleFavoriteDriver(activeBooking.driver.driver_id)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold transition ${
                          favoriteDrivers.some((f) => f.driver_id === activeBooking.driver.driver_id)
                            ? 'bg-rose-50 text-rose-600'
                            : 'bg-slate-100 text-slate-500 hover:text-rose-600'
                        }`}
                      >
                        <Heart
                          className={`w-3.5 h-3.5 ${
                            favoriteDrivers.some((f) => f.driver_id === activeBooking.driver.driver_id)
                              ? 'fill-rose-500 text-rose-500'
                              : ''
                          }`}
                        />
                        {favoriteDrivers.some((f) => f.driver_id === activeBooking.driver.driver_id)
                          ? t('savedFavorite')
                          : t('saveFavorite')}
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {activeBooking.driver.profile_photo_url ? (
                          <img
                            src={`${API_ORIGIN}${activeBooking.driver.profile_photo_url}`}
                            alt={activeBooking.driver.full_name}
                            className="w-12 h-12 rounded-full object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-700 font-extrabold text-sm flex items-center justify-center shrink-0">
                            {activeBooking.driver.full_name?.charAt(0)?.toUpperCase() || 'D'}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-extrabold text-slate-900 truncate">
                            {activeBooking.driver.full_name}
                          </p>
                          <p className="text-xs text-slate-500">
                            {activeBooking.driver.phone} · {activeBooking.driver.total_trips} {t('trips')}
                          </p>
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 text-xs font-bold shrink-0">
                        <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                        {activeBooking.driver.rating_avg}
                      </span>
                    </div>

                    {activeBooking.driver.vehicle && (
                      <div className="rounded-xl bg-slate-50 p-2.5 flex items-center gap-3 text-xs">
                        {activeBooking.driver.vehicle.vehicle_photo_url ? (
                          <img
                            src={`${API_ORIGIN}${activeBooking.driver.vehicle.vehicle_photo_url}`}
                            alt={activeBooking.driver.vehicle.model}
                            className="w-12 h-12 rounded-xl object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <span className="text-2xl shrink-0">
                            {VEHICLE_ICONS[activeBooking.driver.vehicle.vehicle_type?.code] || '🚗'}
                          </span>
                        )}
                        <div className="min-w-0">
                          <p className="font-bold text-slate-800 truncate">
                            {activeBooking.driver.vehicle.brand} {activeBooking.driver.vehicle.model}
                            {activeBooking.driver.vehicle.color
                              ? ` (${activeBooking.driver.vehicle.color})`
                              : ''}
                          </p>
                          <p className="text-emerald-700 font-bold">
                            {activeBooking.driver.vehicle.plate_number}
                          </p>
                        </div>
                      </div>
                    )}

                    {activeBooking.driver_distance_to_pickup_km !== null &&
                      activeBooking.driver_distance_to_pickup_km !== undefined && (
                        <p className="text-xs font-bold text-sky-700 bg-sky-50 px-3 py-1.5 rounded-full inline-block">
                          📍 {activeBooking.driver_distance_to_pickup_km} km · {t('arrivingIn')} ~
                          {activeBooking.driver_eta_min || 3} {t('etaShort')}
                        </p>
                      )}
                  </div>
                ) : (
                  <div className="flex items-center gap-2.5 text-xs text-amber-800 bg-amber-50 px-4 py-3.5 rounded-2xl font-semibold">
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    {t('waitingDriver')}
                  </div>
                )}

                {/* Share Live Trip to Family / Friends */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleShareTrip(activeBooking)}
                    className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-2xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold transition"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    {t('shareTripBtn')}
                  </button>
                  {activeBooking.share_token && (
                    <a
                      href={`/track/${activeBooking.share_token}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      {t('openTrackLink')}
                    </a>
                  )}
                </div>

                {['pending', 'accepted', 'driver_arrived'].includes(activeBooking.status) && (
                  <button
                    onClick={() => handleCancelBooking(activeBooking.id)}
                    className="w-full py-3 rounded-2xl text-xs font-bold text-rose-600 bg-rose-50 hover:bg-rose-100 transition"
                  >
                    {t('cancel')}
                  </button>
                )}
              </div>

              <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200/80 shadow-sm p-3">
                <TaungooMap
                  pickup={{
                    address: activeBooking.pickup_address,
                    lat: activeBooking.pickup_lat,
                    lng: activeBooking.pickup_lng,
                  }}
                  destination={{
                    address: activeBooking.destination_address,
                    lat: activeBooking.destination_lat,
                    lng: activeBooking.destination_lng,
                  }}
                  drivers={
                    activeBooking.driver &&
                    activeBooking.driver.latitude != null &&
                    activeBooking.driver.longitude != null
                      ? [
                          {
                            driver_id: activeBooking.driver.driver_id,
                            full_name: activeBooking.driver.full_name,
                            rating_avg: activeBooking.driver.rating_avg,
                            total_trips: activeBooking.driver.total_trips,
                            vehicle: activeBooking.driver.vehicle,
                            location: {
                              latitude: activeBooking.driver.latitude,
                              longitude: activeBooking.driver.longitude,
                            },
                            distance_km: activeBooking.driver_distance_to_pickup_km,
                          },
                        ]
                      : []
                  }
                  heightClass="h-[300px] lg:h-[440px]"
                />
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-12 text-center space-y-3">
            <p className="text-base font-bold text-slate-800">{t('noActiveOrder')}</p>
            <p className="text-xs text-slate-500">{t('noActiveOrderSub')}</p>
            <button
              onClick={() => setActiveTab('book')}
              className="mt-2 px-5 py-2.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition"
            >
              {t('tabBook')}
            </button>
          </div>
        )
      ) : activeTab === 'book' ? (
        /* TAB: BOOK A RIDE — Grab/Uber Style Map-First + 2-Step Compact Sheet */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Map Column: Top on Mobile (order-1), Right on Desktop (lg:order-2) */}
          <div className="order-1 lg:order-2 lg:col-span-7 space-y-4">
            <div className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-3 space-y-2">
              <div className="flex items-center justify-between px-1">
                <div className="inline-flex bg-slate-100 p-0.5 rounded-full text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setPinMode('pickup')}
                    className={`px-3 py-1 rounded-full transition ${
                      pinMode === 'pickup' ? 'bg-emerald-600 text-white' : 'text-slate-500'
                    }`}
                  >
                    {t('tapMapPickup')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPinMode('destination')}
                    className={`px-3 py-1 rounded-full transition ${
                      pinMode === 'destination' ? 'bg-rose-500 text-white' : 'text-slate-500'
                    }`}
                  >
                    {t('tapMapDropoff')}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => loadDrivers(selectedVehicleTypeId, pickup.lat, pickup.lng)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-emerald-600"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingDrivers ? 'animate-spin' : ''}`} />
                  <span className="hidden sm:inline">{t('refresh')}</span>
                </button>
              </div>

              <TaungooMap
                pickup={pickup}
                destination={destination}
                drivers={availableDrivers}
                selectedDriverId={bookingMode === 'manual' ? selectedDriverId : null}
                onSelectDriver={(id) => {
                  setBookingMode('manual');
                  setSelectedDriverId(id);
                  setBookStep(2);
                }}
                onMapClick={handleMapClick}
                heightClass="h-[240px] sm:h-[300px] lg:h-[420px]"
              />
            </div>

            {/* Desktop Nearby Drivers (Only shown when Manual Booking is active to keep UI uncluttered!) */}
            {bookingMode === 'manual' && (
              <div className="hidden lg:block bg-white rounded-3xl shadow-sm border border-slate-200/80 p-5">
                <h2 className="text-sm font-bold text-slate-800 mb-3">
                  {t('availableDrivers')} ({availableDrivers.length})
                </h2>
                {loadingDrivers ? (
                  <div className="py-6 flex justify-center text-slate-400">
                    <Loader2 className="w-5 h-5 animate-spin" />
                  </div>
                ) : availableDrivers.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-400">
                    <p className="font-semibold text-slate-600">{t('noDrivers')}</p>
                    <p className="mt-1">{t('noDriversSub')}</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-3">
                    {availableDrivers.map((drv) => {
                      const isSelected = selectedDriverId === drv.driver_id;
                      return (
                        <div
                          key={drv.driver_id}
                          onClick={() => setSelectedDriverId(drv.driver_id)}
                          className={`cursor-pointer text-left p-3.5 rounded-2xl border transition space-y-2 ${
                            isSelected
                              ? 'border-emerald-500 bg-emerald-50/60'
                              : 'border-slate-200/80 hover:border-emerald-300 bg-white'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              {drv.profile_photo_url ? (
                                <img
                                  src={`${API_ORIGIN}${drv.profile_photo_url}`}
                                  alt={drv.full_name}
                                  className="w-9 h-9 rounded-full object-cover border border-slate-200 shrink-0"
                                />
                              ) : (
                                <div className="w-9 h-9 rounded-full bg-emerald-100 text-emerald-700 font-bold text-xs flex items-center justify-center shrink-0">
                                  {drv.full_name?.charAt(0)?.toUpperCase() || 'D'}
                                </div>
                              )}
                              <div className="min-w-0">
                                <p className="font-bold text-xs text-slate-900 truncate">{drv.full_name}</p>
                                <p className="text-[11px] text-slate-500 truncate">
                                  {drv.vehicle?.brand} {drv.vehicle?.model}
                                  {drv.vehicle?.color ? ` (${drv.vehicle.color})` : ''}
                                </p>
                              </div>
                            </div>
                            <span className="inline-flex items-center gap-0.5 text-xs font-bold text-amber-600 shrink-0">
                              <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                              {drv.rating_avg}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-[11px] pt-1 border-t border-slate-100">
                            <span className="font-semibold text-emerald-700">
                              {drv.vehicle?.plate_number} ·{' '}
                              {drv.distance_km !== null ? `${drv.distance_km} km` : t('onlineLabel')}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setPreviewDriver(drv);
                              }}
                              className="text-emerald-600 hover:underline font-bold"
                            >
                              {t('viewDetails')}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Compact 2-Step Booking Sheet: Bottom on Mobile (order-2), Left on Desktop (lg:order-1) */}
          <form
            onSubmit={handleCreateBooking}
            className="order-2 lg:order-1 lg:col-span-5 bg-white rounded-3xl shadow-sm border border-slate-200/80 p-5 space-y-4"
          >
            {/* Compact 2-Step Indicator */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold">
                <span
                  className={`px-2.5 py-1 rounded-full ${
                    bookStep === 1 ? 'bg-emerald-600 text-white' : 'bg-emerald-50 text-emerald-700'
                  }`}
                >
                  1. {t('pickup')}
                </span>
                <span className="text-slate-300">→</span>
                <span
                  className={`px-2.5 py-1 rounded-full ${
                    bookStep === 2 ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  2. {t('vehicleType')}
                </span>
              </div>
              {bookStep === 2 && (
                <button
                  type="button"
                  onClick={() => setBookStep(1)}
                  className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:text-emerald-800"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  {t('editRoute')}
                </button>
              )}
            </div>

            {bookStep === 1 ? (
              /* STEP 1: Pickup & Destination ONLY (Short, fast, zero clutter!) */
              <div className="space-y-3.5">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                      {t('pickup')}
                    </label>
                    <button
                      type="button"
                      onClick={() => detectUserGps(false)}
                      disabled={locatingGps}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-full transition"
                    >
                      <LocateFixed className={`w-3 h-3 ${locatingGps ? 'animate-spin' : ''}`} />
                      {locatingGps ? t('gpsLocating') : gpsActive ? t('gpsLive') : t('useMyGps')}
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    value={pickup.address}
                    onChange={(e) => setPickup((p) => ({ ...p, address: e.target.value }))}
                    className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-emerald-500 outline-none text-sm"
                  />
                  <select
                    value={TAUNGOO_LANDMARKS.some((l) => l.name === pickup.address) ? pickup.address : ''}
                    onChange={(e) => handleLandmarkSelect('pickup', e.target.value)}
                    className="w-full px-3 py-1.5 rounded-xl bg-transparent text-xs text-slate-500 border border-slate-100"
                  >
                    <option value="">{t('chooseLandmark')}</option>
                    {TAUNGOO_LANDMARKS.map((l) => (
                      <option key={l.name} value={l.name}>{l.name}</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
                    <Navigation className="w-3.5 h-3.5 text-rose-500" />
                    {t('destination')}
                  </label>
                  <input
                    type="text"
                    required
                    value={destination.address}
                    onChange={(e) => setDestination((d) => ({ ...d, address: e.target.value }))}
                    className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-emerald-500 outline-none text-sm"
                  />
                  <select
                    value={
                      TAUNGOO_LANDMARKS.some((l) => l.name === destination.address) ? destination.address : ''
                    }
                    onChange={(e) => handleLandmarkSelect('destination', e.target.value)}
                    className="w-full px-3 py-1.5 rounded-xl bg-transparent text-xs text-slate-500 border border-slate-100"
                  >
                    <option value="">{t('chooseLandmark')}</option>
                    {TAUNGOO_LANDMARKS.map((l) => (
                      <option key={l.name} value={l.name}>{l.name}</option>
                    ))}
                  </select>
                  {isSameLocation && (
                    <p className="text-[11px] font-semibold text-rose-600 pt-0.5">
                      {t('sameLocationErr')}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  disabled={isSameLocation || !pickup.address.trim() || !destination.address.trim()}
                  onClick={() => {
                    setError('');
                    setBookStep(2);
                  }}
                  className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-sm shadow-sm transition flex items-center justify-center gap-2"
                >
                  {t('nextChooseRide')}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            ) : (
              /* STEP 2: Ride Type, Passengers, Schedule, Smart/Manual, Confirm */
              <div className="space-y-4">
                {/* Compact Route Recap */}
                <div className="px-3.5 py-2.5 rounded-2xl bg-slate-50 text-xs flex items-center justify-between gap-2">
                  <p className="font-bold text-slate-800 truncate">
                    {pickup.address} → {destination.address}
                  </p>
                  {fareEstimate && (
                    <span className="text-slate-500 shrink-0 font-semibold">
                      {fareEstimate.distance_km} km
                    </span>
                  )}
                </div>

                {/* Ride Type Cards */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-slate-500">{t('vehicleType')}</label>
                    <span className="text-[10px] text-slate-400">{t('priceFormulaHint')}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {vehicleTypes.map((vt) => {
                      const selected = vt.id === selectedVehicleTypeId;
                      return (
                        <button
                          key={vt.id}
                          type="button"
                          onClick={() => setSelectedVehicleTypeId(vt.id)}
                          className={`p-2.5 rounded-2xl border text-center transition ${
                            selected
                              ? 'border-emerald-500 bg-emerald-50/70 shadow-sm'
                              : 'border-slate-200/80 hover:border-slate-300 bg-white'
                          }`}
                        >
                          <div className="text-xl">{VEHICLE_ICONS[vt.code] || '🚗'}</div>
                          <p className="text-[11px] font-bold text-slate-800 mt-1 truncate">{vt.name}</p>
                          <p className="text-[11px] font-semibold text-slate-600">{formatMMK(vt.base_fare)}</p>
                          <p className="text-[10px] text-slate-400">+{formatMMK(vt.per_km_rate)}/km</p>
                          <p className="text-[10px] font-semibold text-emerald-700">
                            {t('maxCapacityLabel')} {vt.capacity} {t('personsUnit')}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Compact Passengers + Schedule Row */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="flex items-center justify-between px-3 py-2 rounded-2xl bg-slate-50 border border-slate-200/70">
                    <span className="text-[11px] font-bold text-slate-600 flex items-center gap-1">
                      <Users className="w-3.5 h-3.5 text-emerald-600" />
                      {passengerCount}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={passengerCount <= 1}
                        onClick={() => setPassengerCount((c) => Math.max(1, c - 1))}
                        className="w-6 h-6 rounded-full bg-white border border-slate-200 text-xs font-bold disabled:opacity-40"
                      >
                        −
                      </button>
                      <button
                        type="button"
                        disabled={passengerCount >= maxPassengers}
                        onClick={() => setPassengerCount((c) => Math.min(maxPassengers, c + 1))}
                        className="w-6 h-6 rounded-full bg-white border border-slate-200 text-xs font-bold disabled:opacity-40"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 bg-slate-100 p-0.5 rounded-2xl text-[11px] font-bold">
                    <button
                      type="button"
                      onClick={() => setScheduleMode('now')}
                      className={`py-2 rounded-xl transition ${
                        scheduleMode === 'now' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-500'
                      }`}
                    >
                      {t('rideNow')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setScheduleMode('later')}
                      className={`py-2 rounded-xl transition ${
                        scheduleMode === 'later' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-500'
                      }`}
                    >
                      {t('rideLater')}
                    </button>
                  </div>
                </div>

                {scheduleMode === 'later' && (
                  <div className="grid grid-cols-2 gap-2.5">
                    <input
                      type="date"
                      required
                      min={new Date().toISOString().slice(0, 10)}
                      value={scheduledDate}
                      onChange={(e) => setScheduledDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-2xl bg-slate-50 border border-slate-200 text-xs font-semibold"
                    />
                    <input
                      type="time"
                      required
                      value={scheduledTime}
                      onChange={(e) => setScheduledTime(e.target.value)}
                      className="w-full px-3 py-2 rounded-2xl bg-slate-50 border border-slate-200 text-xs font-semibold"
                    />
                  </div>
                )}

                {/* Trusted Family Drivers Quick Strip (1-Tap Rebook!) */}
                {favoriteDrivers.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-bold text-rose-600 flex items-center gap-1">
                      <Heart className="w-3.5 h-3.5 fill-rose-500 text-rose-500" />
                      {t('trustedDrivers')}
                    </p>
                    <div className="flex gap-2 overflow-x-auto pb-1">
                      {favoriteDrivers.map((fav) => (
                        <button
                          key={fav.driver_id}
                          type="button"
                          onClick={() => {
                            if (fav.vehicle?.vehicle_type_id) {
                              setSelectedVehicleTypeId(fav.vehicle.vehicle_type_id);
                            }
                            setBookingMode('manual');
                            setSelectedDriverId(fav.driver_id);
                          }}
                          className={`shrink-0 px-3 py-2 rounded-2xl border text-left transition flex items-center gap-2 ${
                            bookingMode === 'manual' && selectedDriverId === fav.driver_id
                              ? 'border-rose-400 bg-rose-50/70'
                              : 'border-slate-200 bg-white hover:border-rose-300'
                          }`}
                        >
                          <span className="text-xs font-extrabold text-slate-900">{fav.full_name}</span>
                          <span
                            className={`w-2 h-2 rounded-full ${
                              fav.is_online && !fav.is_busy ? 'bg-emerald-500' : 'bg-slate-300'
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Smart / Manual Toggle */}
                <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-2xl">
                  <button
                    type="button"
                    onClick={() => setBookingMode('smart')}
                    className={`py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                      bookingMode === 'smart' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-500'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {t('smartBooking')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setBookingMode('manual')}
                    className={`py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                      bookingMode === 'manual' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-500'
                    }`}
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    {t('manualBooking')}
                  </button>
                </div>

                {/* Mobile Inline Driver Picker — Only shown when Manual Booking is chosen! */}
                {bookingMode === 'manual' && (
                  <div className="lg:hidden space-y-2">
                    <p className="text-xs font-bold text-slate-700">
                      {t('availableDrivers')} ({availableDrivers.length})
                    </p>
                    {loadingDrivers ? (
                      <div className="py-4 flex justify-center text-slate-400">
                        <Loader2 className="w-4 h-4 animate-spin" />
                      </div>
                    ) : availableDrivers.length === 0 ? (
                      <p className="text-xs text-slate-400 py-3 text-center">{t('noDrivers')}</p>
                    ) : (
                      <div className="flex gap-2.5 overflow-x-auto pb-1">
                        {availableDrivers.map((drv) => {
                          const isSelected = selectedDriverId === drv.driver_id;
                          return (
                            <div
                              key={drv.driver_id}
                              onClick={() => setSelectedDriverId(drv.driver_id)}
                              className={`cursor-pointer shrink-0 w-52 text-left p-3 rounded-2xl border transition space-y-1.5 ${
                                isSelected
                                  ? 'border-emerald-500 bg-emerald-50/70'
                                  : 'border-slate-200 bg-white'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1.5">
                                <div className="flex items-center gap-2 min-w-0">
                                  {drv.profile_photo_url ? (
                                    <img
                                      src={`${API_ORIGIN}${drv.profile_photo_url}`}
                                      alt={drv.full_name}
                                      className="w-7 h-7 rounded-full object-cover shrink-0"
                                    />
                                  ) : (
                                    <div className="w-7 h-7 rounded-full bg-emerald-100 text-emerald-700 font-bold text-[10px] flex items-center justify-center shrink-0">
                                      {drv.full_name?.charAt(0)?.toUpperCase() || 'D'}
                                    </div>
                                  )}
                                  <p className="font-bold text-xs text-slate-900 truncate">{drv.full_name}</p>
                                </div>
                                <span className="text-[11px] font-bold text-amber-600 shrink-0">★ {drv.rating_avg}</span>
                              </div>
                              <p className="text-[11px] text-slate-500 truncate">
                                {drv.vehicle?.brand} {drv.vehicle?.model} · {drv.vehicle?.plate_number}
                              </p>
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="font-semibold text-emerald-600">
                                  {drv.distance_km !== null ? `${drv.distance_km} km` : t('onlineLabel')}
                                </span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setPreviewDriver(drv);
                                  }}
                                  className="text-emerald-700 font-bold underline"
                                >
                                  {t('viewDetails')}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Payment + Note */}
                {/* Trip Confirmation Mode Selector (Web Only) */}
                <div className="space-y-1.5">
                  <p className="text-[11px] font-bold text-slate-500">
                    {lang === 'my' ? 'ခရီးစဉ်အဆင့် အတည်ပြုပုံ' : 'Trip Progress Confirmation Mode'}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setRequireCustomerConfirmation(true)}
                      className={`px-3 py-2 rounded-2xl text-xs font-bold border transition ${
                        requireCustomerConfirmation
                          ? 'bg-emerald-50 border-emerald-500 text-emerald-800'
                          : 'bg-slate-50 border-slate-200 text-slate-500 hover:border-slate-300'
                      }`}
                    >
                      🛡️ {lang === 'my' ? 'နှစ်ဖက် အတည်ပြုမည်' : 'Dual Confirm (Safe)'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setRequireCustomerConfirmation(false)}
                      className={`px-3 py-2 rounded-2xl text-xs font-bold border transition ${
                        !requireCustomerConfirmation
                          ? 'bg-emerald-50 border-emerald-500 text-emerald-800'
                          : 'bg-slate-50 border-slate-200 text-slate-500 hover:border-slate-300'
                      }`}
                    >
                      ⚡ {lang === 'my' ? 'ယာဉ်မောင်း တိုက်ရိုက်' : 'Driver Direct'}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="px-3 py-2 rounded-2xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700"
                  >
                    <option value="cash">Cash</option>
                    <option value="kbzpay">KBZPay</option>
                    <option value="wavepay">WavePay</option>
                  </select>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder={t('notePlaceholder')}
                    className="px-3 py-2 rounded-2xl bg-slate-50 border border-slate-200 text-xs"
                  />
                </div>

                {/* Fare Breakdown + Submit CTA */}
                {fareEstimate && (
                  <div className="px-4 py-2.5 rounded-2xl bg-slate-50 space-y-0.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-slate-500">{t('estFare')}</span>
                      <span className="text-base font-extrabold text-emerald-600">
                        {formatMMK(fareEstimate.estimated_fare)}
                      </span>
                    </div>
                    {fareEstimate.base_fare !== undefined && (
                      <p className="text-[10px] text-slate-400">
                        {t('basePriceCol')} {formatMMK(fareEstimate.base_fare)} + ({fareEstimate.distance_km}{' '}
                        km × {formatMMK(fareEstimate.per_km_rate)})
                      </p>
                    )}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting || isSameLocation || (bookingMode === 'manual' && !selectedDriverId)}
                  className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-sm shadow-sm transition flex items-center justify-center gap-2"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  {submitting
                    ? t('bookingSending')
                    : bookingMode === 'smart'
                    ? t('bookSmartBtn')
                    : t('bookManualBtn')}
                </button>
              </div>
            )}
          </form>
        </div>
      ) : (
        /* TAB: HISTORY */
        <div className="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-slate-900">{t('myBookings')}</h2>
            <button onClick={loadBookings} className="text-xs font-semibold text-emerald-600">
              {t('refresh')}
            </button>
          </div>

          {bookings.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400">
              <p className="text-sm font-semibold text-slate-600">{t('noBookings')}</p>
              <p className="mt-1">{t('noBookingsSub')}</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {bookings.map((b) => (
                <div
                  key={b.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <StatusBadge status={b.status} />
                      <StatusBadge status={b.booking_mode} />
                      <span className="text-[11px] text-slate-400">{formatDateTime(b.created_at)}</span>
                    </div>
                    <p className="text-sm font-bold text-slate-900">
                      {b.pickup_address} → {b.destination_address}
                    </p>
                    <p className="text-xs text-slate-500">
                      {b.vehicle_type?.name} · {formatMMK(b.final_fare || b.estimated_fare)}
                      {b.driver ? ` · ${b.driver.full_name}` : ''}
                      {b.scheduled_at ? ` · ${t('scheduledFor')}: ${formatDateTime(b.scheduled_at)}` : ''}
                    </p>
                    {b.cancellation_reason && (
                      <p className="text-[11px] text-rose-500">
                        {t('cancelReasonLabel')}: {b.cancellation_reason}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {b.status === 'completed' && !b.review && (
                      <button
                        onClick={() => setReviewBookingId(b.id)}
                        className="px-4 py-1.5 rounded-full bg-amber-50 hover:bg-amber-100 text-amber-700 text-xs font-bold transition"
                      >
                        ★ {t('rateTrip')}
                      </button>
                    )}
                    {b.review && (
                      <span className="text-xs font-bold text-amber-600">★ {b.review.rating}/5</span>
                    )}
                    {['pending', 'accepted'].includes(b.status) && (
                      <button
                        onClick={() => handleCancelBooking(b.id)}
                        className="px-3.5 py-1.5 rounded-full bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-semibold"
                      >
                        {t('cancel')}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Driver & Vehicle Details Preview Modal */}
      {previewDriver && (
        <div
          onClick={() => setPreviewDriver(null)}
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-900">{t('driverAndVehicleInfo')}</h3>
              <button onClick={() => setPreviewDriver(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-3">
              {previewDriver.profile_photo_url ? (
                <img
                  src={`${API_ORIGIN}${previewDriver.profile_photo_url}`}
                  alt={previewDriver.full_name}
                  className="w-14 h-14 rounded-full object-cover border border-slate-200"
                />
              ) : (
                <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-700 font-extrabold text-lg flex items-center justify-center">
                  {previewDriver.full_name?.charAt(0)?.toUpperCase() || 'D'}
                </div>
              )}
              <div>
                <p className="text-base font-extrabold text-slate-900">{previewDriver.full_name}</p>
                <p className="text-xs text-slate-500">{previewDriver.phone}</p>
                <p className="text-xs font-bold text-amber-600 mt-0.5">
                  ★ {previewDriver.rating_avg} · {previewDriver.total_trips} {t('trips')}
                </p>
              </div>
            </div>

            {previewDriver.vehicle && (
              <div className="rounded-2xl bg-slate-50 p-3.5 space-y-2.5 text-xs">
                {previewDriver.vehicle.vehicle_photo_url && (
                  <img
                    src={`${API_ORIGIN}${previewDriver.vehicle.vehicle_photo_url}`}
                    alt={previewDriver.vehicle.model}
                    className="w-full h-36 rounded-xl object-cover border border-slate-200"
                  />
                )}
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">{t('vehicleType')}</span>
                  <span className="font-bold text-slate-900">
                    {VEHICLE_ICONS[previewDriver.vehicle.vehicle_type?.code] || '🚗'}{' '}
                    {previewDriver.vehicle.vehicle_type?.name}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">{t('vehicleModel')}</span>
                  <span className="font-bold text-slate-900">
                    {previewDriver.vehicle.brand} {previewDriver.vehicle.model}
                    {previewDriver.vehicle.color ? ` (${previewDriver.vehicle.color})` : ''}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">{t('plateNumber')}</span>
                  <span className="font-extrabold text-emerald-700">
                    {previewDriver.vehicle.plate_number}
                  </span>
                </div>
                {previewDriver.distance_km !== null && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">{t('distance')}</span>
                    <span className="font-bold text-slate-800">
                      {previewDriver.distance_km} km (~{previewDriver.estimated_arrival_min || 3} min)
                    </span>
                  </div>
                )}
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => toggleFavoriteDriver(previewDriver.driver_id)}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 rounded-full text-xs font-bold border transition ${
                  favoriteDrivers.some((f) => f.driver_id === previewDriver.driver_id)
                    ? 'bg-rose-50 border-rose-200 text-rose-600'
                    : 'bg-slate-50 border-slate-200 text-slate-600 hover:text-rose-600'
                }`}
              >
                <Heart
                  className={`w-3.5 h-3.5 ${
                    favoriteDrivers.some((f) => f.driver_id === previewDriver.driver_id)
                      ? 'fill-rose-500 text-rose-500'
                      : ''
                  }`}
                />
                {favoriteDrivers.some((f) => f.driver_id === previewDriver.driver_id)
                  ? t('savedFavorite')
                  : t('saveFavorite')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedDriverId(previewDriver.driver_id);
                  setPreviewDriver(null);
                }}
                className="flex-1 py-2.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
              >
                {t('closeLabel')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Review Modal */}
      {reviewBookingId && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitReview}
            className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-xl space-y-4"
          >
            <h3 className="text-base font-bold text-slate-900">{t('rateModalTitle')}</h3>
            <div className="flex justify-center gap-2">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setReviewRating(star)}
                  className={`w-10 h-10 rounded-full text-lg transition ${
                    star <= reviewRating ? 'bg-amber-400 text-white' : 'bg-slate-100 text-slate-400'
                  }`}
                >
                  ★
                </button>
              ))}
            </div>
            <textarea
              rows={3}
              value={reviewComment}
              onChange={(e) => setReviewComment(e.target.value)}
              placeholder={t('ratePlaceholder')}
              className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm outline-none focus:border-emerald-500"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReviewBookingId(null)}
                className="px-4 py-2 rounded-full text-xs font-semibold text-slate-500 hover:bg-slate-100"
              >
                {t('cancel')}
              </button>
              <button
                type="submit"
                disabled={submittingReview}
                className="px-5 py-2 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
              >
                {t('submitReview')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Android-Style Mobile Bottom Navigation Bar */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 px-1.5 py-1.5">
        <div className="grid grid-cols-5 gap-1">
          <button
            type="button"
            onClick={() => setActiveTab('book')}
            className={`flex flex-col items-center justify-center py-1.5 rounded-2xl text-[10px] font-bold transition ${
              activeTab === 'book' ? 'text-emerald-600 bg-emerald-50/70' : 'text-slate-400'
            }`}
          >
            <Home className="w-5 h-5 mb-0.5" />
            <span>{t('tabBook')}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('order')}
            className={`relative flex flex-col items-center justify-center py-1.5 rounded-2xl text-[10px] font-bold transition ${
              activeTab === 'order' ? 'text-emerald-600 bg-emerald-50/70' : 'text-slate-400'
            }`}
          >
            <Car className="w-5 h-5 mb-0.5" />
            <span>{t('tabActiveOrder')}</span>
            {openBookings.length > 0 && (
              <span className="absolute top-1 right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-emerald-600 text-white text-[9px] font-extrabold flex items-center justify-center">
                {openBookings.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('offline')}
            className={`flex flex-col items-center justify-center py-1.5 rounded-2xl text-[10px] font-bold transition ${
              activeTab === 'offline'
                ? 'text-emerald-600 bg-emerald-50/70'
                : isOffline
                ? 'text-amber-600 bg-amber-50/70'
                : 'text-slate-400'
            }`}
          >
            <Phone className="w-5 h-5 mb-0.5" />
            <span>{t('tabOfflineCall')}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`flex flex-col items-center justify-center py-1.5 rounded-2xl text-[10px] font-bold transition ${
              activeTab === 'history' ? 'text-emerald-600 bg-emerald-50/70' : 'text-slate-400'
            }`}
          >
            <History className="w-5 h-5 mb-0.5" />
            <span>{t('tabHistory')}</span>
          </button>
          <Link
            to="/profile"
            className="flex flex-col items-center justify-center py-1.5 rounded-2xl text-[10px] font-bold text-slate-400 hover:text-emerald-600 transition"
          >
            <User className="w-5 h-5 mb-0.5" />
            <span>{t('navProfile')}</span>
          </Link>
        </div>
      </nav>
    </div>
  );
}
