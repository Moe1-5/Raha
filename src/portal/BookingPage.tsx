import { useEffect, useState } from 'react';
import { ArrowLeft, BedDouble, CheckCircle2, Clock3, CreditCard, Headphones, MapPin, Search, ShieldCheck } from 'lucide-react';
import { Brand } from '../components/Brand';
import type { Language } from '../i18n';
import { api, localDay, sar, type Booking, type Hotel, type RoomType } from './api';

type Quote = { available: boolean; totalHalalas: number | null; nights: { date: string; available: number; priceHalalas: number | null }[] };
type Checkout = { id: string; clientToken: string; amountHalalas: number; expiresAt: string; mode: 'mock' | 'moyasar' | 'unconfigured'; publishableKey?: string };
type Confirmation = { status: string; bookingId?: string; accessToken?: string };
type MoyasarWindow = Window & { Moyasar?: { init: (config: Record<string, unknown>) => void } };

const content = {
  ar: { title: 'احجز إقامتك', intro: 'تحقق من توفر الغرف والأسعار مباشرة. بعد الدفع، لأي طلب إلغاء أو تغيير تواصل مع خدمة العملاء.', hotel: 'الفندق', room: 'نوع الغرفة', checkIn: 'الوصول', checkOut: 'المغادرة', rooms: 'الغرف', guests: 'الضيوف', search: 'تحقق من التوفر', available: 'متوفر', unavailable: 'لا توجد غرف متاحة لهذه التواريخ', guestName: 'الاسم الكامل', guestEmail: 'البريد الإلكتروني', guestPhone: 'رقم الهاتف', pay: 'متابعة إلى الدفع', demo: 'تأكيد حجز تجريبي (دون دفع)', total: 'الإجمالي', confirmation: 'تم تأكيد الحجز', review: 'تم استلام الدفع، والحجز قيد المراجعة اليدوية. يرجى التواصل مع الدعم ولا تعاود الدفع.', pending: 'لم يتم تأكيد الدفع بعد.', booking: 'رقم الحجز', support: 'راسل خدمة العملاء', send: 'إرسال', supportNote: 'بعد الدفع لا يمكن الإلغاء من الموقع. أرسل طلبك إلى خدمة العملاء؛ يصل مباشرة إلى الإدارة.', back: 'العودة للموقع', noHotels: 'لا توجد فنادق متاحة للحجز بعد. لا يمكن الحجز حتى تحدد الإدارة الأسعار والغرف.', expired: 'انتهت صلاحية العرض. ابدأ البحث مجددًا.', secure: 'الدفع يتم عبر مزود الدفع، ولا نخزن تفاصيل البطاقة.' },
  en: { title: 'Book your stay', intro: 'Check live rooms and rates. After payment, contact customer support for any change or cancellation request.', hotel: 'Hotel', room: 'Room type', checkIn: 'Check-in', checkOut: 'Check-out', rooms: 'Rooms', guests: 'Guests', search: 'Check availability', available: 'Available', unavailable: 'No rooms available for these dates', guestName: 'Full name', guestEmail: 'Email', guestPhone: 'Phone number', pay: 'Continue to payment', demo: 'Confirm demo booking (no payment)', total: 'Total', confirmation: 'Booking confirmed', review: 'Payment received but this booking needs manual review. Please contact support and do not pay again.', pending: 'Payment has not been confirmed yet.', booking: 'Booking reference', support: 'Contact customer support', send: 'Send', supportNote: 'After payment, cancellation is not available on the site. Your request goes directly to our admin team.', back: 'Back to website', noHotels: 'No hotels are bookable yet. An admin must set up real rooms, rates and availability.', expired: 'This quote has expired. Please search again.', secure: 'Card details go to the payment provider; we do not store them.' },
  tr: { title: 'Konaklamanızı ayırtın', intro: 'Müsait odaları ve fiyatları kontrol edin. Ödeme sonrası değişiklik veya iptal için müşteri hizmetlerine başvurun.', hotel: 'Otel', room: 'Oda tipi', checkIn: 'Giriş', checkOut: 'Çıkış', rooms: 'Oda', guests: 'Misafir', search: 'Müsaitliği kontrol et', available: 'Müsait', unavailable: 'Bu tarihlerde müsait oda yok', guestName: 'Ad soyad', guestEmail: 'E-posta', guestPhone: 'Telefon', pay: 'Ödemeye devam et', demo: 'Demo rezervasyonu onayla (ödeme yok)', total: 'Toplam', confirmation: 'Rezervasyon onaylandı', review: 'Ödeme alındı ancak rezervasyon manuel incelemede. Lütfen destekle iletişime geçin ve tekrar ödeme yapmayın.', pending: 'Ödeme henüz onaylanmadı.', booking: 'Rezervasyon numarası', support: 'Müşteri desteği', send: 'Gönder', supportNote: 'Ödeme sonrası siteden iptal yapılamaz. Talebiniz doğrudan yönetime iletilir.', back: 'Siteye dön', noHotels: 'Henüz rezervasyona açık otel yok. Yönetici gerçek oda ve fiyat bilgilerini tanımlamalıdır.', expired: 'Teklifin süresi doldu. Yeniden arayın.', secure: 'Kart bilgileri ödeme sağlayıcısına gider; biz saklamayız.' }
} as const;

