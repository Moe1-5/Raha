import { useState, type FormEvent } from 'react';
import { KeyRound } from 'lucide-react';
import { api } from '../api';
import { PortalLocale, useLocale } from '../shared/Locale';
import { Alert, Button, CustomerHeader, Field, Panel, field } from '../shared/ui';
import { useAction } from '../shared/hooks';
import { PasswordInput } from '../shared/inputs';

export function PasswordRecoveryPage() { return <PortalLocale><Recovery /></PortalLocale>; }
function Recovery() {
  const { t } = useLocale(), action = useAction();
  const [email, setEmail] = useState(''), [challenge, setChallenge] = useState(''), [code, setCode] = useState('');
  const [password, setPassword] = useState(''), [confirmation, setConfirmation] = useState(''), [done, setDone] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    await action.run(async () => {
      if (!challenge) {
        const result = await api<{ challengeId: string }>('/v1/access/password-reset', { method: 'POST', body: { email: email.trim() } });
        setChallenge(result.challengeId);
      } else {
        if (password !== confirmation) throw new Error(t('كلمتا المرور غير متطابقتين.', 'Passwords do not match.', 'Parolalar eşleşmiyor.'));
        await api('/v1/access/password-reset/verify', { method: 'POST', body: { challengeId: challenge, code, password } });
        sessionStorage.removeItem('raha-customer-session');
        setPassword(''); setConfirmation(''); setCode(''); setChallenge(''); setDone(true);
      }
    });
  }
  return <div className="portal-root"><CustomerHeader /><main className="mx-auto max-w-xl px-4 py-8 sm:py-12">
    <Panel title={t('استعادة كلمة المرور', 'Recover your password', 'Parolanızı kurtarın')} subtitle={t('استعادة حساب العميل عبر البريد. بيانات دخول فريق العمل تُستعاد عبر المسؤول.', 'Customer account recovery by email. Team credentials are recovered through the administrator.', 'Misafir hesabınızı e-postayla kurtarın. Ekip giriş bilgileri yönetici aracılığıyla kurtarılır.')}>
      <Alert>{action.error}</Alert>
      {done ? <><Alert success>{t('تم تغيير كلمة المرور وإبطال الجلسات القديمة. سجل الدخول بكلمة المرور الجديدة.', 'Password changed and old sessions revoked. Sign in with your new password.', 'Parola değiştirildi, eski oturumlar kapatıldı. Yeni parolanızla giriş yapın.')}</Alert><a href="/login" className="portal-button portal-button-primary w-full">{t('تسجيل الدخول', 'Sign in', 'Giriş yap')}</a></> : <form onSubmit={submit}><fieldset disabled={action.busy} className="grid gap-4">
        <Field label={t('البريد الإلكتروني', 'Email address', 'E-posta')}><input className={field} required type="email" dir="ltr" maxLength={254} autoComplete="username" value={email} readOnly={!!challenge} onChange={e => setEmail(e.target.value)} /></Field>
        {challenge && <>
          <Alert>{t('إذا كان الحساب مؤهلًا للاستعادة، سيصلك رمز صالح لمدة 15 دقيقة. لا تشاركه مع أحد.', 'If the account is eligible, a code will arrive, valid for 15 minutes. Never share it.', 'Hesap uygunsa 15 dakika geçerli bir kod gönderilir. Kodu paylaşmayın.')}</Alert>
          <Field label={t('رمز البريد (8 أرقام)', 'Email code (8 digits)', 'E-posta kodu (8 hane)')}><input className={field} required dir="ltr" inputMode="numeric" pattern="[0-9]{8}" maxLength={8} autoComplete="one-time-code" value={code} onChange={e => setCode(e.target.value)} /></Field>
          <Field label={t('كلمة المرور الجديدة (16 حرفًا فأكثر)', 'New password (16+ characters)', 'Yeni parola (en az 16 karakter)')}><PasswordInput className={field} required minLength={16} maxLength={200} autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} /></Field>
          <Field label={t('تأكيد كلمة المرور', 'Confirm password', 'Parolayı doğrulayın')}><PasswordInput className={field} required minLength={16} maxLength={200} autoComplete="new-password" value={confirmation} onChange={e => setConfirmation(e.target.value)} /></Field>
        </>}
        <Button type="submit" busy={action.busy} disabled={action.retryAfter > 0}><KeyRound size={17} />{challenge ? t('حفظ كلمة المرور الجديدة', 'Save new password', 'Yeni parolayı kaydet') : t('أرسل رمز الاستعادة', 'Send recovery code', 'Kurtarma kodu gönder')}</Button>
        {challenge && <Button variant="secondary" onClick={() => { setChallenge(''); setCode(''); setPassword(''); setConfirmation(''); action.setError(''); }}>{t('العودة لطلب رمز جديد', 'Back to request a new code', 'Yeni kod istemek için geri dön')}</Button>}
      </fieldset></form>}
      {!done && <a href="/login" className="portal-link mt-5">{t('العودة لتسجيل الدخول', 'Back to sign in', 'Giriş sayfasına dön')}</a>}
    </Panel>
  </main></div>;
}
