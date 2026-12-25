import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Download,
  Heart,
  MapPin,
  PhoneCall,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

export default function LandingPage() {
  const { lang } = useLanguage();
  const isMy = lang === 'my';

  const features = [
    {
      icon: Heart,
      title: isMy ? 'ယုံကြည်ရသော ယာဉ်မောင်း' : 'Trusted Local Drivers',
      desc: isMy
        ? 'မိမိနှစ်သက်ရာ ယာဉ်မောင်းကို Favorite သိမ်းထားပြီး တစ်ချက်နှိပ် ပြန်ခေါ်နိုင်ပါသည်။'
        : 'Save familiar, verified drivers and rebook them in one tap instead of random strangers.',
    },
    {
      icon: MapPin,
      title: isMy ? 'Login မလိုဘဲ Live ကြည့်နိုင်' : 'Zero-Login Live Tracking',
      desc: isMy
        ? 'Share Link (/track) တစ်ချက်ပို့ရုံဖြင့် မိသားစုက ခရီးစဉ်ကို Live ကြည့်နိုင်ပါသည်။'
        : 'Share a single tracking link so family members can follow any ride live with no account.',
    },
    {
      icon: CalendarClock,
      title: isMy ? 'အချိန်မထပ် ကြိုတင်ချိန်းဆိုမှု' : 'Conflict-Free Scheduling',
      desc: isMy
        ? 'ကြိုတင်ချိန်းဆိုချိန် မထပ်အောင် ထိန်းပေးပြီး ၁၅ မိနစ်အလို အလိုအလျောက် သတိပေးပါသည်။'
        : 'Driver schedule queues with overlap protection and automated 15-minute reminders.',
    },
    {
      icon: PhoneCall,
      title: isMy ? 'Offline ဖုန်းဆက်ခေါ်နိုင်မှု' : 'Offline Call Directory',
      desc: isMy
        ? 'အင်တာနက်ပြတ်နေချိန်မှာတောင် ယာဉ်အမျိုးအစားအလိုက် ဖုန်းတိုက်ရိုက်ခေါ်နိုင်ပါသည်။'
        : 'Cached verified drivers by category let you call directly even when mobile data drops.',
    },
    {
      icon: AlertTriangle,
      tone: 'rose',
      title: isMy ? 'Live Accident Detection & SOS' : 'Live Accident Detection & SOS',
      desc: isMy
        ? 'Gyroscope နှင့် Server Map/Time Watchdog ဖြင့် ယာဉ်မတော်တဆမှု ဖမ်းမိပါက ၃၀ စက္ကန့် Vibrate Countdown ဖြင့် Admin နှင့် မိသားစုထံ အရေးပေါ် SOS ပို့ပေးပါသည်။'
        : 'Phone Gyroscope/Accelerometer (30s vibrating countdown) + Server route/time watchdog alerts Admin & Family instantly.',
    },
    {
      icon: ShieldCheck,
      title: isMy ? 'နှစ်ဖက်အတည်ပြု ခရီးစဉ်လုံခြုံရေး' : 'Dual-Confirmation Safety',
      desc: isMy
        ? 'ယာဉ်မောင်းက အဆင့်ပြောင်းတိုင်း ခရီးသည် Confirm နှိပ်မှ Progress တက်သည့်စနစ် (သို့) ယာဉ်မောင်းတိုက်ရိုက်ကို ရွေးချယ်နိုင်ပါသည်။'
        : 'Choose Dual-Confirmation (customer confirms every trip stage) or Driver Direct mode on every ride.',
    },
  ];

  const vehicles = [
    {
      emoji: '🏍️',
      name: isMy ? 'ဆိုင်ကယ်တက္ကစီ' : 'Motorcycle Taxi',
      cap: isMy ? '၁ ဦး' : '1 Passenger',
      price: '1,500 MMK + 500/km',
    },
    {
      emoji: '🛺',
      name: isMy ? 'သုံးဘီး (Oway)' : 'Three-Wheeler (Oway)',
      cap: isMy ? '၄ ဦး' : '4 Passengers',
      price: '2,500 MMK + 700/km',
    },
    {
      emoji: '🚕',
      name: isMy ? 'တက္ကစီ (Taxi)' : 'Local Taxi',
      cap: isMy ? '၅ ဦး' : '5 Passengers',
      price: '4,000 MMK + 1,000/km',
    },
  ];

  return (
    <div className="bg-[#f8fafc] text-slate-900">
      {/* Hero Section */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-12 pb-14">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                {isMy
                  ? 'တောင်ငူမြို့ ယုံကြည်စိတ်ချရသော ခရီးသွားစနစ်'
                  : 'Trust-First Safe Mobility for Taungoo City'}
              </span>
            </div>

            <h1 className={`font-extrabold tracking-tight text-slate-900 ${isMy ? 'text-2xl sm:text-4xl leading-[1.85]' : 'text-3xl sm:text-5xl leading-tight'}`}>
              {isMy ? (
                <span className="flex flex-col gap-2.5">
                  <span>
                    တောင်ငူမြို့တွင်း <span className="text-emerald-600">လုံခြုံမြန်ဆန်</span>
                  </span>
                  <span>စိတ်ချရသော ခရီးစဉ်များ</span>
                </span>
              ) : (
                <>
                  Simple, Safe &amp; <span className="text-emerald-600">Trusted Rides</span> Across Taungoo
                </>
              )}
            </h1>

            <p className="text-sm sm:text-base text-slate-500 max-w-xl leading-relaxed">
              {isMy
                ? 'ဆိုင်ကယ်၊ သုံးဘီး (Oway) နှင့် Taxi များကို ဈေးနှုန်းပွင့်လင်းမြင်သာစွာ ချက်ချင်းခေါ်ယူနိုင်သလို ကြိုတင်ချိန်းဆိုခြင်း၊ မိသားစု Live ကြည့်ခြင်းနှင့် Offline ဖုန်းခေါ်ခြင်းတို့ကို တစ်နေရာတည်းတွင် အသုံးပြုနိုင်ပါသည်။'
                : 'Book verified local Motorcycle, Oway Three-Wheeler, and Taxi rides with upfront fixed fares, conflict-free scheduling, zero-login family live tracking, and offline call fallback.'}
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                to="/login"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow-sm transition"
              >
                <span>{isMy ? 'အကောင့်ဝင်ပြီး စတင်ရန်' : 'Sign In & Book Now'}</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/register"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-sm font-bold transition"
              >
                <span>{isMy ? 'အကောင့်အသစ် ဖွင့်ရန်' : 'Create Account'}</span>
              </Link>
            </div>
          </div>

          {/* Hero Visual + Minimalist App Download Card */}
          <div className="lg:col-span-5 space-y-4">
            <div className="overflow-hidden rounded-3xl border border-slate-200/80 shadow-sm bg-white">
              <img
                src="/images/hero_taungoo.jpg"
                alt="GoTaungoo Local Mobility"
                className="w-full h-48 sm:h-52 object-cover"
              />
            </div>

            <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-6 space-y-4">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                  <Smartphone className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    {isMy ? 'GoTaungoo Android App' : 'Download Android App'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {isMy
                      ? 'ခရီးသည်နှင့် ယာဉ်မောင်း နှစ်မျိုးလုံးသုံးနိုင်သော Single APK'
                      : 'Single APK for both Customers & Local Drivers'}
                  </p>
                </div>
              </div>

              <div className="rounded-2xl bg-slate-50 border border-slate-100 p-4 space-y-2 text-xs text-slate-600">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{isMy ? 'တောင်ငူမြေပုံအစစ် + Native Android GPS' : 'Interactive Taungoo Map + Native Android GPS'}</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{isMy ? 'Offline ယာဉ်မောင်း ဖုန်းခေါ်စာရင်း ပါဝင်ပြီး' : 'Built-in Offline Driver Call Directory'}</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{isMy ? 'Gyroscope Accident Detection + 30s SOS Vibration' : 'Live Accident Detection (Gyroscope + 30s SOS)'}</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{isMy ? 'Dark Mode နှင့် EN / မြန်မာ ဘာသာစကား ၂ မျိုး' : 'Light / Dark Mode + EN / Myanmar UI'}</span>
                </div>
              </div>

              <a
                href="/downloads/GoTaungoo.apk"
                download="GoTaungoo.apk"
                className="w-full inline-flex items-center justify-center gap-2 py-3.5 px-5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow-sm transition"
              >
                <Download className="w-4 h-4" />
                <span>{isMy ? 'Android APK ဒေါင်းလုဒ်လုပ်မည် (v1.0.5)' : 'Download Android APK (v1.0.5)'}</span>
              </a>

              <p className="text-[11px] text-center text-slate-400">
                GoTaungoo.apk · Android 8.0+ · ~52 MB
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Transparent Pricing Strip */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 pb-12">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {vehicles.map((v) => (
            <div
              key={v.name}
              className="bg-white rounded-3xl border border-slate-200/80 p-5 flex items-center justify-between gap-4 shadow-sm"
            >
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-emerald-50 flex items-center justify-center text-2xl">
                  {v.emoji}
                </div>
                <div>
                  <p className="text-sm font-extrabold text-slate-900">{v.name}</p>
                  <p className="text-xs text-slate-400">{v.cap}</p>
                </div>
              </div>
              <span className="text-xs font-extrabold text-emerald-700 bg-emerald-50 px-3 py-1.5 rounded-full">
                {v.price}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Why GoTaungoo (Minimalist 4-Card Grid) */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 pb-16">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-6">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-600">
              {isMy ? 'ဘာကြောင့် GoTaungoo လဲ?' : 'Why GoTaungoo'}
            </p>
            <h2 className={`font-extrabold text-slate-900 mt-1 ${isMy ? 'text-xl sm:text-2xl leading-[1.5]' : 'text-2xl'}`}>
              {isMy ? 'တောင်ငူမြို့အတွက် သီးသန့်ဖန်တီးထားသောစနစ်' : 'Built Differently for Taungoo'}
            </h2>
          </div>
          <Link to="/about" className="text-xs font-bold text-emerald-600 hover:text-emerald-700">
            {isMy ? 'ကျွန်ုပ်တို့အကြောင်း ပိုမိုဖတ်ရန် →' : 'Learn more about us →'}
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {features.map((f) => {
            const Icon = f.icon;
            const isRose = f.tone === 'rose';
            return (
              <div
                key={f.title}
                className={`bg-white rounded-3xl border p-5 space-y-3 shadow-sm ${
                  isRose ? 'border-rose-200/80' : 'border-slate-200/80'
                }`}
              >
                <div
                  className={`w-10 h-10 rounded-2xl flex items-center justify-center ${
                    isRose ? 'bg-rose-50 text-rose-600' : 'bg-emerald-50 text-emerald-600'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="text-sm font-extrabold text-slate-900">{f.title}</h3>
                <p className="text-xs text-slate-500 leading-relaxed">{f.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Minimal Footer */}
      <footer className="border-t border-slate-200/80 bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <div className="flex items-center gap-2 font-bold text-slate-700">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>GoTaungoo · Safe &amp; Trusted Local Mobility</span>
          </div>
          <div className="flex items-center gap-5 font-semibold">
            <Link to="/about" className="hover:text-emerald-600 transition">
              {isMy ? 'ကျွန်ုပ်တို့အကြောင်း' : 'About Us'}
            </Link>
            <Link to="/contact" className="hover:text-emerald-600 transition">
              {isMy ? 'ဆက်သွယ်ရန်' : 'Contact Us'}
            </Link>
            <a href="/downloads/GoTaungoo.apk" download="GoTaungoo.apk" className="hover:text-emerald-600 transition">
              {isMy ? 'App ဒေါင်းလုဒ်' : 'Download APK'}
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
