import { Link } from 'react-router-dom';
import { Award, CheckCircle2, Download, ShieldCheck, Users } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

export default function AboutPage() {
  const { lang } = useLanguage();
  const isMy = lang === 'my';

  const pillars = [
    {
      title: isMy ? 'လိုင်စင်နှင့် ယာဉ် စိစစ်အတည်ပြုမှု' : 'Verified License & Vehicle Compliance',
      desc: isMy
        ? 'ယာဉ်မောင်းလိုင်စင်အမျိုးအစား (A/B/C/D/E) နှင့် ယာဉ်အမျိုးအစား ကိုက်ညီမှုကို စနစ်က အလိုအလျောက် စစ်ဆေးပြီး Admin ခွင့်ပြုချက်ရမှသာ ဝန်ဆောင်မှုပေးနိုင်ပါသည်။'
        : 'Automated license-class-to-vehicle enforcement and admin KYC review via a JWT-protected private document vault.',
    },
    {
      title: isMy ? 'Double Booking ကင်းစင်သော စနစ်' : 'Zero Double-Booking Reliability',
      desc: isMy
        ? 'PostgreSQL Transaction Locking နှင့် Schedule Overlap Blocker များဖြင့် ခရီးစဉ်အချိန်ထပ်ခြင်းနှင့် လွဲမှားခြင်းများကို ကာကွယ်ထားပါသည်။'
        : 'PostgreSQL row-level locking and driver schedule overlap guards prevent conflicting bookings and last-minute cancellations.',
    },
    {
      title: isMy ? 'အင်တာနက်မရှိချိန်ပါ အသုံးပြုနိုင်မှု' : 'Offline-Resilient Community Design',
      desc: isMy
        ? 'အင်တာနက်လိုင်းပြတ်တောက်ချိန်တွင်ပင် ယာဉ်အမျိုးအစားအလိုက် ယာဉ်မောင်းဖုန်းနံပါတ်များကို တိုက်ရိုက်ခေါ်ဆိုနိုင်ပါသည်။'
        : 'Cached verified driver phone directories ensure Taungoo residents can still connect with local drivers even without mobile data.',
    },
  ];

  const team = [
    'Mg Phyoe Gyi',
    'Mg Ravi Ki Soe',
    'Mg Hlaing Wai Thaw',
    'Ma Nan Thaw Tar Lwin',
    'Ma Nay Chi Lin',
    'Ma Myat Noe Wai',
  ];

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-12 space-y-10">
      {/* Header */}
      <div className="text-center max-w-2xl mx-auto space-y-3">
        <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">
          <ShieldCheck className="w-3.5 h-3.5" />
          {isMy ? 'ကျွန်ုပ်တို့အကြောင်း' : 'About GoTaungoo'}
        </span>
        <h1 className={`font-extrabold text-slate-900 ${isMy ? 'text-2xl sm:text-3xl leading-[1.55]' : 'text-3xl sm:text-4xl leading-tight'}`}>
          {isMy
            ? 'တောင်ငူမြို့အတွက် ယုံကြည်စိတ်ချရသော ခရီးသွားကွန်ရက်'
            : 'Trust-First Local Mobility for Taungoo City'}
        </h1>
        <p className="text-sm sm:text-base text-slate-500 leading-relaxed">
          {isMy
            ? 'GoTaungoo သည် တောင်ငူမြို့နေ ပြည်သူများ၊ မိသားစုများနှင့် ဒေသခံယာဉ်မောင်းများအကြား လုံခြုံပြီး ဈေးနှုန်းပွင့်လင်းမြင်သာသော သယ်ယူပို့ဆောင်ရေးစနစ်တစ်ခု ဖန်တီးရန် ရည်ရွယ်တည်ဆောက်ထားပါသည်။'
            : 'GoTaungoo connects Taungoo residents, families, and visitors with verified local Motorcycle, Oway Three-Wheeler, and Taxi drivers through transparent fares, live family tracking, and reliable scheduling.'}
        </p>
      </div>

      {/* Hero Visual Banner */}
      <div className="overflow-hidden rounded-3xl border border-slate-200/80 shadow-sm bg-white">
        <img
          src="/images/about_taungoo.jpg"
          alt="GoTaungoo Trusted Community Drivers"
          className="w-full h-56 sm:h-72 object-cover"
        />
      </div>

      {/* Vision & Mission */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-sm space-y-2.5">
          <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <Award className="w-5 h-5" />
          </div>
          <h2 className="text-base font-extrabold text-slate-900">
            {isMy ? 'ကျွန်ုပ်တို့၏ ရည်မှန်းချက် (Vision)' : 'Our Vision'}
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
            {isMy
              ? 'မြန်မာနိုင်ငံရှိ မြို့ငယ်များ၏ နေ့စဉ်သယ်ယူပို့ဆောင်ရေးကို လုံခြုံ၊ ပွင့်လင်းမြင်သာပြီး လူတိုင်းအလွယ်တကူ အသုံးပြုနိုင်သော Digital စနစ်သို့ မြှင့်တင်ပေးရန်။'
              : 'To transform informal regional-city transit into a safe, transparent, trust-driven digital mobility ecosystem accessible to everyone.'}
          </p>
        </div>

        <div className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-sm space-y-2.5">
          <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <Users className="w-5 h-5" />
          </div>
          <h2 className="text-base font-extrabold text-slate-900">
            {isMy ? 'ကျွန်ုပ်တို့၏ တာဝန် (Mission)' : 'Our Mission'}
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
            {isMy
              ? 'ခရီးသည်များအတွက် စိတ်ချရသော ခရီးစဉ်နှင့် ဒေသခံယာဉ်မောင်းများအတွက် တရားမျှတသော ဝင်ငွေရရှိစေမည့် နည်းပညာဖြေရှင်းချက်များ ပေးအပ်ရန်။'
              : 'Empower local drivers with conflict-free scheduling and fair earnings while giving families peace of mind on every trip.'}
          </p>
        </div>
      </div>

      {/* Pillars */}
      <div className="bg-white rounded-3xl border border-slate-200/80 p-6 sm:p-8 shadow-sm space-y-5">
        <h2 className="text-lg font-extrabold text-slate-900">
          {isMy ? 'အဓိက အားသာချက်များ' : 'Core Engineering & Safety Pillars'}
        </h2>
        <div className="space-y-4">
          {pillars.map((p) => (
            <div key={p.title} className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-bold text-slate-900">{p.title}</h3>
                <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{p.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Team 10 */}
      <div className="bg-white rounded-3xl border border-slate-200/80 p-6 sm:p-8 shadow-sm space-y-4">
        <h2 className="text-lg font-extrabold text-slate-900">
          {isMy ? 'တည်ဆောက်သူအဖွဲ့ — Team 10' : 'Built By — Team 10'}
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {team.map((name) => (
            <div
              key={name}
              className="px-4 py-3 rounded-2xl bg-slate-50 border border-slate-100 text-xs sm:text-sm font-bold text-slate-700"
            >
              {name}
            </div>
          ))}
        </div>
      </div>

      {/* CTA */}
      <div className="flex flex-wrap items-center justify-center gap-3">
        <a
          href="/downloads/GoTaungoo.apk"
          download="GoTaungoo.apk"
          className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow-sm transition"
        >
          <Download className="w-4 h-4" />
          <span>{isMy ? 'Android APK ဒေါင်းလုဒ်လုပ်မည်' : 'Download Android APK'}</span>
        </a>
        <Link
          to="/contact"
          className="px-6 py-3 rounded-full bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-sm font-bold transition"
        >
          {isMy ? 'ဆက်သွယ်ရန်' : 'Contact Us'}
        </Link>
      </div>
    </div>
  );
}
