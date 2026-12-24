import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../api';
import { useAction, useResource } from '../shared/hooks';
import { useLocale } from '../shared/Locale';
import { Alert, Button, Field, Loading, Panel, field } from '../shared/ui';

type Preferences = { email: string; bookingConfirmed: boolean; guestCheckedIn: boolean; language: 'ar' | 'en' | 'tr' };
export function AdminBookingEmails({ token }: { token: string }) {
  const { t } = useLocale(), action = useAction();
  const resource = useResource<Preferences>('/v1/admin/booking-email-preferences', token);
  const [saved, setSaved] = useState<Preferences | null>(null), [draft, setDraft] = useState<Preferences | null>(null);
  useEffect(() => { setSaved(resource.data); setDraft(resource.data); }, [resource.data]);
  const dirty = !!draft && JSON.stringify(draft) !== JSON.stringify(saved);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft || !dirty) return;
    await action.run(async () => {
      const result = await api<Preferences>('/v1/admin/booking-email-preferences', { method: 'PUT', token,
        body: { bookingConfirmed: draft.bookingConfirmed, guestCheckedIn: draft.guestCheckedIn, language: draft.language } });
      setSaved(result); setDraft(result);
    }, t('تم حفظ رسائل الإدارة.', 'Admin email preferences saved.', 'Yönetici e-posta tercihleri kaydedildi.'));
  }
  return <Panel title={t('رسائل الإدارة الخاصة بي', 'My admin email notifications', 'Yönetici e-posta bildirimlerim')}
    subtitle={t('إشعارات مستقلة لجميع الفنادق إلى بريد حسابك الإداري. لا تحتاج إلى إضافة نفسك ضمن فريق الفندق. تطبق على الأحداث الجديدة بعد الحفظ.',
      'Separate notifications for all hotels, sent to your admin account email. You do not need to add yourself as a hotel contact. Applies to new events after saving.',
      'Tüm oteller için yönetici hesabınızın e-postasına ayrı bildirimler. Kendinizi otel kişilerine eklemeniz gerekmez. Kaydettikten sonraki yeni işlemler için geçerlidir.')}>
    <Alert>{resource.error || action.error}</Alert><Alert success>{action.notice}</Alert>
    {resource.loading ? <Loading /> : !draft ? <Button variant="secondary" onClick={resource.refresh}>{t('إعادة المحاولة', 'Retry', 'Yeniden dene')}</Button> :
      <form onSubmit={save} className="grid gap-5">
        <div className="flex flex-wrap gap-3"><Button type="submit" busy={action.busy} disabled={!dirty}>{t('تحديث', 'Update', 'Güncelle')}</Button>
          <Button type="button" variant="secondary" disabled={!dirty || action.busy} onClick={() => { setDraft(saved); action.setError(''); action.setNotice(''); }}>{t('إلغاء التغييرات', 'Discard changes', 'Değişiklikleri iptal et')}</Button></div>
        <Field label={t('بريد حساب المدير المستلم', 'Receiving admin account email', 'Alıcı yönetici hesabı e-postası')}><input className={field} value={draft.email} readOnly dir="ltr" /></Field>
        <fieldset disabled={action.busy} className="grid gap-4">
          <label className="flex items-start gap-3 font-bold"><input type="checkbox" className="mt-1 h-5 w-5 accent-teal" checked={draft.bookingConfirmed} onChange={e => setDraft({ ...draft, bookingConfirmed: e.target.checked })} />{t('أرسل لي إشعارًا عند تأكيد الحجز', 'Email me when a booking is confirmed', 'Rezervasyon onaylandığında e-posta gönder')}</label>
          <label className="flex items-start gap-3 font-bold"><input type="checkbox" className="mt-1 h-5 w-5 accent-teal" checked={draft.guestCheckedIn} onChange={e => setDraft({ ...draft, guestCheckedIn: e.target.checked })} />{t('أرسل لي إشعارًا عند تسجيل وصول الضيف', 'Email me when a guest is checked in', 'Misafirin girişi kaydedildiğinde e-posta gönder')}</label>
          <Field label={t('لغة رسائل الإدارة', 'Admin email language', 'Yönetici e-posta dili')}><select className={field} value={draft.language} onChange={e => setDraft({ ...draft, language: e.target.value as Preferences['language'] })}><option value="ar">العربية</option><option value="en">English</option><option value="tr">Türkçe</option></select></Field>
        </fieldset>
        <p className="text-sm leading-7 text-coffee/70">{t('التغييرات لا تحفظ حتى تضغط تحديث. إشعار الوصول يرسل عند تسجيله من صفحة الموظف أو من رابط الفندق، وليس بمجرد فتح البريد.',
          'Select Update to save. Check-in notification is triggered when arrival is recorded through the staff page or hotel link, not when the email is opened.',
          'Kaydetmek için Güncelle’yi seçin. Giriş bildirimi e-posta açıldığında değil, personel sayfası veya otel bağlantısı üzerinden giriş kaydedildiğinde gönderilir.')}</p>
      </form>}
  </Panel>;
}
