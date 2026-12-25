import { useLanguage } from '../context/LanguageContext';

const STYLES = {
  pending: 'bg-amber-50 text-amber-700',
  accepted: 'bg-sky-50 text-sky-700',
  driver_arrived: 'bg-indigo-50 text-indigo-700',
  in_progress: 'bg-violet-50 text-violet-700',
  completed: 'bg-emerald-50 text-emerald-700',
  cancelled: 'bg-rose-50 text-rose-600',
  approved: 'bg-emerald-50 text-emerald-700',
  rejected: 'bg-rose-50 text-rose-600',
  manual: 'bg-slate-100 text-slate-600',
  smart: 'bg-teal-50 text-teal-700',
};

export default function StatusBadge({ status }) {
  const { t } = useLanguage();
  const cls = STYLES[status] || 'bg-slate-100 text-slate-600';
  const label = t(`status_${status}`);
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${cls}`}>
      {label !== `status_${status}` ? label : status}
    </span>
  );
}