const uiText = {
  ar: { find: 'عرض حجزي', newRequest: 'طلب جديد', admin: 'دعم رحلة الراحة', you: 'أنت', guestDetails: 'بيانات النزيل', notConfigured: 'الحجز الإلكتروني غير متاح حاليًا. يرجى التواصل عبر واتساب.', validUntil: 'صالح حتى', missingToken: 'لا يحتوي هذا المتصفح على رمز الدخول الخاص بهذا الحجز. تواصل مع الدعم برقم الحجز.', invalidDates: 'يجب أن تكون المغادرة بعد الوصول.', callbackLost: 'انتهت جلسة الدفع في هذا المتصفح. تواصل مع الدعم مع رقم عملية الدفع.', paymentFormFailed: 'تعذر تحميل نموذج الدفع. لا تكرر دفعًا مكتملًا؛ تواصل مع الدعم.' },
  en: { find: 'Find booking', newRequest: 'New request', admin: 'Raha support', you: 'You', guestDetails: 'Guest details', notConfigured: 'Online checkout is not configured yet. Please use WhatsApp for now.', validUntil: 'Valid until', missingToken: 'This browser does not have the private access token for that booking. Contact support with your reference.', invalidDates: 'Check-out must be after check-in.', callbackLost: 'Checkout session is unavailable in this browser. Contact support with your payment reference.', paymentFormFailed: 'Payment form could not load. Do not retry a completed payment; contact support.' },
  tr: { find: 'Rezervasyonumu bul', newRequest: 'Yeni talep', admin: 'Raha desteği', you: 'Siz', guestDetails: 'Misafir bilgileri', notConfigured: 'Online ödeme henüz hazır değil. Lütfen WhatsApp üzerinden iletişime geçin.', validUntil: 'Son geçerlilik', missingToken: 'Bu tarayıcıda rezervasyon erişim kodu yok. Rezervasyon numaranızla desteğe başvurun.', invalidDates: 'Çıkış tarihi girişten sonra olmalıdır.', callbackLost: 'Bu tarayıcıda ödeme oturumu bulunamadı. Ödeme numaranızla desteğe başvurun.', paymentFormFailed: 'Ödeme formu yüklenemedi. Tamamlanmış ödemeyi tekrar etmeyin; desteğe başvurun.' }
} as const;

const field = 'min-h-12 w-full rounded-2xl border border-coffee/15 bg-white px-4 py-3 text-coffee-deep outline-none focus:border-teal focus:ring-2 focus:ring-teal/15';
const label = 'grid gap-1.5 text-sm font-bold text-coffee';
const panel = 'rounded-3xl border border-coffee/10 bg-paper p-5 shadow-card sm:p-7';

