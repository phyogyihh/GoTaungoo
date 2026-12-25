import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  CalendarClock,
  Car,
  CheckCircle2,
  History,
  Loader2,
  LocateFixed,
  Power,
  RefreshCw,
  Star,
  User,
  X,
} from 'lucide-react';
import api, { getErrorMessage } from '../../api/client';
import { useLanguage } from '../../context/LanguageContext';
import { useNotifications } from '../../context/NotificationContext';
import StatusBadge from '../../components/StatusBadge';
import TaungooMap from '../../components/TaungooMap';
import { TAUNGOO_LANDMARKS, formatDateTime, formatMMK } from '../../utils/taungoo';

export default function DriverDashboard() {
  const { t } = useLanguage();
  const { lastEvent } = useNotifications();
  const [tab, setTab] = useState('requests');
  const [profile, setProfile] = useState(null);
  const [vehicleTypes, setVehicleTypes] = useState([]);
  const [requests, setRequests] = useState([]);
  const [trips, setTrips] = useState([]);

  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState(false);
  const [gpsTracking, setGpsTracking] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const lastSentPosRef = useRef({ lat: null, lng: null, ts: 0 });

  const [vehicleForm, setVehicleForm] = useState({
    vehicle_type_id: '',
    plate_number: '',
    brand: '',
    model: '',
    color: '',
    year: 2022,
    license_number: '',
  });

  const fetchAll = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    try {
      const [profRes, vtRes, reqRes, tripRes] = await Promise.all([
        api.get('/driver/profile'),
        api.get('/customer/vehicle-types'),
        api.get('/driver/requests'),
        api.get('/driver/trips'),
      ]);
      const p = profRes.data;
      setProfile(p);
      setVehicleTypes(vtRes.data);
      setRequests(reqRes.data);
      setTrips(tripRes.data);
      // Clear any previous transient connection error once server responds cleanly
      setError((prev) => (prev && prev.includes('GoTaungoo server') ? '' : prev));

      setVehicleForm((prev) => {
        if (prev.plate_number) return prev;
        return {
          vehicle_type_id: p.vehicle?.vehicle_type_id || vtRes.data[0]?.id || '',
          plate_number: p.vehicle?.plate_number || '',
          brand: p.vehicle?.brand || '',
          model: p.vehicle?.model || '',
          color: p.vehicle?.color || '',
          year: p.vehicle?.year || 2022,
          license_number: p.license_number || '',
        };
      });
    } catch (err) {
      if (showSpinner) {
        setError(getErrorMessage(err));
      }
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll(true);
  }, [fetchAll]);

  useEffect(() => {
    const timer = setInterval(() => {
      fetchAll(false);
      setNowMs(Date.now());
    }, 15000);
    return () => clearInterval(timer);
  }, [fetchAll]);

  // Instant real-time refresh on WebSocket events
  useEffect(() => {
    if (!lastEvent) return;
    fetchAll(false);
  }, [lastEvent, fetchAll]);

  // Automatically track Driver's real GPS location and push updates to backend
  const pushDriverGps = useCallback((lat, lng, force = false) => {
    const now = Date.now();
    const prev = lastSentPosRef.current;
    const movedEnough =
      prev.lat === null ||
      Math.abs(lat - prev.lat) > 0.00025 ||
      Math.abs(lng - prev.lng) > 0.00025;
    if (!force && !movedEnough && now - prev.ts < 15000) return;

    lastSentPosRef.current = { lat, lng, ts: now };
    api
      .put('/driver/location', { latitude: lat, longitude: lng })
      .then(({ data }) => {
        setProfile((p) => (p ? { ...p, location: data } : p));
        setGpsTracking(true);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return undefined;
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        pushDriverGps(lat, lng, false);
      },
      () => {
        setGpsTracking(false);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 }
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [pushDriverGps]);

  const handleManualGpsSync = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setError(t('gpsUnavailable'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        pushDriverGps(lat, lng, true);
      },
      () => setError(t('gpsUnavailable')),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleToggleOnline = async () => {
    if (!profile) return;
    setError('');
    setSuccess('');
    setBusyAction(true);
    try {
      const { data } = await api.patch('/driver/status', { is_online: !profile.is_online });
      setProfile(data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusyAction(false);
    }
  };

  const handleSaveVehicle = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setBusyAction(true);
    try {
      await api.put('/driver/vehicle', {
        vehicle_type_id: Number(vehicleForm.vehicle_type_id),
        plate_number: vehicleForm.plate_number,
        brand: vehicleForm.brand,
        model: vehicleForm.model,
        color: vehicleForm.color,
        year: vehicleForm.year ? Number(vehicleForm.year) : null,
        license_number: vehicleForm.license_number || null,
      });
      setSuccess('✓ ' + t('saveVehicle'));
      await fetchAll(false);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusyAction(false);
    }
  };

  const handleUpdateLocation = async ({ lat, lng }) => {
    setError('');
    try {
      const { data } = await api.put('/driver/location', { latitude: lat, longitude: lng });
      setProfile((prev) => (prev ? { ...prev, location: data } : prev));
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const handleAcceptRequest = async (reqId) => {
    setError('');
    setBusyAction(true);
    try {
      await api.post(`/driver/requests/${reqId}/accept`);
      await fetchAll(false);
    } catch (err) {
      setError(getErrorMessage(err));
      await fetchAll(false);
    } finally {
      setBusyAction(false);
    }
  };

  const handleRejectRequest = async (reqId) => {
    setError('');
    setBusyAction(true);
    try {
      await api.post(`/driver/requests/${reqId}/reject`);
      await fetchAll(false);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusyAction(false);
    }
  };

  const handleDriverSos = async (trip) => {
    setError('');
    try {
      await api.post('/safety/alerts', {
        booking_id: trip.id,
        alert_type: 'manual_sos',
        severity: 'critical',
        latitude: profile?.location?.latitude ?? trip.pickup_lat,
        longitude: profile?.location?.longitude ?? trip.pickup_lng,
      });
      setSuccess('🚨 Emergency SOS sent to GoTaungoo Admin!');
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const handleTripStatus = async (bookingId, nextStatus) => {
    setError('');
    setBusyAction(true);
    try {
      const { data } = await api.patch(`/driver/trips/${bookingId}/status`, { status: nextStatus });
      setTrips((prev) => prev.map((tItem) => (tItem.id === data.id ? data : tItem)));
      fetchAll(false);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusyAction(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <Loader2 className="w-7 h-7 animate-spin text-emerald-600" />
      </div>
    );
  }

  const openTrips = trips.filter((tItem) =>
    ['accepted', 'driver_arrived', 'in_progress'].includes(tItem.status)
  );
  // Trips scheduled more than 15 min in the future stay in the Scheduled Queue (not the top Active Trip banner!)
  const isFutureScheduled = (tItem) =>
    tItem.status === 'accepted' &&
    Boolean(tItem.scheduled_at) &&
    Math.ceil((new Date(tItem.scheduled_at).getTime() - nowMs) / 60000) > 15;

  const confirmedScheduledQueue = openTrips
    .filter(isFutureScheduled)
    .sort((a, b) => new Date(a.scheduled_at).getTime() - new Date(b.scheduled_at).getTime());

  const activeTrip = openTrips.find((tItem) => !isFutureScheduled(tItem)) || null;
  const scheduleMinsLeft = activeTrip?.scheduled_at
    ? Math.ceil((new Date(activeTrip.scheduled_at).getTime() - nowMs) / 60000)
    : null;
  const isTooEarlyForSchedule = scheduleMinsLeft !== null && scheduleMinsLeft > 15;

  const instantReqs = requests.filter((r) => !r.booking.scheduled_at);
  const pendingScheduledReqs = requests
    .filter((r) => Boolean(r.booking.scheduled_at))
    .sort(
      (a, b) =>
        new Date(a.booking.scheduled_at).getTime() - new Date(b.booking.scheduled_at).getTime()
    );
  const totalScheduledQueueCount = confirmedScheduledQueue.length + pendingScheduledReqs.length;

  const hasScheduleConflict = (reqBooking) => {
    if (!reqBooking?.scheduled_at) return false;
    const newStart = new Date(reqBooking.scheduled_at).getTime();
    const newTripMs = ((reqBooking.estimated_trip_min || 15) + 15) * 60000;
    const newWinStart = newStart - 15 * 60000;
    const newWinEnd = newStart + newTripMs;

    return openTrips.some((ex) => {
      if (!ex.scheduled_at) {
        return newStart <= nowMs + 30 * 60000;
      }
      const exStart = new Date(ex.scheduled_at).getTime();
      const exTripMs = ((ex.estimated_trip_min || 15) + 15) * 60000;
      const exWinStart = exStart - 15 * 60000;
      const exWinEnd = exStart + exTripMs;
      return newWinStart < exWinEnd && exWinStart < newWinEnd;
    });
  };
  const completedTrips = trips.filter((tItem) => tItem.status === 'completed');
  const totalEarnings = completedTrips.reduce(
    (sum, tItem) => sum + Number(tItem.final_fare || tItem.estimated_fare || 0),
    0
  );

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-5 pb-24 md:pb-8 space-y-6">
      {/* Simple Top Bar */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-xl font-extrabold text-slate-900">{t('driverConsole')}</h1>
            {profile && <StatusBadge status={profile.approval_status} />}
          </div>
          <div className="flex items-center gap-3 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1 font-semibold text-amber-600">
              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
              {profile?.rating_avg || 5.0}
            </span>
            <span>·</span>
            <span>{profile?.total_trips || 0} {t('trips')}</span>
            <span>·</span>
            <span>
              {t('earnings')}: <strong className="text-emerald-600">{formatMMK(totalEarnings)}</strong>
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleToggleOnline}
            disabled={busyAction}
            className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-full font-bold text-xs shadow-sm transition ${
              profile?.is_online
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
          >
            <Power className="w-3.5 h-3.5" />
            {profile?.is_online ? t('onlineLabel') : t('goOnline')}
          </button>
          <button
            onClick={() => fetchAll(false)}
            className="p-2.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Approval Notice */}
      {profile?.approval_status !== 'approved' && (
        <div className="px-5 py-4 rounded-2xl bg-amber-50 text-amber-900 text-xs flex items-start gap-3">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">
              {profile?.approval_status === 'rejected'
                ? t('approvalRejectedTitle')
                : t('approvalPendingTitle')}
            </p>
            <p className="mt-0.5 text-amber-800">{t('approvalNote')}</p>
          </div>
        </div>
      )}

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

      {/* Active Trip Banner */}
      {activeTrip && (
        <div className="bg-emerald-600 text-white rounded-3xl p-6 shadow-md space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <p className="text-xs text-emerald-100 font-semibold">
                {t('currentTrip')} {activeTrip.id}
              </p>
              <h2 className="text-lg font-extrabold mt-0.5">
                {activeTrip.pickup_address} → {activeTrip.destination_address}
              </h2>
              <p className="text-xs text-emerald-100 mt-1">
                {t('passenger')}: <strong className="text-white">{activeTrip.customer?.full_name}</strong> ({activeTrip.customer?.phone}) ·{' '}
                <strong className="text-white">{activeTrip.passenger_count || 1} {t('personsUnit')}</strong> ·{' '}
                <strong className="text-white">{formatMMK(activeTrip.estimated_fare)}</strong>
                {activeTrip.driver_distance_to_pickup_km !== null &&
                  activeTrip.driver_distance_to_pickup_km !== undefined && (
                    <span className="ml-2 inline-flex items-center px-2 py-0.5 rounded-full bg-white/20 text-white font-semibold">
                      📍 {activeTrip.driver_distance_to_pickup_km} km ({t('toPickup')}) · ~
                      {activeTrip.driver_eta_min || 3} {t('etaShort')}
                    </span>
                  )}
                {activeTrip.estimated_trip_min && (
                  <span className="ml-1.5 text-emerald-100">
                    · {activeTrip.distance_km} km (~{activeTrip.estimated_trip_min} {t('tripTimeLabel')})
                  </span>
                )}
                {activeTrip.scheduled_at && (
                  <span className="ml-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/20 text-white font-bold">
                    <CalendarClock className="w-3 h-3" />
                    {t('scheduledFor')}: {formatDateTime(activeTrip.scheduled_at)}
                  </span>
                )}
              </p>
            </div>
            <StatusBadge status={activeTrip.status} />
          </div>

          <div className="flex items-center gap-2.5 flex-wrap pt-2 border-t border-white/15">
            {activeTrip.pending_confirmation_status && (
              <span className="px-3.5 py-2 rounded-full bg-amber-400/25 border border-amber-300/50 text-amber-100 text-xs font-bold">
                ⏳ {t('waitingCustomerConfirm')} ({t(`status_${activeTrip.pending_confirmation_status}`)})
              </span>
            )}
            {isTooEarlyForSchedule && ['accepted', 'driver_arrived'].includes(activeTrip.status) && (
              <span className="px-3.5 py-2 rounded-full bg-white/15 text-emerald-50 text-xs font-semibold">
                🔒 {t('unlocksBeforePickup')} ({scheduleMinsLeft} {t('startsInMin')})
              </span>
            )}
            {activeTrip.status === 'accepted' && !activeTrip.pending_confirmation_status && (
              <button
                disabled={busyAction || isTooEarlyForSchedule}
                onClick={() => handleTripStatus(activeTrip.id, 'driver_arrived')}
                className="px-4 py-2 rounded-full bg-white text-emerald-800 font-bold text-xs hover:bg-emerald-50 disabled:opacity-45 disabled:cursor-not-allowed transition"
              >
                {t('markArrived')}
              </button>
            )}
            {['accepted', 'driver_arrived'].includes(activeTrip.status) && !activeTrip.pending_confirmation_status && (
              <button
                disabled={busyAction || isTooEarlyForSchedule}
                onClick={() => handleTripStatus(activeTrip.id, 'in_progress')}
                className="px-4 py-2 rounded-full bg-amber-400 text-slate-900 font-bold text-xs hover:bg-amber-300 disabled:opacity-45 disabled:cursor-not-allowed transition"
              >
                {t('startTrip')}
              </button>
            )}
            {activeTrip.status === 'in_progress' && !activeTrip.pending_confirmation_status && (
              <button
                disabled={busyAction}
                onClick={() => handleTripStatus(activeTrip.id, 'completed')}
                className="px-5 py-2.5 rounded-full bg-white text-emerald-800 font-extrabold text-xs hover:bg-emerald-50 transition"
              >
                {t('completeTrip')} · {formatMMK(activeTrip.estimated_fare)}
              </button>
            )}
            {['accepted', 'driver_arrived'].includes(activeTrip.status) && (
              <button
                disabled={busyAction}
                onClick={() => handleTripStatus(activeTrip.id, 'cancelled')}
                className="px-4 py-2 rounded-full bg-white/15 text-white text-xs font-semibold hover:bg-white/25"
              >
                {t('cancelTrip')}
              </button>
            )}
            <button
              type="button"
              onClick={() => handleDriverSos(activeTrip)}
              className="px-4 py-2 rounded-full bg-rose-600 hover:bg-rose-700 text-white font-extrabold text-xs transition"
            >
              🚨 SOS
            </button>
          </div>
        </div>
      )}

      {/* Desktop Pill Tabs (Hidden on mobile since mobile uses Android-style Bottom Bar) */}
      <div className="hidden md:inline-flex flex-wrap gap-1 bg-slate-100 p-1 rounded-full">
        {[
          { id: 'requests', label: `${t('tabRequests')} (${instantReqs.length})` },
          { id: 'queue', label: `${t('tabScheduledQueue')} (${totalScheduledQueueCount})` },
          { id: 'vehicle', label: t('tabVehicle') },
          { id: 'history', label: `${t('tabTripHistory')} (${trips.length})` },
        ].map((item) => (
          <button
            key={item.id}
            onClick={() => setTab(item.id)}
            className={`px-4 py-2 rounded-full text-xs font-bold transition ${
              tab === item.id ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-500'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Tab: Instant Requests */}
      {tab === 'requests' && (
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-6">
          <h2 className="text-sm font-bold text-slate-900 mb-4">
            {t('instantOrdersTitle')} ({instantReqs.length})
          </h2>
          {instantReqs.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400">
              <p className="text-sm font-semibold text-slate-600">{t('noRequests')}</p>
              <p className="mt-1">
                {profile?.is_online ? t('noRequestsOnline') : t('noRequestsOffline')}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {instantReqs.map((req) => (
                <div key={req.id} className="rounded-2xl border border-slate-200 p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <StatusBadge status={req.booking.booking_mode} />
                    <span className="text-sm font-extrabold text-emerald-600">
                      {formatMMK(req.booking.estimated_fare)}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-slate-900">
                    {req.booking.pickup_address} → {req.booking.destination_address}
                  </p>
                  <p className="text-xs text-slate-500">
                    {req.booking.customer?.full_name} ({req.booking.customer?.phone}) ·{' '}
                    {req.booking.passenger_count || 1} {t('personsUnit')} · {req.booking.distance_km} km
                    {req.booking.estimated_trip_min ? ` (~${req.booking.estimated_trip_min} ${t('tripTimeLabel')})` : ''}
                  </p>
                  {req.distance_to_pickup_km !== null && req.distance_to_pickup_km !== undefined && (
                    <p className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-3 py-1.5 rounded-xl inline-block">
                      📍 {req.distance_to_pickup_km} km {t('toPickup')} · ~{req.eta_to_pickup_min || 3}{' '}
                      {t('etaShort')}
                    </p>
                  )}
                  <div className="flex gap-2 pt-1">
                    <button
                      disabled={busyAction || Boolean(activeTrip)}
                      onClick={() => handleAcceptRequest(req.id)}
                      className="flex-1 py-2.5 rounded-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs transition"
                    >
                      {t('acceptRide')}
                    </button>
                    <button
                      disabled={busyAction}
                      onClick={() => handleRejectRequest(req.id)}
                      className="px-4 py-2.5 rounded-full bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-600 font-semibold text-xs transition"
                    >
                      {t('rejectRide')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab: Scheduled Queue (Confirmed + Pending Scheduled Orders) */}
      {tab === 'queue' && (
        <div className="space-y-5">
          {/* Confirmed Scheduled Orders accepted by this driver */}
          <div className="bg-white rounded-3xl border border-indigo-200/80 shadow-sm p-6">
            <div className="flex items-center gap-2 mb-4">
              <CalendarClock className="w-4 h-4 text-indigo-600" />
              <h2 className="text-sm font-bold text-slate-900">
                {t('confirmedScheduledTitle')} ({confirmedScheduledQueue.length})
              </h2>
            </div>
            {confirmedScheduledQueue.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">{t('noRequests')}</div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {confirmedScheduledQueue.map((trip) => {
                  const minsLeft = Math.ceil(
                    (new Date(trip.scheduled_at).getTime() - nowMs) / 60000
                  );
                  return (
                    <div
                      key={trip.id}
                      className="rounded-2xl border border-indigo-200 bg-indigo-50/30 p-5 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-indigo-700">{trip.id}</span>
                          <StatusBadge status={trip.status} />
                        </div>
                        <span className="text-sm font-extrabold text-emerald-600">
                          {formatMMK(trip.estimated_fare)}
                        </span>
                      </div>
                      <div className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-700 bg-indigo-100/70 px-3 py-1 rounded-full">
                        <CalendarClock className="w-3.5 h-3.5" />
                        {t('scheduledFor')}: {formatDateTime(trip.scheduled_at)} ({minsLeft}{' '}
                        {t('startsInMin')})
                      </div>
                      <p className="text-sm font-bold text-slate-900">
                        {trip.pickup_address} → {trip.destination_address}
                      </p>
                      <p className="text-xs text-slate-500">
                        {t('passenger')}: {trip.customer?.full_name} ({trip.customer?.phone})
                      </p>
                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-indigo-100 flex-wrap">
                        <span className="text-[11px] font-semibold text-indigo-700">
                          🔒 {t('unlocksBeforePickup')}
                        </span>
                        <button
                          disabled={busyAction}
                          onClick={() => handleTripStatus(trip.id, 'cancelled')}
                          className="px-3.5 py-1.5 rounded-full bg-rose-50 hover:bg-rose-100 text-rose-600 font-semibold text-xs transition"
                        >
                          {t('cancelTrip')}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Pending Scheduled Requests waiting for Accept/Reject */}
          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-6">
            <div className="flex items-center gap-2 mb-4">
              <CalendarClock className="w-4 h-4 text-emerald-600" />
              <h2 className="text-sm font-bold text-slate-900">
                {t('pendingScheduledTitle')} ({pendingScheduledReqs.length})
              </h2>
            </div>
            {pendingScheduledReqs.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">{t('noRequests')}</div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {pendingScheduledReqs.map((req) => {
                  const diffMin = Math.round(
                    (new Date(req.booking.scheduled_at).getTime() - nowMs) / 60000
                  );
                  return (
                    <div
                      key={req.id}
                      className="rounded-2xl border border-slate-200 p-5 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-1.5">
                          <StatusBadge status={req.booking.booking_mode} />
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              diffMin <= 0
                                ? 'bg-rose-100 text-rose-700'
                                : 'bg-indigo-50 text-indigo-700'
                            }`}
                          >
                            {diffMin <= 0 ? t('dueNow') : `${diffMin} ${t('startsInMin')}`}
                          </span>
                        </div>
                        <span className="text-sm font-extrabold text-emerald-600">
                          {formatMMK(req.booking.estimated_fare)}
                        </span>
                      </div>
                      <div className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-700 bg-indigo-50 px-3 py-1 rounded-full">
                        <CalendarClock className="w-3.5 h-3.5" />
                        {t('scheduledFor')}: {formatDateTime(req.booking.scheduled_at)}
                      </div>
                      <p className="text-sm font-bold text-slate-900">
                        {req.booking.pickup_address} → {req.booking.destination_address}
                      </p>
                      <p className="text-xs text-slate-500">
                        {req.booking.customer?.full_name} ({req.booking.customer?.phone}) ·{' '}
                        {req.booking.passenger_count || 1} {t('personsUnit')} ·{' '}
                        {req.booking.distance_km} km
                        {req.booking.estimated_trip_min
                          ? ` (~${req.booking.estimated_trip_min} ${t('tripTimeLabel')})`
                          : ''}
                      </p>
                      {req.distance_to_pickup_km !== null && req.distance_to_pickup_km !== undefined && (
                        <p className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-3 py-1.5 rounded-xl inline-block">
                          📍 {req.distance_to_pickup_km} km {t('toPickup')} · ~{req.eta_to_pickup_min || 3}{' '}
                          {t('etaShort')}
                        </p>
                      )}
                      {hasScheduleConflict(req.booking) && (
                        <p className="text-[11px] font-bold text-rose-600">
                          ⚠️ {t('timeConflictWarn')}
                        </p>
                      )}
                      <div className="flex gap-2 pt-1">
                        <button
                          disabled={busyAction || hasScheduleConflict(req.booking)}
                          onClick={() => handleAcceptRequest(req.id)}
                          className="flex-1 py-2.5 rounded-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold text-xs transition"
                        >
                          {t('acceptRide')}
                        </button>
                        <button
                          disabled={busyAction}
                          onClick={() => handleRejectRequest(req.id)}
                          className="px-4 py-2.5 rounded-full bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-600 font-semibold text-xs transition"
                        >
                          {t('rejectRide')}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab: Vehicle & Map */}
      {tab === 'vehicle' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={handleSaveVehicle}
            className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-6 space-y-4"
          >
            <h2 className="text-sm font-bold text-slate-900">{t('vehicleInfo')}</h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">{t('vehicleType')}</label>
                <select
                  required
                  value={vehicleForm.vehicle_type_id}
                  onChange={(e) => setVehicleForm((p) => ({ ...p, vehicle_type_id: e.target.value }))}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm"
                >
                  {vehicleTypes.map((vt) => (
                    <option key={vt.id} value={vt.id}>{vt.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">{t('plateNumber')}</label>
                <input
                  required
                  value={vehicleForm.plate_number}
                  onChange={(e) => setVehicleForm((p) => ({ ...p, plate_number: e.target.value }))}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">{t('brand')}</label>
                <input
                  required
                  value={vehicleForm.brand}
                  onChange={(e) => setVehicleForm((p) => ({ ...p, brand: e.target.value }))}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">{t('model')}</label>
                <input
                  required
                  value={vehicleForm.model}
                  onChange={(e) => setVehicleForm((p) => ({ ...p, model: e.target.value }))}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">{t('color')}</label>
                <input
                  required
                  value={vehicleForm.color}
                  onChange={(e) => setVehicleForm((p) => ({ ...p, color: e.target.value }))}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">{t('year')}</label>
                <input
                  type="number"
                  value={vehicleForm.year}
                  onChange={(e) => setVehicleForm((p) => ({ ...p, year: e.target.value }))}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">{t('licenseNumber')}</label>
              <input
                value={vehicleForm.license_number}
                onChange={(e) => setVehicleForm((p) => ({ ...p, license_number: e.target.value }))}
                className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={busyAction}
              className="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm transition"
            >
              {busyAction ? t('saving') : t('saveVehicle')}
            </button>
          </form>

          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-6 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h2 className="text-sm font-bold text-slate-900">{t('myLocation')}</h2>
              <button
                type="button"
                onClick={handleManualGpsSync}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold transition"
              >
                <LocateFixed className="w-3.5 h-3.5" />
                {gpsTracking ? t('gpsLive') : t('useMyGps')}
              </button>
            </div>
            <p className="text-xs text-slate-500">{t('myLocationSub')}</p>
            <select
              onChange={(e) => {
                const lm = TAUNGOO_LANDMARKS.find((l) => l.name === e.target.value);
                if (lm) handleUpdateLocation({ lat: lm.lat, lng: lm.lng });
              }}
              defaultValue=""
              className="w-full px-3.5 py-2 rounded-2xl bg-slate-50 border border-slate-200 text-xs"
            >
              <option value="">{t('moveLandmark')}</option>
              {TAUNGOO_LANDMARKS.map((l) => (
                <option key={l.name} value={l.name}>{l.name}</option>
              ))}
            </select>
            <TaungooMap
              singlePin={
                profile?.location
                  ? { lat: profile.location.latitude, lng: profile.location.longitude, label: t('myLocation') }
                  : null
              }
              onMapClick={handleUpdateLocation}
              heightClass="h-[290px]"
            />
          </div>
        </div>
      )}

      {/* Tab: History */}
      {tab === 'history' && (
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-6">
          <h2 className="text-sm font-bold text-slate-900 mb-4">{t('tripHistory')}</h2>
          {trips.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400">{t('noTrips')}</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {trips.map((item) => (
                <div key={item.id} className="py-3.5 flex items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={item.status} />
                      <span className="text-[11px] text-slate-400">{formatDateTime(item.created_at)}</span>
                    </div>
                    <p className="text-sm font-bold text-slate-900 mt-1">
                      {item.pickup_address} → {item.destination_address}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-extrabold text-emerald-600">
                      {formatMMK(item.final_fare || item.estimated_fare)}
                    </p>
                    {item.review && <p className="text-xs text-amber-500 font-bold">★ {item.review.rating}</p>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      {/* Android-Style Mobile Bottom Navigation Bar */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 px-1.5 py-1.5">
        <div className="grid grid-cols-5 gap-1">
          <button
            type="button"
            onClick={() => setTab('requests')}
            className={`relative flex flex-col items-center justify-center py-1.5 rounded-2xl text-[10px] font-bold transition ${
              tab === 'requests' ? 'text-emerald-600 bg-emerald-50/70' : 'text-slate-400'
            }`}
          >
            <Bell className="w-5 h-5 mb-0.5" />
            <span className="truncate max-w-full">{t('tabRequests')}</span>
            {instantReqs.length > 0 && (
              <span className="absolute top-1 right-2 min-w-[16px] h-4 px-1 rounded-full bg-emerald-600 text-white text-[9px] font-extrabold flex items-center justify-center">
                {instantReqs.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setTab('queue')}
            className={`relative flex flex-col items-center justify-center py-1.5 rounded-2xl text-[10px] font-bold transition ${
              tab === 'queue' ? 'text-emerald-600 bg-emerald-50/70' : 'text-slate-400'
            }`}
          >
            <CalendarClock className="w-5 h-5 mb-0.5" />
            <span className="truncate max-w-full">{t('tabScheduledQueue')}</span>
            {totalScheduledQueueCount > 0 && (
              <span className="absolute top-1 right-2 min-w-[16px] h-4 px-1 rounded-full bg-indigo-600 text-white text-[9px] font-extrabold flex items-center justify-center">
                {totalScheduledQueueCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setTab('vehicle')}
            className={`flex flex-col items-center justify-center py-1.5 rounded-2xl text-[10px] font-bold transition ${
              tab === 'vehicle' ? 'text-emerald-600 bg-emerald-50/70' : 'text-slate-400'
            }`}
          >
            <Car className="w-5 h-5 mb-0.5" />
            <span className="truncate max-w-full">{t('tabVehicle')}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`flex flex-col items-center justify-center py-1.5 rounded-2xl text-[10px] font-bold transition ${
              tab === 'history' ? 'text-emerald-600 bg-emerald-50/70' : 'text-slate-400'
            }`}
          >
            <History className="w-5 h-5 mb-0.5" />
            <span className="truncate max-w-full">{t('tabTripHistory')}</span>
          </button>
          <Link
            to="/profile"
            className="flex flex-col items-center justify-center py-1.5 rounded-2xl text-[10px] font-bold text-slate-400 hover:text-emerald-600 transition"
          >
            <User className="w-5 h-5 mb-0.5" />
            <span className="truncate max-w-full">{t('navProfile')}</span>
          </Link>
        </div>
      </nav>
    </div>
  );
}
