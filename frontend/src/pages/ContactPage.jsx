import { useState } from 'react';
import { CheckCircle2, Clock, Mail, MapPin, Phone, Send } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

export default function ContactPage() {
  const { lang } = useLanguage();
  const isMy = lang === 'my';

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!name.trim() || !message.trim()) return;
    setSent(true);
    setName('');
    setPhone('');
    setMessage('');
  };

  const infoCards = [
    {
      icon: MapPin,
      title: isMy ? 'တည်နေရာ' : 'Location',
      value: isMy ? 'တောင်ငူမြို့၊ ပဲခူးတိုင်းဒေသကြီး' : 'Taungoo City, Bago Region, Myanmar',
    },
    {
      icon: Phone,
      title: isMy ? 'ဖုန်းနံပါတ်' : 'Support Phone',
      value: '09-111-111-111',
    },
    {
      icon: Mail,
      title: 'Email',
      value: 'support@gotaungoo.com',
    },
    {
      icon: Clock,
      title: isMy ? 'ဝန်ဆောင်မှုအချိန်' : 'Service Hours',
      value: isMy ? 'နေ့စဉ် ၂၄ နာရီ (24/7)' : 'Daily 24/7 Support',
    },
  ];

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-12 space-y-10">
      <div className="text-center max-w-xl mx-auto space-y-2.5">
        <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">
          {isMy ? 'ဆက်သွယ်ရန်' : 'Contact Us'}
        </span>
        <h1 className={`font-extrabold text-slate-900 ${isMy ? 'text-2xl sm:text-3xl leading-[1.55]' : 'text-3xl leading-tight'}`}>
          {isMy ? 'ကျွန်ုပ်တို့နှင့် ဆက်သွယ်ပါ' : 'Get in Touch with GoTaungoo'}
        </h1>
        <p className="text-sm text-slate-500">
          {isMy
            ? 'ယာဉ်မောင်းလျှောက်ထားခြင်း၊ ခရီးစဉ်အကူအညီနှင့် အကြံပြုချက်များအတွက် အချိန်မရွေး ဆက်သွယ်နိုင်ပါသည်။'
            : 'Questions about rides, driver onboarding, or feedback? Reach out anytime.'}
        </p>
      </div>

      {/* Visual Support Banner */}
      <div className="overflow-hidden rounded-3xl border border-slate-200/80 shadow-sm bg-emerald-50/40">
        <img
          src="/images/contact_support.svg"
          alt="GoTaungoo 24/7 Support"
          className="w-full h-48 sm:h-60 object-cover"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3.5">
          {infoCards.map((c) => {
            const Icon = c.icon;
            return (
              <div
                key={c.title}
                className="bg-white rounded-3xl border border-slate-200/80 p-4 flex items-center gap-3.5 shadow-sm"
              >
                <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                  <Icon className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs text-slate-400 font-semibold">{c.title}</p>
                  <p className="text-sm font-bold text-slate-800">{c.value}</p>
                </div>
              </div>
            );
          })}
        </div>

        <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200/80 p-6 sm:p-7 shadow-sm">
          {sent ? (
            <div className="py-10 text-center space-y-3">
              <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
              <h2 className="text-lg font-extrabold text-slate-900">
                {isMy ? 'မက်ဆေ့ချ် ပေးပို့ပြီးပါပြီ!' : 'Message Sent Successfully!'}
              </h2>
              <p className="text-xs sm:text-sm text-slate-500">
                {isMy
                  ? 'ကျွန်ုပ်တို့အဖွဲ့မှ အမြန်ဆုံး ပြန်လည်ဆက်သွယ်ပေးပါမည်။'
                  : 'Thank you for reaching out. Our Taungoo support team will respond shortly.'}
              </p>
              <button
                type="button"
                onClick={() => setSent(false)}
                className="px-5 py-2 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold hover:bg-emerald-100 transition"
              >
                {isMy ? 'နောက်ထပ်မက်ဆေ့ချ် ပို့ရန်' : 'Send Another Message'}
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <h2 className="text-base font-extrabold text-slate-900">
                {isMy ? 'မက်ဆေ့ချ် ပေးပို့ရန်' : 'Send Us a Message'}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1.5">
                    {isMy ? 'အမည်' : 'Your Name'}
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={isMy ? 'သင့်အမည်...' : 'Full name'}
                    className="w-full px-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1.5">
                    {isMy ? 'ဖုန်းနံပါတ်' : 'Phone Number'}
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="09xxxxxxxxx"
                    className="w-full px-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm outline-none focus:border-emerald-500"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1.5">
                  {isMy ? 'မက်ဆေ့ချ်' : 'Message'}
                </label>
                <textarea
                  rows={4}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder={isMy ? 'သိလိုသည်များ ရေးသားပါ...' : 'How can we help you?'}
                  className="w-full px-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-sm outline-none focus:border-emerald-500"
                />
              </div>
              <button
                type="submit"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow-sm transition"
              >
                <Send className="w-4 h-4" />
                <span>{isMy ? 'ပေးပို့မည်' : 'Send Message'}</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
