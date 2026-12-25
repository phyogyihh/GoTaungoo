import { Check } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

const ORDER = ['pending', 'accepted', 'driver_arrived', 'in_progress', 'completed'];

export default function BookingTimeline({ status }) {
  const { t } = useLanguage();
  const currentIdx = ORDER.indexOf(status);
  if (currentIdx < 0) return null;

  return (
    <div className="w-full pt-3">
      <div className="grid grid-cols-5 gap-1">
        {ORDER.map((stepKey, idx) => {
          const done = idx < currentIdx;
          const active = idx === currentIdx;
          return (
            <div key={stepKey} className="flex flex-col items-center text-center gap-1.5">
              <div className="w-full flex items-center">
                <div
                  className={`h-1 flex-1 rounded-full ${
                    idx === 0 ? 'bg-transparent' : idx <= currentIdx ? 'bg-emerald-500' : 'bg-slate-200'
                  }`}
                />
                <div
                  className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 transition ${
                    done
                      ? 'bg-emerald-600 text-white'
                      : active
                      ? 'bg-emerald-600 text-white ring-4 ring-emerald-100'
                      : 'bg-slate-200 text-slate-500'
                  }`}
                >
                  {done ? <Check className="w-3.5 h-3.5" /> : idx + 1}
                </div>
                <div
                  className={`h-1 flex-1 rounded-full ${
                    idx === ORDER.length - 1
                      ? 'bg-transparent'
                      : idx < currentIdx
                      ? 'bg-emerald-500'
                      : 'bg-slate-200'
                  }`}
                />
              </div>
              <span
                className={`text-[10px] font-semibold leading-tight ${
                  active ? 'text-emerald-700 font-bold' : done ? 'text-slate-600' : 'text-slate-400'
                }`}
              >
                {t(`status_${stepKey}`)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