export function BookingPage() {
  const [language, setLanguage] = useState<Language>(() => { const value = localStorage.getItem('rihlat-language'); return value === 'tr' || value === 'en' ? value : 'ar'; });
  const t = content[language];
  const ui = uiText[language];
  const [hotels, setHotels] = useState<Hotel[]>([]);
  const [hotelId, setHotelId] = useState('');
  const [roomTypeId, setRoomTypeId] = useState('');
  const [checkIn, setCheckIn] = useState(localDay(1));
  const [checkOut, setCheckOut] = useState(localDay(2));
  const [rooms, setRooms] = useState(1);
  const [guests, setGuests] = useState(2);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [guestName, setGuestName] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [checkout, setCheckout] = useState<Checkout | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [support, setSupport] = useState('');
  const [threadId, setThreadId] = useState('');
  const [threads, setThreads] = useState<{ id: string; status: string; createdAt: string }[]>([]);
  const [messages, setMessages] = useState<{ id: string; senderKind: string; message: string; createdAt: string }[]>([]);
  const [lookupId, setLookupId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [configuredMode, setConfiguredMode] = useState<string>('unconfigured');
  const selectedHotel = hotels.find(h => h.id === hotelId);
  const selectedRoom = selectedHotel?.roomTypes?.find(r => r.id === roomTypeId);
  const name = (item: Hotel | RoomType) => language === 'ar' ? item.nameAr : language === 'tr' ? item.nameTr : item.nameEn;
  const cityName = (city: string) => city === 'makkah' ? (language === 'ar' ? 'مكة' : language === 'tr' ? 'Mekke' : 'Makkah') : (language === 'ar' ? 'المدينة' : language === 'tr' ? 'Medine' : 'Madinah');

  useEffect(() => { document.documentElement.lang = language; document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr'; document.title = `${content[language].title} | Rihlat Al Raha`; localStorage.setItem('rihlat-language', language); }, [language]);
  useEffect(() => {
    Promise.all([api<{ hotels: Hotel[] }>('/v1/hotels'), api<{ mode: string }>('/v1/checkout/config')])
      .then(([catalog, config]) => { setHotels(catalog.hotels.filter(h => h.roomTypes?.length)); setConfiguredMode(config.mode); })
      .catch(e => setError(e.message)).finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    if (!confirmation?.bookingId || !confirmation.accessToken) return;
    api<{ threads: { id: string; status: string; createdAt: string }[] }>(`/v1/bookings/${confirmation.bookingId}/support`, { token: confirmation.accessToken })
      .then(result => setThreads(result.threads)).catch(e => setError(e.message));
  }, [confirmation]);
  useEffect(() => {
    if (!confirmation?.bookingId || !confirmation.accessToken || !threadId) return;
    api<{ messages: { id: string; senderKind: string; message: string; createdAt: string }[] }>(`/v1/bookings/${confirmation.bookingId}/support/${threadId}`, { token: confirmation.accessToken })
      .then(result => setMessages(result.messages)).catch(e => setError(e.message));
  }, [confirmation, threadId]);
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const checkoutId = query.get('checkout');
    const paymentId = query.get('id');
    if (!checkoutId) return;
    const token = sessionStorage.getItem(`raha-checkout:${checkoutId}`);
    if (!token) { setError(ui.callbackLost); return; }
    setBusy(true);
    const action = paymentId
      ? api<Confirmation>(`/v1/checkout-sessions/${checkoutId}/confirm`, { method: 'POST', checkoutToken: token, body: { paymentId } })
      : api<Confirmation>(`/v1/checkout-sessions/${checkoutId}`, { checkoutToken: token });
    action.then(result => { setConfirmation(result); if (result.bookingId && result.accessToken) sessionStorage.setItem(`raha-booking:${result.bookingId}`, result.accessToken); })
      .catch(e => setError(e.message)).finally(() => { setBusy(false); window.history.replaceState({}, '', '/book'); });
  }, []);
  useEffect(() => {
    if (!checkout || checkout.mode !== 'moyasar' || !checkout.publishableKey || !document.getElementById('moyasar-form')) return;
    let cancelled = false;
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'https://cdn.moyasar.com/mpf/1.15.0/moyasar.css'; document.head.appendChild(css);
    const script = document.createElement('script'); script.src = 'https://cdn.moyasar.com/mpf/1.15.0/moyasar.js'; script.async = true;
    script.onload = () => { if (!cancelled) (window as MoyasarWindow).Moyasar?.init({ element: '#moyasar-form', amount: checkout.amountHalalas, currency: 'SAR', description: `Rihlat Al Raha booking ${checkout.id}`, publishable_api_key: checkout.publishableKey, callback_url: `${window.location.origin}/book?checkout=${checkout.id}`, metadata: { checkout_id: checkout.id }, language: language === 'ar' ? 'ar' : 'en', methods: ['creditcard'], supported_networks: ['mada', 'visa', 'mastercard'] }); };
    script.onerror = () => setError(ui.paymentFormFailed); document.body.appendChild(script);
    return () => { cancelled = true; script.remove(); css.remove(); };
  }, [checkout, language]);

  async function search(event: React.FormEvent) {
    event.preventDefault(); setError(''); setQuote(null); setCheckout(null);
    if (checkOut <= checkIn) { setError(ui.invalidDates); return; }
    setBusy(true);
    try { setQuote(await api<Quote>(`/v1/availability?${new URLSearchParams({ roomTypeId, checkIn, checkOut, rooms: String(rooms) })}`)); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function startCheckout(event: React.FormEvent) {
    event.preventDefault(); setError(''); setBusy(true);
    try {
      const hold = await api<{ id: string }>('/v1/holds', { method: 'POST', idempotencyKey: crypto.randomUUID(), body: { roomTypeId, checkIn, checkOut, rooms, guests } });
      const result = await api<Checkout>('/v1/checkout-sessions', { method: 'POST', idempotencyKey: crypto.randomUUID(), body: { holdId: hold.id, guestName, guestEmail, guestPhone } });
      sessionStorage.setItem(`raha-checkout:${result.id}`, result.clientToken);
      setCheckout(result);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function demoConfirm() {
    if (!checkout) return; setError(''); setBusy(true);
    try {
      const result = await api<Confirmation>(`/v1/dev/checkout-sessions/${checkout.id}/complete`, { method: 'POST', checkoutToken: checkout.clientToken });
      setConfirmation(result);
      if (result.bookingId && result.accessToken) sessionStorage.setItem(`raha-booking:${result.bookingId}`, result.accessToken);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function sendSupport(event: React.FormEvent) {
    event.preventDefault(); if (!confirmation?.bookingId || !confirmation.accessToken) return;
    setBusy(true); setError('');
    try {
      if (threadId && threads.find(t => t.id === threadId)?.status === 'open') {
        await api(`/v1/bookings/${confirmation.bookingId}/support/${threadId}/replies`, { method: 'POST', token: confirmation.accessToken, body: { message: support } });
      } else {
        const result = await api<{ threadId: string }>(`/v1/bookings/${confirmation.bookingId}/support`, { method: 'POST', token: confirmation.accessToken, body: { message: support } }); setThreadId(result.threadId);
      }
      setSupport('');
      const [list, conversation] = await Promise.all([
        api<{ threads: { id: string; status: string; createdAt: string }[] }>(`/v1/bookings/${confirmation.bookingId}/support`, { token: confirmation.accessToken }),
        threadId ? api<{ messages: { id: string; senderKind: string; message: string; createdAt: string }[] }>(`/v1/bookings/${confirmation.bookingId}/support/${threadId}`, { token: confirmation.accessToken }) : Promise.resolve(null)
      ]);
      setThreads(list.threads); if (conversation) setMessages(conversation.messages);
    }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function findBooking(event: React.FormEvent) {
    event.preventDefault(); setError('');
    const accessToken = sessionStorage.getItem(`raha-booking:${lookupId}`);
    if (!accessToken) { setError(ui.missingToken); return; }
    setBusy(true);
    try { await api<Booking>(`/v1/bookings/${lookupId}`, { token: accessToken }); setConfirmation({ status: 'confirmed', bookingId: lookupId, accessToken }); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  return <div className="min-h-screen bg-porcelain text-coffee-deep">
    <header className="border-b border-coffee/10 bg-paper"><div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3"><Brand href="/" /><div className="flex items-center gap-2">{(['ar','tr','en'] as Language[]).map(l => <button key={l} className={`rounded-full px-3 py-2 text-xs font-black ${language === l ? 'bg-teal text-white' : 'bg-fawn-soft'}`} onClick={() => setLanguage(l)}>{l.toUpperCase()}</button>)}<a href="/" className="ms-2 inline-flex items-center gap-1 text-xs font-bold"><ArrowLeft size={16}/>{t.back}</a></div></div></header>
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="mb-8"><p className="eyebrow">RIHLAT AL RAHA</p><h1 className="section-title">{t.title}</h1><p className="max-w-2xl leading-7 text-coffee/65">{t.intro}</p></div>
      {error && <div role="alert" className="mb-5 rounded-2xl border border-red-300 bg-red-50 p-4 text-sm font-bold text-red-800">{error}</div>}
      {(confirmation?.status === 'pending' || confirmation?.status === 'expired') && <div role="status" className="mb-5 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm font-bold text-amber-800">{confirmation.status === 'expired' ? t.expired : t.pending}</div>}
      {confirmation?.status === 'confirmed' && confirmation.bookingId ? <section className={panel}><CheckCircle2 className="mb-4 text-[#196b51]" size={40}/><h2 className="text-2xl font-black">{t.confirmation}</h2><p className="mt-3 text-sm">{t.booking}: <strong dir="ltr" className="select-all">{confirmation.bookingId}</strong></p><p className="mt-5 rounded-2xl bg-fawn-soft p-4 text-sm leading-7">{t.supportNote}</p><div className="mt-5 flex flex-wrap gap-2">{threads.map(thread => <button key={thread.id} className={`rounded-xl px-3 py-2 text-xs font-bold ${threadId === thread.id ? 'bg-teal text-white' : 'bg-fawn-soft'}`} onClick={() => setThreadId(thread.id)}>{new Date(thread.createdAt).toLocaleDateString()} · {thread.status}</button>)}<button className="rounded-xl border border-coffee/15 px-3 py-2 text-xs font-bold" onClick={() => { setThreadId(''); setMessages([]); }}>{ui.newRequest}</button></div>{threadId && <div className="mt-4 grid max-h-72 gap-2 overflow-y-auto">{messages.map(message => <div key={message.id} className={`rounded-xl p-3 text-sm ${message.senderKind === 'admin' ? 'bg-teal/10' : 'bg-fawn-soft'}`}><strong>{message.senderKind === 'admin' ? ui.admin : ui.you}</strong><p className="mt-1 whitespace-pre-wrap">{message.message}</p></div>)}</div>}<form className="mt-6 grid gap-3" onSubmit={sendSupport}><label className={label}>{t.support}<textarea required minLength={5} maxLength={4000} value={support} onChange={e => setSupport(e.target.value)} className={field + ' min-h-28'}/></label><button disabled={busy} className="primary-button bg-[#196b51]">{t.send}</button></form></section>
      : confirmation?.status === 'manual_review' ? <section className={panel}><Headphones size={36} className="mb-4 text-amber-600"/><h2 className="text-xl font-black">{t.review}</h2><a href="mailto:rahlaalraha@gmail.com" className="mt-4 inline-block text-teal underline">rahlaalraha@gmail.com</a></section>
      : <><form onSubmit={findBooking} className="mb-5 flex flex-wrap items-end gap-2 rounded-2xl bg-fawn-soft p-3"><label className={label + ' min-w-0 flex-1'}>{t.booking}<input type="text" required className={field} placeholder={t.booking} value={lookupId} onChange={e => setLookupId(e.target.value)}/></label><button disabled={busy} className="min-h-12 rounded-xl bg-teal px-5 text-sm font-black text-white">{ui.find}</button></form><div className="grid gap-6 lg:grid-cols-[1.25fr_.75fr]">
        <div className="grid content-start gap-6"><form onSubmit={search} className={panel + ' grid gap-4'}><div className="mb-1 flex items-center gap-2 text-xl font-black"><Search size={22}/>{t.search}</div>
          {loading ? <p>Loading…</p> : hotels.length === 0 ? <p className="rounded-2xl bg-fawn-soft p-4 text-sm leading-7">{t.noHotels}</p> : <><label className={label}>{t.hotel}<select required className={field} value={hotelId} onChange={e => { setHotelId(e.target.value); setRoomTypeId(''); setQuote(null); }}><option value="">—</option>{hotels.map(h => <option key={h.id} value={h.id}>{name(h)} · {cityName(h.city)}</option>)}</select></label><label className={label}>{t.room}<select required className={field} value={roomTypeId} onChange={e => { setRoomTypeId(e.target.value); setQuote(null); }}><option value="">—</option>{selectedHotel?.roomTypes?.map(r => <option key={r.id} value={r.id}>{name(r)} ({r.maxGuests})</option>)}</select></label><div className="grid gap-4 sm:grid-cols-2"><label className={label}>{t.checkIn}<input required type="date" min={localDay()} className={field} value={checkIn} onChange={e => { setCheckIn(e.target.value); setQuote(null); }}/></label><label className={label}>{t.checkOut}<input required type="date" min={checkIn} className={field} value={checkOut} onChange={e => { setCheckOut(e.target.value); setQuote(null); }}/></label></div><div className="grid grid-cols-2 gap-4"><label className={label}>{t.rooms}<input type="number" min="1" max="10" className={field} value={rooms} onChange={e => { setRooms(Number(e.target.value)); setQuote(null); }}/></label><label className={label}>{t.guests}<input type="number" min="1" max="50" className={field} value={guests} onChange={e => { setGuests(Number(e.target.value)); setQuote(null); }}/></label></div><button disabled={busy || !roomTypeId} className="primary-button bg-[#196b51]">{t.search}</button></>}
        </form>
        {quote && <section className={panel}><div className="flex items-center gap-2 text-xl font-black"><BedDouble size={22}/>{quote.available ? t.available : t.unavailable}</div>{quote.available && <><p className="mt-4 text-2xl font-black text-[#196b51]">{t.total}: {sar(quote.totalHalalas || 0)}</p><p className="mt-1 text-xs text-coffee/55">{checkIn} → {checkOut} · {rooms} {t.rooms}</p>{configuredMode === 'unconfigured' ? <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm">{ui.notConfigured}</p> : !checkout && <form onSubmit={startCheckout} className="mt-6 grid gap-3"><h3 className="font-black">{ui.guestDetails}</h3><label className={label}>{t.guestName}<input required minLength={2} maxLength={150} className={field} value={guestName} onChange={e => setGuestName(e.target.value)}/></label><label className={label}>{t.guestEmail}<input required type="email" className={field} value={guestEmail} onChange={e => setGuestEmail(e.target.value)}/></label><label className={label}>{t.guestPhone}<input required type="tel" minLength={7} className={field} dir="ltr" value={guestPhone} onChange={e => setGuestPhone(e.target.value)}/></label><button disabled={busy} className="primary-button bg-[#196b51]">{t.pay}</button></form>}</>}</section>}
        {checkout && <section className={panel}><div className="flex items-center gap-2 text-xl font-black"><CreditCard size={22}/>{t.pay}</div><p className="mt-3 font-bold">{sar(checkout.amountHalalas)}</p><p className="mt-1 flex items-center gap-2 text-sm text-coffee/60"><Clock3 size={16}/>{ui.validUntil} {new Date(checkout.expiresAt).toLocaleTimeString()}</p>{checkout.mode === 'mock' ? <button disabled={busy} onClick={demoConfirm} className="primary-button mt-6 bg-[#196b51]">{t.demo}</button> : <div id="moyasar-form" dir="ltr" className="mt-5"/>}<p className="mt-4 flex items-center gap-2 text-xs text-coffee/60"><ShieldCheck size={17}/>{t.secure}</p></section>}
        </div><aside className={panel + ' h-fit'}><div className="flex items-center gap-2 font-black"><MapPin size={19}/>{selectedHotel ? name(selectedHotel) : t.hotel}</div><p className="mt-3 text-sm text-coffee/60">{selectedRoom ? name(selectedRoom) : t.room}</p><hr className="my-5 border-coffee/10"/><p className="text-sm leading-7 text-coffee/65">{t.supportNote}</p><a className="mt-5 inline-block text-sm font-bold text-teal underline" href="mailto:rahlaalraha@gmail.com">rahlaalraha@gmail.com</a></aside>
      </div></>}
    </main>
  </div>;
}
