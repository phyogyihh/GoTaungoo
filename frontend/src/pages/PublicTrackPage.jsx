import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { AlertTriangle, CalendarClock, ExternalLink, Loader2, MapPin, Navigation, Phone, RefreshCw, ShieldCheck, Star } from 'lucide-react';
import api, { getErrorMessage } from '../api/client';
import { useLanguage } from '../context/LanguageContext';
import TaungooMap from '../components/TaungooMap';
import StatusBadge from '../components/StatusBadge';
import BookingTimeline from '../components/BookingTimeline';
import { VEHICLE_ICONS, formatDateTime, formatMMK } from '../utils/taungoo';

function getApiOrigin() {
  if (import.meta.env.VITE_API_BASE_URL) {
    return import.meta.env.VITE_API_BASE_URL.replace(/\/api\/?$/, '');
  }
  if (typeof window !== 'undefined' && window.location?.hostname) {
    return `http://${window.location.hostname}:8000`;
  }
  return 'http://localhost:8000';
}
const API_ORIGIN = getApiOrigin();

export default function PublicTrackPage() {
  const { token } = useParams();
  const { t } = useLanguage();
  const [trip, setTrip] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadTrip = useCallback(
    async (showSpinner = false) => {
      if (showSpinner) setLoading(true);
      try {
        const { data } = await api.get(`/bookings/track/${encodeURIComponent(token)}`);
        setTrip(data);
        setError('');
      } catch (err) {
        setError(getErrorMessage(err, 'Tracking link not found.'));
      } finally {
        if (showSpinner) setLoading(false);
      }
    },
    [token]
  );

  useEffect(() => {
    loadTrip(true);
  }, [loadTrip]);

  useEffect(() => {
    const timer = setInterval(() => loadTrip(false), 5000);
    return () => clearInterval(timer);
  }, [loadTrip]);

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <Loader2 className="w-7 h-7 animate-spin text-emerald-600" />
      </div>
    );
  }

  if (error || !trip) {
    return (
      <div className="max-w-lg mx-auto px-4 py-16 text-center">
        <div className="bg-white rounded-3xl border border-slate-200 p-8 shadow-sm space-y-2">
          <p className="text-base font-extrabold text-slate-900">{error || 'Trip not found'}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold">
            <ShieldCheck className="w-3.5 h-3.5" />
            {t('familySafeBadge')}
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 leading-[1.5]">
            {t('publicTrackTitle')} {trip.booking_id}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
            {t('passenger')}: <strong className="text-slate-800">{trip.passenger_name}</strong> ·{' '}
            {t('publicTrackSub')}
          </p>
        </div>
        <button
          onClick={() => loadTrip(false)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700 self-start"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          {t('refresh')}
        </button>
      </div>

      {trip.active_safety_alert && (
        <div className="rounded-3xl bg-rose-600 text-white p-4 sm:p-5 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-6 h-6 text-amber-300 animate-pulse shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-extrabold uppercase tracking-wider text-rose-100">
                🚨 EMERGENCY SAFETY ALERT
              </p>
              <p className="text-sm font-bold">{trip.active_safety_alert.message}</p>
            </div>
          </div>
          {trip.active_safety_alert.latitude != null && trip.active_safety_alert.longitude != null && (
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${trip.active_safety_alert.latitude},${trip.active_safety_alert.longitude}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white text-rose-700 text-xs font-extrabold shrink-0 self-start sm:self-auto"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Open Location
            </a>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200/80 shadow-sm p-3 space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-emerald-700">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              LIVE TRACKING MAP · Auto-refresh 5s
            </span>
            {trip.driver && trip.driver.latitude != null && trip.driver.longitude != null && (
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${trip.driver.latitude},${trip.driver.longitude}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-bold text-sky-700 hover:underline"
              >
                <ExternalLink className="w-3 h-3" />
                Google Maps
              </a>
            )}
          </div>
          <TaungooMap
            pickup={{
              address: trip.pickup_address,
              lat: trip.pickup_lat,
              lng: trip.pickup_lng,
            }}
            destination={{
              address: trip.destination_address,
              lat: trip.destination_lat,
              lng: trip.destination_lng,
            }}
            drivers={
              trip.driver && trip.driver.latitude != null && trip.driver.longitude != null
                ? [
                    {
                      driver_id: trip.driver.driver_id,
                      full_name: trip.driver.full_name,
                      rating_avg: trip.driver.rating_avg,
                      total_trips: trip.driver.total_trips,
                      vehicle: trip.driver.vehicle,
                      location: {
                        latitude: trip.driver.latitude,
                        longitude: trip.driver.longitude,
                      },
                      distance_km: trip.driver_distance_to_pickup_km,
                    },
                  ]
                : []
            }
            fitAllPins
            tripStatus={trip.status}
            heightClass="h-[340px] lg:h-[450px]"
          />
        </div>

        <div className="lg:col-span-5 bg-white rounded-3xl border border-emerald-200 shadow-sm p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <StatusBadge status={trip.status} />
            <span className="text-base font-extrabold text-emerald-600">
              {formatMMK(trip.estimated_fare)}
            </span>
          </div>

          <BookingTimeline status={trip.status} />

          {trip.scheduled_at && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-indigo-50 text-indigo-700 text-xs font-bold">
              <CalendarClock className="w-3.5 h-3.5" />
              {t('scheduledFor')}: {formatDateTime(trip.scheduled_at)}
            </div>
          )}

          <div className="rounded-2xl bg-slate-50 p-4 space-y-2 text-xs">
            <div className="flex items-start gap-2">
              <MapPin className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <p className="text-[11px] text-slate-400">{t('pickup')}</p>
                <p className="font-bold text-slate-900">{trip.pickup_address}</p>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <Navigation className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
              <div>
                <p className="text-[11px] text-slate-400">{t('destination')}</p>
                <p className="font-bold text-slate-900">{trip.destination_address}</p>
              </div>
            </div>
            <p className="text-slate-500 pt-1.5 border-t border-slate-200/70">
              {trip.vehicle_type?.name} · {trip.passenger_count} {t('personsUnit')} · {trip.distance_km} km
            </p>
          </div>

          {trip.driver ? (
            <div className="rounded-2xl border border-slate-200 p-4 space-y-2.5">
              <p className="text-[11px] font-bold uppercase text-slate-400">{t('driverAssigned')}</p>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  {trip.driver.profile_photo_url ? (
                    <img
                      src={`${API_ORIGIN}${trip.driver.profile_photo_url}`}
                      alt={trip.driver.full_name}
                      className="w-11 h-11 rounded-full object-cover border border-slate-200 shrink-0"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-full bg-emerald-100 text-emerald-700 font-extrabold text-sm flex items-center justify-center shrink-0">
                      {trip.driver.full_name?.charAt(0)?.toUpperCase() || 'D'}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold text-slate-900 truncate">
                      {trip.driver.full_name}
                    </p>
                    <p className="text-xs text-slate-500">{trip.driver.phone}</p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 text-xs font-bold shrink-0">
                  <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                  {trip.driver.rating_avg}
                </span>
              </div>
              {trip.driver.vehicle && (
                <p className="text-xs font-bold text-emerald-700 bg-emerald-50 px-3 py-1.5 rounded-xl">
                  {VEHICLE_ICONS[trip.driver.vehicle.vehicle_type?.code] || '🚗'}{' '}
                  {trip.driver.vehicle.brand} {trip.driver.vehicle.model} ·{' '}
                  {trip.driver.vehicle.plate_number}
                </p>
              )}
              {trip.driver_distance_to_pickup_km != null && (
                <p className="text-xs font-bold text-sky-700">
                  📍 {trip.driver_distance_to_pickup_km} km · ~{trip.driver_eta_min || 3} {t('etaShort')}
                </p>
              )}
              {trip.driver.phone && (
                <a
                  href={`tel:${trip.driver.phone}`}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition"
                >
                  <Phone className="w-3.5 h-3.5" />
                  {t('callDriver')} ({trip.driver.phone})
                </a>
              )}
            </div>
          ) : (
            <div className="rounded-2xl bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-800">
              {t('waitingDriver')}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
