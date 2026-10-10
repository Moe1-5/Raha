import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../api';
import { useAction, useResource } from '../shared/hooks';
import { useLocale } from '../shared/Locale';
import { Alert, Button, Field, Loading, Panel, field } from '../shared/ui';
import { PasswordInput } from '../shared/inputs';

type Profile = { id: string; email: string; fullName: string | null; phone: string | null };
export function ProfilePanel({ token, onPasswordChanged }: { token: string; onPasswordChanged: () => void }) {
  const { t } = useLocale(), action = useAction(), passwordAction = useAction();
  const profile = useResource<{ customer: Profile }>('/v1/customer/me', token);
  const [fullName, setFullName] = useState(''), [phone, setPhone] = useState('');
  const [currentPassword, setCurrentPassword] = useState(''), [password, setPassword] = useState(''), [confirmation, setConfirmation] = useState('');
  useEffect(() => { if (profile.data) { setFullName(profile.data.customer.fullName || ''); setPhone(profile.data.customer.phone || ''); } }, [profile.data]);
  async function save(event: FormEvent) {
    event.preventDefault();
    await action.run(async () => {
      await api('/v1/customer/me', { method: 'PATCH', token, body: { fullName, phone } });
      profile.refresh();
    }, t('تم حفظ بيانات حسابك.', 'Your profile was saved.', 'Profiliniz kaydedildi.'));
  }
  async function changePassword(event: FormEvent) {
    event.preventDefault();
    await passwordAction.run(async () => {
      if (password !== confirmation) throw new Error(t('كلمتا المرور غير متطابقتين.', 'Passwords do not match.', 'Parolalar eşleşmiyor.'));
      await api('/v1/customer/password', { method: 'POST', token, body: { currentPassword, newPassword: password } });
      setCurrentPassword(''); setPassword(''); setConfirmation('');
      onPasswordChanged();
    });
  }
  return <Panel title={t('بيانات حسابك', 'Your profile', 'Profiliniz')} subtitle={t('هذه بيانات صاحب الحساب. لا يغيّر تعديلها بيانات الضيف في حجوزاتك السابقة.', 'These are the account holder’s details. Editing them does not change guest details on existing bookings.', 'Hesap sahibinin bilgileri mevcut rezervasyonlardaki misafir bilgilerini değiştirmez.')}>
    <Alert>{profile.error || action.error}</Alert><Alert success>{action.notice}</Alert>
    {profile.loading ? <Loading /> : profile.data && <form onSubmit={save} className="grid gap-4">
      <fieldset disabled={action.busy} className="grid gap-4">
        <Field label={t('الاسم الكامل', 'Full name', 'Ad soyad')}><input className={field} required minLength={2} maxLength={150} autoComplete="name" value={fullName} onChange={e => setFullName(e.target.value)} /></Field>
        <Field label={t('رقم الهاتف', 'Phone number', 'Telefon numarası')}><input className={field} type="tel" dir="ltr" required minLength={5} maxLength={40} autoComplete="tel" value={phone} onChange={e => setPhone(e.target.value)} /></Field>
        <Button type="submit" busy={action.busy}>{t('حفظ البيانات', 'Save profile', 'Profili kaydet')}</Button>
      </fieldset>
    </form>}
    <details className="mt-6 border-t border-coffee/10 pt-5">
      <summary className="cursor-pointer font-bold text-teal">{t('تغيير كلمة المرور', 'Change password', 'Parolayı değiştir')}</summary>
      <p className="my-4 text-sm leading-7 text-coffee/60">{t('يُخرجك التغيير من جميع الأجهزة. ستحتاج تسجيل الدخول بكلمة المرور الجديدة.', 'Changing your password signs you out on every device. Sign in again with your new password.', 'Parola değişikliği tüm cihazlardaki oturumları kapatır. Yeni parolanızla giriş yapın.')}</p>
      <Alert>{passwordAction.error}</Alert>
      <form onSubmit={changePassword}><fieldset disabled={passwordAction.busy} className="grid gap-4">
        <Field label={t('كلمة المرور الحالية', 'Current password', 'Mevcut parola')}><PasswordInput className={field} required maxLength={200} autoComplete="current-password" value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} /></Field>
        <Field label={t('كلمة المرور الجديدة (16 حرفًا فأكثر)', 'New password (16+ characters)', 'Yeni parola (en az 16 karakter)')}><PasswordInput className={field} required minLength={16} maxLength={200} autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} /></Field>
        <Field label={t('تأكيد كلمة المرور', 'Confirm password', 'Parolayı doğrulayın')}><PasswordInput className={field} required minLength={16} maxLength={200} autoComplete="new-password" value={confirmation} onChange={e => setConfirmation(e.target.value)} /></Field>
        <Button type="submit" disabled={passwordAction.retryAfter > 0} busy={passwordAction.busy}>{t('تغيير والخروج من كل الأجهزة', 'Change & sign out everywhere', 'Değiştir ve tüm oturumları kapat')}</Button>
      </fieldset></form>
    </details>
  </Panel>;
}
