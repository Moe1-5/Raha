import { useEffect, useState } from 'react';
import { Brand } from '../components/Brand';
import { api, ApiFailure } from './api';
import { PortalLocale, Languages, useLocale } from './shared/Locale';
import { Alert, Button, Loading, Panel, Status } from './shared/ui';
import { Confirmation } from './shared/inputs';

type LinkedBooking = { id: string; status: string; guestName: string; guestEmail: string; guestPhone: string; checkIn: string; checkOut: string; rooms: number; guests: number;
  hotelNameAr: string; hotelNameEn: string; hotelNameTr: string; roomNameAr: string; roomNameEn: string; roomNameTr: string; language: 'ar' | 'en' | 'tr' };
export function HotelCheckInPage() { return <PortalLocale><CheckInReview /></PortalLocale>; }
function CheckInReview() {
  const { t, language, setLanguage } = useLocale();
  const [access] = useState(() => { const fragment = new URLSearchParams(location.hash.slice(1)); return { token: fragment.get('token') || '', language: fragment.get('lang') }; });
  const [booking, setBooking] = useState<LinkedBooking | null>(null), [loading, setLoading] = useState(true), [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false), [busy, setBusy] = useState(false), [reload, setReload] = useState(0);
  useEffect(() => {
    history.replaceState(null, '', location.pathname);
    document.querySelector('meta[name="referrer"]')?.remove();
    const meta = document.createElement('meta'); meta.name = 'referrer'; meta.content = 'no-referrer'; document.head.appendChild(meta);
    if (access.language === 'ar' || access.language === 'en' || access.language === 'tr') setLanguage(access.language);
    return () => meta.remove();
  }, [access]);
  useEffect(() => {
    const controller = new AbortController(); setLoading(true); setError('');
    api<{ booking: LinkedBooking }>('/v1/hotel-check-in', { hotelCheckInToken: access.token, signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) { setBooking(result.booking); setLanguage(result.booking.language); } })
      .catch(reason => { if (!controller.signal.aborted) setError(reason instanceof ApiFailure && reason.status === 410 ? 'expired' : 'connection'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [access.token, reload]);
  const failure = error === 'expired' ? t('الرابط غير صالح أو غير متاح الآن. يعمل في يوم الوصول فقط وينتهي بنهايته بتوقيت السعودية. افتح الرابط الأصلي من بريد الفندق أو تواصل مع الإدارة.',
    'This link is invalid or unavailable now. It works only on arrival day and expires at midnight Saudi time. Open the original hotel email link or contact the admin.',
    'Bağlantı geçersiz veya şu anda kullanılamıyor. Yalnızca varış günü çalışır ve Suudi Arabistan saatiyle gece yarısı sona erer. Otelin e-postasındaki asıl bağlantıyı açın veya yöneticiyle iletişime geçin.')
    : error ? t('تعذر إكمال الطلب. حدّث بيانات الحجز وحاول مجددًا. إذا تغيرت حالته، تواصل مع الإدارة.', 'The request could not complete. Refresh the booking details and try again. Contact the admin if its status changed.', 'İşlem tamamlanamadı. Rezervasyon bilgilerini yenileyip tekrar deneyin. Durumu değiştiyse yöneticiye başvurun.') : '';
  async function checkIn() {
    if (busy) return; setBusy(true); setError('');
    try {
      const result = await api<{ status: string }>('/v1/hotel-check-in', { method: 'POST', body: {}, hotelCheckInToken: access.token });
      setBooking(current => current ? { ...current, status: result.status } : current); setConfirming(false);
    } catch (reason) { setError(reason instanceof ApiFailure && reason.status === 410 ? 'expired' : 'connection'); }
    finally { setBusy(false); }
  }
  const hotelName = booking ? language === 'ar' ? booking.hotelNameAr : language === 'tr' ? booking.hotelNameTr : booking.hotelNameEn : '';
  const roomName = booking ? language === 'ar' ? booking.roomNameAr : language === 'tr' ? booking.roomNameTr : booking.roomNameEn : '';
  return <div className="min-h-screen bg-porcelain px-4 py-6 text-coffee"><header className="mx-auto mb-6 flex max-w-2xl items-center justify-between gap-4"><Brand /><Languages /></header>
    <main className="mx-auto max-w-2xl"><Panel title={t('تسجيل وصول الضيف', 'Guest check-in', 'Misafir girişi')}
      subtitle={t('رابط خاص بفريق الفندق. راجع البيانات وسجّل الوصول عند حضور الضيف فعليًا.', 'Private hotel-team link. Review the details and record check-in when the guest is physically present.', 'Otel ekibine özel bağlantı. Bilgileri inceleyin ve misafir geldiğinde girişini kaydedin.')}>
      <Alert>{failure}</Alert>
      {loading ? <Loading /> : booking ? <>
        <div className="mb-5 flex items-center justify-between gap-3"><strong className="text-xl text-teal">{hotelName}</strong><Status value={booking.status} /></div>
        <dl className="portal-details mb-6">
          <dt>{t('مرجع الحجز', 'Booking reference', 'Rezervasyon numarası')}</dt><dd dir="ltr" className="break-all">{booking.id}</dd>
          <dt>{t('اسم الضيف', 'Guest name', 'Misafir adı')}</dt><dd>{booking.guestName}</dd>
          <dt>{t('نوع الغرفة', 'Room type', 'Oda türü')}</dt><dd>{roomName}</dd>
          <dt>{t('الوصول', 'Check-in', 'Giriş')}</dt><dd dir="ltr">{booking.checkIn.split('-').reverse().join('/')}</dd>
          <dt>{t('المغادرة', 'Check-out', 'Çıkış')}</dt><dd dir="ltr">{booking.checkOut.split('-').reverse().join('/')}</dd>
          <dt>{t('عدد الغرف', 'Rooms', 'Oda sayısı')}</dt><dd>{booking.rooms}</dd><dt>{t('عدد الضيوف', 'Guests', 'Misafir sayısı')}</dt><dd>{booking.guests}</dd>
          <dt>{t('البريد', 'Email', 'E-posta')}</dt><dd dir="ltr" className="break-all">{booking.guestEmail}</dd><dt>{t('الهاتف', 'Phone', 'Telefon')}</dt><dd dir="ltr">{booking.guestPhone}</dd>
        </dl>
        {booking.status === 'confirmed' ? <Button className="w-full" disabled={busy || !!error} onClick={() => setConfirming(true)}>{t('تأكيد تسجيل وصول الضيف', 'Confirm guest check-in', 'Misafirin girişini onayla')}</Button> :
          <Alert success={booking.status === 'checked_in'}>{booking.status === 'checked_in' ? t('تم تسجيل الوصول. تم إعداد إشعار الإدارة وفق إعداداتها.', 'Check-in recorded. Admin notification follows the saved preferences.', 'Giriş kaydedildi. Yönetici bildirimi kayıtlı tercihlere göre hazırlanır.') : t('لا يمكن تسجيل الوصول في حالة الحجز الحالية. تواصل مع الإدارة.', 'Check-in is unavailable for the current booking status. Contact the admin.', 'Rezervasyonun mevcut durumunda giriş kaydedilemiyor. Yöneticiye başvurun.')}</Alert>}
      </> : null}
      {!loading && error && <Button variant="secondary" className="mt-4" onClick={() => { setConfirming(false); setReload(value => value + 1); }}>{t('تحديث بيانات الحجز', 'Refresh booking details', 'Rezervasyon bilgilerini yenile')}</Button>}
      <p className="mt-5 text-sm leading-7 text-coffee/65">{t('المواعيد بتوقيت السعودية. فتح الرابط لا يسجّل الوصول ولا ينفّذ أي دفع.', 'Dates use Saudi time. Opening this link does not check the guest in or process a payment.', 'Tarihler Suudi Arabistan saatine göredir. Bağlantıyı açmak giriş veya ödeme işlemi yapmaz.')}</p>
    </Panel></main>
    {confirming && <Confirmation title={t('هل حضر الضيف إلى الفندق؟', 'Has the guest arrived at the hotel?', 'Misafir otele geldi mi?')} variant="primary" busy={busy}
      confirmLabel={t('نعم، سجّل الوصول', 'Yes, record check-in', 'Evet, girişi kaydet')} onCancel={() => { if (!busy) setConfirming(false); }} onConfirm={() => void checkIn()}>
      <p className="leading-8">{booking?.guestName} · {hotelName}</p><Alert>{failure}</Alert>
      <p className="mt-3 leading-7">{t('سيتم تحديث حالة الحجز وإشعار الإدارة المفعلة رسائلها.', 'The booking status will be updated and subscribed admins will be notified.', 'Rezervasyon durumu güncellenecek ve bildirimleri etkin yöneticilere haber verilecektir.')}</p>
    </Confirmation>}
  </div>;
}
