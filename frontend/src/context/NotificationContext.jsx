import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Bell, X } from 'lucide-react';
import { getApiBaseUrl } from '../api/client';
import { useAuth } from './AuthContext';
import { useLanguage } from './LanguageContext';

const NotificationContext = createContext(null);

function buildWsUrl(token) {
  const normalized = getApiBaseUrl().replace(/\/+$/, '');
  const wsBase = normalized.replace(/^http/, 'ws');
  return `${wsBase}/ws?token=${encodeURIComponent(token)}`;
}

export function NotificationProvider({ children }) {
  const { user } = useAuth();
  const { t } = useLanguage();
  const [wsStatus, setWsStatus] = useState('disconnected'); // 'connected' | 'reconnecting' | 'disconnected'
  const [lastEvent, setLastEvent] = useState(null);
  const [toasts, setToasts] = useState([]);

  const wsRef = useRef(null);
  const retryRef = useRef(0);
  const reconnectTimerRef = useRef(null);
  const pingTimerRef = useRef(null);
  const tRef = useRef(t);

  useEffect(() => {
    tRef.current = t;
  }, [t]);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback((title, body, tone = 'emerald') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [{ id, title, body, tone }, ...prev].slice(0, 4));
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 6500);
  }, []);

  useEffect(() => {
    const token = localStorage.getItem('gotaungoo_token');
    if (!user || !token) {
      setWsStatus('disconnected');
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      return undefined;
    }

    let isUnmounted = false;

    const connect = () => {
      if (isUnmounted) return;
      const latestToken = localStorage.getItem('gotaungoo_token');
      if (!latestToken) return;

      try {
        const socket = new WebSocket(buildWsUrl(latestToken));
        wsRef.current = socket;

        socket.onopen = () => {
          if (isUnmounted) return;
          retryRef.current = 0;
          setWsStatus('connected');

          clearInterval(pingTimerRef.current);
          pingTimerRef.current = setInterval(() => {
            if (socket.readyState === WebSocket.OPEN) {
              socket.send('ping');
            }
          }, 25000);
        };

        socket.onmessage = (evt) => {
          if (evt.data === 'pong') return;
          try {
            const parsed = JSON.parse(evt.data);
            if (!parsed?.type || parsed.type === 'connected') return;

            setLastEvent(parsed);
            const tr = tRef.current;
            const d = parsed.data || {};

            switch (parsed.type) {
              case 'new_booking_request':
                pushToast(
                  tr('notifNewBookingTitle'),
                  `${d.pickup_address || ''} → ${d.destination_address || ''}`,
                  'emerald'
                );
                break;
              case 'booking_accepted': {
                const etaPart =
                  d.distance_to_pickup_km !== undefined && d.distance_to_pickup_km !== null
                    ? ` · ${d.distance_to_pickup_km} km (~${d.eta_min || 3} ${tr('etaShort')})`
                    : '';
                pushToast(
                  tr('notifAcceptedTitle'),
                  `${d.driver_name || ''} ${d.plate_number ? `(${d.plate_number})` : ''}${etaPart}`,
                  'emerald'
                );
                break;
              }
              case 'booking_reassigned':
                pushToast(tr('notifReassignedTitle'), tr('notifReassignedBody'), 'amber');
                break;
              case 'safety_alert':
                pushToast(
                  '🚨 EMERGENCY / ACCIDENT ALERT!',
                  d.message || `Booking ${d.booking_id || ''} needs immediate attention!`,
                  'rose'
                );
                break;
              case 'status_confirmation_requested':
                pushToast(
                  tr('confirmDriverStepTitle'),
                  `${d.driver_name || ''} → ${tr(`status_${d.requested_status}`)}`,
                  'amber'
                );
                break;
              case 'driver_arrived':
                pushToast(tr('notifArrivedTitle'), d.driver_name || tr('notifArrivedBody'), 'sky');
                break;
              case 'trip_started':
                pushToast(tr('notifStartedTitle'), tr('notifStartedBody'), 'emerald');
                break;
              case 'trip_completed':
                pushToast(tr('notifCompletedTitle'), tr('notifCompletedBody'), 'emerald');
                break;
              case 'booking_cancelled':
                pushToast(tr('notifCancelledTitle'), d.reason || tr('notifCancelledBody'), 'rose');
                break;
              case 'schedule_reminder_near':
                pushToast(
                  `${tr('notifScheduleNearTitle')} (${d.minutes_left || 15} ${tr('startsInMin')})`,
                  `${d.pickup_address || ''} → ${d.destination_address || ''}`,
                  'amber'
                );
                break;
              case 'schedule_time_reached':
                pushToast(
                  tr('notifScheduleDueTitle'),
                  `${d.pickup_address || ''} → ${d.destination_address || ''}`,
                  'sky'
                );
                break;
              default:
                break;
            }
          } catch {
            // ignore non-JSON frames
          }
        };

        socket.onclose = () => {
          clearInterval(pingTimerRef.current);
          if (isUnmounted) return;
          setWsStatus('reconnecting');
          const delayMs = Math.min(15000, 1000 * Math.pow(2, retryRef.current));
          retryRef.current += 1;
          clearTimeout(reconnectTimerRef.current);
          reconnectTimerRef.current = setTimeout(connect, delayMs);
        };

        socket.onerror = () => {
          socket.close();
        };
      } catch {
        setWsStatus('reconnecting');
      }
    };

    connect();

    return () => {
      isUnmounted = true;
      clearTimeout(reconnectTimerRef.current);
      clearInterval(pingTimerRef.current);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [user, pushToast]);

  const toneClasses = {
    emerald: 'border-emerald-200 bg-white text-slate-800',
    amber: 'border-amber-200 bg-amber-50 text-amber-900',
    sky: 'border-sky-200 bg-sky-50 text-sky-900',
    rose: 'border-rose-200 bg-rose-50 text-rose-900',
  };

  return (
    <NotificationContext.Provider value={{ wsStatus, lastEvent, pushToast }}>
      {children}

      {/* Real-time Toast Stack */}
      {toasts.length > 0 && (
        <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2.5 max-w-sm w-[calc(100vw-2rem)]">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`rounded-2xl border shadow-lg px-4 py-3 flex items-start gap-3 transition ${
                toneClasses[toast.tone] || toneClasses.emerald
              }`}
            >
              <div className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0 mt-0.5">
                <Bell className="w-4 h-4" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-extrabold leading-snug">{toast.title}</p>
                {toast.body && (
                  <p className="text-[11px] opacity-80 mt-0.5 break-words">{toast.body}</p>
                )}
              </div>
              <button
                onClick={() => dismissToast(toast.id)}
                className="opacity-60 hover:opacity-100 p-0.5"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  const ctx = useContext(NotificationContext);
  if (!ctx) throw new Error('useNotifications must be used inside NotificationProvider');
  return ctx;
}
