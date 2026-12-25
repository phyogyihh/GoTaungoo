import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, ExternalLink, Eye, Loader2, MapPin, Navigation, Phone, RefreshCw, Star, X } from 'lucide-react';
import api, { getErrorMessage } from '../../api/client';
import { useLanguage } from '../../context/LanguageContext';
import { useNotifications } from '../../context/NotificationContext';
import StatusBadge from '../../components/StatusBadge';
import TaungooMap from '../../components/TaungooMap';
import { formatDateTime, formatMMK } from '../../utils/taungoo';

const API_ORIGIN = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api').replace(/\/api\/?$/, '');

export default function AdminDashboard() {
  const { t } = useLanguage();
  const { lastEvent } = useNotifications();
  const [section, setSection] = useState('overview');
  const [stats, setStats] = useState(null);
  const [drivers, setDrivers] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [safetyAlerts, setSafetyAlerts] = useState([]);

  const [driverFilter, setDriverFilter] = useState('all');
  const [bookingFilter, setBookingFilter] = useState('all');
  const [selectedBooking, setSelectedBooking] = useState(null);
  const [loading, setLoading] = useState(true);
  const [actionId, setActionId] = useState(null);
  const [error, setError] = useState('');

  const loadData = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    try {
      const [sRes, dRes, cRes, bRes, aRes] = await Promise.all([
        api.get('/admin/stats'),
        api.get('/admin/drivers'),
        api.get('/admin/customers'),
        api.get('/admin/bookings'),
        api.get('/safety/alerts', { params: { status: 'active' } }).catch(() => ({ data: [] })),
      ]);
      setStats(sRes.data);
      setDrivers(dRes.data);
      setCustomers(cRes.data);
      setBookings(bRes.data);
      setSafetyAlerts(aRes.data || []);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData(true);
  }, [loadData]);

  useEffect(() => {
    if (lastEvent?.type === 'safety_alert') {
      loadData(false);
    }
  }, [lastEvent, loadData]);

  const handleResolveAlert = async (alertId) => {
    try {
      await api.patch(`/safety/alerts/${alertId}/resolve`);
      setSafetyAlerts((prev) => prev.filter((a) => a.id !== alertId));
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const handleDriverApproval = async (driverId, approvalStatus) => {
    setError('');
    setActionId(`driver-${driverId}`);
    try {
      await api.patch(`/admin/drivers/${driverId}/approval`, { approval_status: approvalStatus });
      await loadData(false);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setActionId(null);
    }
  };

  const handleToggleCustomer = async (customerId, isActive) => {
    setError('');
    setActionId(`cust-${customerId}`);
    try {
      await api.patch(`/admin/customers/${customerId}/status`, { is_active: !isActive });
      await loadData(false);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setActionId(null);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <Loader2 className="w-7 h-7 animate-spin text-emerald-600" />
      </div>
    );
  }

  const filteredDrivers =
    driverFilter === 'all' ? drivers : drivers.filter((d) => d.approval_status === driverFilter);

  const filteredBookings =
    bookingFilter === 'all' ? bookings : bookings.filter((b) => b.status === bookingFilter);

  const navItems = [
    { id: 'overview', label: t('tabOverview') },
    { id: 'drivers', label: t('tabDrivers'), badge: stats?.pending_drivers || 0 },
    { id: 'customers', label: t('tabCustomers') },
    { id: 'bookings', label: t('tabBookings') },
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Header */}
      {safetyAlerts.length > 0 && (
        <div className="space-y-3">
          {safetyAlerts.map((al) => (
            <div
              key={al.id}
              className="rounded-3xl bg-rose-600 text-white p-5 shadow-lg border-2 border-rose-300 space-y-3"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <AlertTriangle className="w-6 h-6 text-amber-300 animate-pulse shrink-0" />
                  <div>
                    <p className="text-xs font-extrabold uppercase tracking-wider text-rose-100">
                      🚨 LIVE SAFETY ALERT · {al.alert_type.replace('_', ' ')}
                      {al.g_force ? ` · ${Number(al.g_force).toFixed(1)}G IMPACT` : ''}
                    </p>
                    <p className="text-sm sm:text-base font-extrabold">
                      Ride {al.booking_id}: {al.message}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleResolveAlert(al.id)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white text-rose-700 hover:bg-rose-50 text-xs font-extrabold self-start sm:self-auto shrink-0"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Mark Resolved
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {al.customer_name && (
                  <a
                    href={`tel:${al.customer_phone}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/15 hover:bg-white/25 font-bold"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    Customer: {al.customer_name} ({al.customer_phone})
                  </a>
                )}
                {al.driver_name && (
                  <a
                    href={`tel:${al.driver_phone}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/15 hover:bg-white/25 font-bold"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    Driver: {al.driver_name} ({al.driver_phone}) {al.plate_number ? `· ${al.plate_number}` : ''}
                  </a>
                )}
                {al.latitude != null && al.longitude != null && (
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${al.latitude},${al.longitude}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-400 text-slate-900 font-extrabold"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Open Accident Map ({Number(al.latitude).toFixed(4)}, {Number(al.longitude).toFixed(4)})
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">{t('adminPortal')}</h1>
          <p className="text-sm text-slate-500 mt-0.5">{t('adminSub')}</p>
        </div>
        <button
          onClick={() => loadData(false)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700 self-start"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          {t('refresh')}
        </button>
      </div>

      {/* Clean Pill Nav */}
      <div className="inline-flex flex-wrap gap-1 bg-slate-100 p-1 rounded-full">
        {navItems.map((item) => (
          <button
            key={item.id}
            onClick={() => setSection(item.id)}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold transition ${
              section === item.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
            }`}
          >
            {item.label}
            {item.badge > 0 && (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-amber-400 text-slate-900 font-extrabold">
                {item.badge}
              </span>
            )}
          </button>
        ))}
      </div>

      {error && (
        <div className="px-4 py-3 rounded-2xl bg-rose-50 text-rose-700 text-xs font-semibold flex justify-between">
          <span>{error}</span>
          <button onClick={() => setError('')}><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* Overview */}
      {section === 'overview' && stats && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricCard
              label={t('totalRevenue')}
              value={formatMMK(stats.total_revenue)}
              sub={`${stats.completed_bookings} ${t('completedCount')}`}
            />
            <MetricCard
              label={t('totalBookings')}
              value={stats.total_bookings}
              sub={`${stats.active_bookings} ${t('activeCount')}`}
            />
            <MetricCard
              label={t('driversOnline')}
              value={`${stats.online_drivers} / ${stats.approved_drivers}`}
              sub={`${stats.pending_drivers} ${t('pendingApprovals')}`}
            />
            <MetricCard
              label={t('customersCount')}
              value={stats.total_customers}
              sub={`${stats.total_users} ${t('totalUsersLabel')}`}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-6 space-y-4">
              <h2 className="text-sm font-bold text-slate-900">{t('byVehicleType')}</h2>
              {stats.bookings_by_vehicle_type.map((vt) => {
                const pct =
                  stats.total_bookings > 0
                    ? Math.round((vt.bookings_count / stats.total_bookings) * 100)
                    : 0;
                return (
                  <div key={vt.code} className="space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-slate-800">{vt.name}</span>
                      <span className="text-slate-500">
                        {vt.bookings_count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 rounded-full"
                        style={{ width: `${Math.max(pct, vt.bookings_count > 0 ? 6 : 0)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-6 space-y-4">
              <h2 className="text-sm font-bold text-slate-900">{t('byBookingMode')}</h2>
              <div className="grid grid-cols-2 gap-4">
                <div className="p-4 rounded-2xl bg-emerald-50/70">
                  <p className="text-xs font-semibold text-emerald-700">{t('smartBooking')}</p>
                  <p className="text-2xl font-extrabold text-emerald-900 mt-1">
                    {stats.bookings_by_mode?.smart || 0}
                  </p>
                </div>
                <div className="p-4 rounded-2xl bg-slate-50">
                  <p className="text-xs font-semibold text-slate-600">{t('manualBooking')}</p>
                  <p className="text-2xl font-extrabold text-slate-900 mt-1">
                    {stats.bookings_by_mode?.manual || 0}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Drivers */}
      {section === 'drivers' && (
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="p-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100">
            <h2 className="text-sm font-bold text-slate-900">
              {t('tabDrivers')} ({filteredDrivers.length})
            </h2>
            <div className="flex gap-1.5">
              {['all', 'pending', 'approved', 'rejected'].map((st) => (
                <button
                  key={st}
                  onClick={() => setDriverFilter(st)}
                  className={`px-3 py-1 rounded-full text-xs font-semibold transition ${
                    driverFilter === st ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {st === 'all' ? t('filterAll') : t(`status_${st}`)}
                </button>
              ))}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-[11px] uppercase text-slate-400 border-b border-slate-100">
                <tr>
                  <th className="px-5 py-3">{t('colDriver')}</th>
                  <th className="px-5 py-3">{t('colVehicle')}</th>
                  <th className="px-5 py-3">{t('colStatus')}</th>
                  <th className="px-5 py-3 text-right">{t('colActions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredDrivers.map((d) => {
                  const token = localStorage.getItem('gotaungoo_token') || '';
                  const makeDocHref = (url) => {
                    if (!url) return '';
                    const full = `${API_ORIGIN}${url}`;
                    return url.startsWith('/api/documents/')
                      ? `${full}?token=${encodeURIComponent(token)}`
                      : full;
                  };
                  const docs = [
                    { label: t('docProfile'), url: d.profile_photo_url },
                    { label: t('docLicFront'), url: d.license_front_photo_url },
                    { label: t('docLicBack'), url: d.license_back_photo_url },
                    { label: t('docRegDoc'), url: d.vehicle?.registration_doc_url },
                    { label: t('docVehicle'), url: d.vehicle?.vehicle_photo_url },
                  ].filter((x) => x.url);

                  return (
                    <tr key={d.id}>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          {d.profile_photo_url ? (
                            <img
                              src={`${API_ORIGIN}${d.profile_photo_url}`}
                              alt={d.full_name}
                              className="w-9 h-9 rounded-full object-cover border border-slate-200 shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-full bg-slate-100 text-slate-500 font-bold text-xs flex items-center justify-center shrink-0">
                              {d.full_name?.charAt(0)?.toUpperCase()}
                            </div>
                          )}
                          <div>
                            <p className="font-bold text-slate-900">{d.full_name}</p>
                            <p className="text-xs text-slate-400">
                              {d.phone}{d.address ? ` Ā· ${d.address}` : ''}
                            </p>
                            {(d.license_type || d.license_number) && (
                              <p className="text-[11px] text-slate-500">
                                {d.license_type || 'License'}: {d.license_number || 'ā€”'}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-xs space-y-1">
                        {d.vehicle ? (
                          <p className="font-semibold text-slate-700">
                            {d.vehicle.vehicle_type?.name} Ā· {d.vehicle.model} ({d.vehicle.plate_number})
                          </p>
                        ) : (
                          <span className="text-amber-600">ā€”</span>
                        )}
                        {docs.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {docs.map((doc) => (
                              <a
                                key={doc.label}
                                href={makeDocHref(doc.url)}
                                target="_blank"
                                rel="noreferrer"
                                className="px-2 py-0.5 rounded-full bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[10px] font-bold"
                              >
                                {doc.label}
                              </a>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-3.5">
                        <StatusBadge status={d.approval_status} />
                      </td>
                      <td className="px-5 py-3.5 text-right space-x-2 whitespace-nowrap">
                        {d.approval_status !== 'approved' && (
                          <button
                            disabled={actionId === `driver-${d.id}`}
                            onClick={() => handleDriverApproval(d.id, 'approved')}
                            className="px-3.5 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                          >
                            {t('approve')}
                          </button>
                        )}
                        {d.approval_status !== 'rejected' && (
                          <button
                            disabled={actionId === `driver-${d.id}`}
                            onClick={() => handleDriverApproval(d.id, 'rejected')}
                            className="px-3.5 py-1.5 rounded-full bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-bold"
                          >
                            {t('reject')}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Customers */}
      {section === 'customers' && (
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-100">
            <h2 className="text-sm font-bold text-slate-900">
              {t('tabCustomers')} ({customers.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-[11px] uppercase text-slate-400 border-b border-slate-100">
                <tr>
                  <th className="px-5 py-3">{t('colCustomer')}</th>
                  <th className="px-5 py-3">{t('colBookings')}</th>
                  <th className="px-5 py-3">{t('colStatus')}</th>
                  <th className="px-5 py-3 text-right">{t('colActions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {customers.map((c) => (
                  <tr key={c.id}>
                    <td className="px-5 py-3.5">
                      <p className="font-bold text-slate-900">{c.full_name}</p>
                      <p className="text-xs text-slate-400">{c.email} Ā· {c.phone}</p>
                    </td>
                    <td className="px-5 py-3.5 font-bold text-slate-700">{c.total_bookings}</td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                          c.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-600'
                        }`}
                      >
                        {c.is_active ? t('active') : t('suspended')}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        disabled={actionId === `cust-${c.id}`}
                        onClick={() => handleToggleCustomer(c.id, c.is_active)}
                        className="px-3.5 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
                      >
                        {c.is_active ? t('deactivate') : t('activate')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Bookings */}
      {section === 'bookings' && (
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="p-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100">
            <h2 className="text-sm font-bold text-slate-900">
              {t('tabBookings')} ({filteredBookings.length})
            </h2>
            <div className="flex gap-1.5 flex-wrap">
              {['all', 'pending', 'accepted', 'in_progress', 'completed', 'cancelled'].map((st) => (
                <button
                  key={st}
                  onClick={() => setBookingFilter(st)}
                  className={`px-3 py-1 rounded-full text-xs font-semibold transition ${
                    bookingFilter === st ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {st === 'all' ? t('filterAll') : t(`status_${st}`)}
                </button>
              ))}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-[11px] uppercase text-slate-400 border-b border-slate-100">
                <tr>
                  <th className="px-5 py-3">{t('colRoute')}</th>
                  <th className="px-5 py-3">{t('colCustomer')}</th>
                  <th className="px-5 py-3">{t('colFare')}</th>
                  <th className="px-5 py-3">{t('colStatus')}</th>
                  <th className="px-5 py-3 text-right">{t('colActions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredBookings.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-10 text-center text-xs text-slate-400">
                      {t('noRecords')}
                    </td>
                  </tr>
                ) : (
                  filteredBookings.map((b) => (
                    <tr key={b.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5">
                        <p className="font-bold text-slate-900 text-xs">
                          {b.id} · {b.pickup_address} → {b.destination_address}
                        </p>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          {b.vehicle_type?.name} Ā· {b.passenger_count || 1} {t('personsUnit')} Ā·{' '}
                          {formatDateTime(b.created_at)}
                          {b.scheduled_at ? ` Ā· ${t('scheduledFor')}: ${formatDateTime(b.scheduled_at)}` : ''}
                        </p>
                      </td>
                      <td className="px-5 py-3.5 text-xs text-slate-600">
                        <p className="font-semibold text-slate-800">{b.customer?.full_name}</p>
                        <p className="text-slate-400">{b.driver ? b.driver.full_name : t('unassigned')}</p>
                      </td>
                      <td className="px-5 py-3.5 text-xs font-extrabold text-emerald-600">
                        <p>{formatMMK(b.final_fare || b.estimated_fare)}</p>
                        {b.review && (
                          <p className="text-[11px] text-amber-500 font-bold">ā… {b.review.rating}/5</p>
                        )}
                      </td>
                      <td className="px-5 py-3.5">
                        <StatusBadge status={b.status} />
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSelectedBooking(b)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-slate-100 hover:bg-emerald-50 text-slate-700 hover:text-emerald-700 text-xs font-bold transition"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          {t('viewDetails')}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {/* Booking Details Modal */}
      {selectedBooking && (
        <div
          onClick={() => setSelectedBooking(null)}
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl space-y-5"
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-extrabold text-slate-900">
                  {t('bookingDetailsTitle')} {selectedBooking.id}
                </h3>
                <StatusBadge status={selectedBooking.status} />
                <StatusBadge status={selectedBooking.booking_mode} />
              </div>
              <button
                onClick={() => setSelectedBooking(null)}
                className="p-1.5 rounded-full hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Mini Route Map */}
            <TaungooMap
              pickup={{
                address: selectedBooking.pickup_address,
                lat: selectedBooking.pickup_lat,
                lng: selectedBooking.pickup_lng,
              }}
              destination={{
                address: selectedBooking.destination_address,
                lat: selectedBooking.destination_lat,
                lng: selectedBooking.destination_lng,
              }}
              heightClass="h-[200px]"
            />

            {/* Route From -> To */}
            <div className="rounded-2xl bg-slate-50 p-4 space-y-2.5 text-xs">
              <p className="text-[11px] font-bold uppercase text-slate-400">{t('routeDetails')}</p>
              <div className="flex items-start gap-2">
                <MapPin className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <p className="text-[11px] text-slate-400">{t('pickup')}</p>
                  <p className="font-bold text-slate-900">{selectedBooking.pickup_address}</p>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <Navigation className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                <div>
                  <p className="text-[11px] text-slate-400">{t('destination')}</p>
                  <p className="font-bold text-slate-900">{selectedBooking.destination_address}</p>
                </div>
              </div>
              <div className="pt-2 border-t border-slate-200/70 flex flex-wrap gap-3 text-slate-600">
                <span>
                  {t('vehicleType')}: <strong>{selectedBooking.vehicle_type?.name}</strong>
                </span>
                <span>
                  {t('passengerCountLabel')}:{' '}
                  <strong>
                    {selectedBooking.passenger_count || 1} {t('personsUnit')}
                  </strong>
                </span>
                <span>
                  {t('distance')}: <strong>{selectedBooking.distance_km} km</strong>
                </span>
                {selectedBooking.scheduled_at && (
                  <span className="text-indigo-700 font-bold">
                    {t('scheduledFor')}: {formatDateTime(selectedBooking.scheduled_at)}
                  </span>
                )}
              </div>
              {selectedBooking.notes && (
                <p className="text-slate-500 italic">Note: &ldquo;{selectedBooking.notes}&rdquo;</p>
              )}
            </div>

            {/* Customer & Driver Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-2xl border border-slate-200 p-4 space-y-1">
                <p className="text-[11px] font-bold uppercase text-slate-400">{t('colCustomer')}</p>
                <p className="text-sm font-extrabold text-slate-900">
                  {selectedBooking.customer?.full_name || 'ā€”'}
                </p>
                <p className="text-slate-600">{selectedBooking.customer?.phone || 'ā€”'}</p>
                {selectedBooking.customer?.email && (
                  <p className="text-slate-400">{selectedBooking.customer.email}</p>
                )}
              </div>

              <div className="rounded-2xl border border-slate-200 p-4 space-y-1">
                <p className="text-[11px] font-bold uppercase text-slate-400">{t('colDriver')}</p>
                {selectedBooking.driver ? (
                  <>
                    <p className="text-sm font-extrabold text-slate-900">
                      {selectedBooking.driver.full_name}
                    </p>
                    <p className="text-slate-600">
                      {selectedBooking.driver.phone} Ā· ā… {selectedBooking.driver.rating_avg}
                    </p>
                    {selectedBooking.driver.vehicle && (
                      <p className="text-emerald-700 font-bold">
                        {selectedBooking.driver.vehicle.brand} {selectedBooking.driver.vehicle.model} (
                        {selectedBooking.driver.vehicle.plate_number})
                      </p>
                    )}
                  </>
                ) : (
                  <p className="text-slate-400">{t('unassigned')}</p>
                )}
              </div>
            </div>

            {/* Fare/Payment & Customer Review/Mark */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-2xl bg-emerald-50/60 border border-emerald-200/70 p-4 space-y-1">
                <p className="text-[11px] font-bold uppercase text-emerald-700">{t('paymentInfoLabel')}</p>
                <p className="text-lg font-extrabold text-emerald-800">
                  {formatMMK(selectedBooking.final_fare || selectedBooking.estimated_fare)}
                </p>
                <p className="text-slate-600 uppercase font-semibold">
                  {selectedBooking.payment?.payment_method || 'cash'} Ā·{' '}
                  {selectedBooking.payment?.status || 'pending'}
                </p>
              </div>

              <div className="rounded-2xl bg-amber-50/60 border border-amber-200/70 p-4 space-y-1">
                <p className="text-[11px] font-bold uppercase text-amber-700">{t('reviewMarkLabel')}</p>
                {selectedBooking.review ? (
                  <>
                    <div className="flex items-center gap-1 text-amber-500 font-extrabold text-base">
                      <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                      <span>{selectedBooking.review.rating} / 5</span>
                    </div>
                    {selectedBooking.review.comment && (
                      <p className="text-slate-700">&ldquo;{selectedBooking.review.comment}&rdquo;</p>
                    )}
                  </>
                ) : (
                  <p className="text-slate-500 pt-1">{t('notReviewedYet')}</p>
                )}
              </div>
            </div>

            {/* Timestamps & Cancellation Reason */}
            <div className="rounded-2xl border border-slate-200 p-4 text-xs space-y-1.5">
              <p className="text-[11px] font-bold uppercase text-slate-400">{t('timestampsLabel')}</p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                <div>
                  <span className="text-slate-400 block">Created</span>
                  <strong className="text-slate-700">{formatDateTime(selectedBooking.created_at)}</strong>
                </div>
                <div>
                  <span className="text-slate-400 block">Accepted</span>
                  <strong className="text-slate-700">{formatDateTime(selectedBooking.accepted_at)}</strong>
                </div>
                <div>
                  <span className="text-slate-400 block">Started</span>
                  <strong className="text-slate-700">{formatDateTime(selectedBooking.started_at)}</strong>
                </div>
                <div>
                  <span className="text-slate-400 block">Completed</span>
                  <strong className="text-slate-700">{formatDateTime(selectedBooking.completed_at)}</strong>
                </div>
              </div>
              {selectedBooking.cancellation_reason && (
                <p className="text-rose-600 font-semibold pt-1">
                  {t('cancelReasonLabel')} ({selectedBooking.cancelled_by || 'system'}):{' '}
                  {selectedBooking.cancellation_reason}
                </p>
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedBooking(null)}
                className="px-5 py-2 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
              >
                {t('closeLabel')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function MetricCard({ label, value, sub }) {
  return (
    <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5">
      <p className="text-xs font-semibold text-slate-400">{label}</p>
      <p className="text-2xl font-extrabold text-slate-900 mt-1">{value}</p>
      <p className="text-[11px] text-slate-400 mt-1">{sub}</p>
    </div>
  );
}
