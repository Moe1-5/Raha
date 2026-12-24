import { useEffect, useRef, useState } from 'react';
import { Copy } from 'lucide-react';
import { SiWhatsapp } from 'react-icons/si';
import { useLocale } from '../shared/Locale';
import { Alert, Button, field } from '../shared/ui';

export function reservationWhatsAppLinks(number: string, message: string) {
  const phone = number.replace(/\D/g, '');
  if (!/^[1-9]\d{7,14}$/.test(phone) || !message.trim()) return null;
  return {
    phone,
    app: `https://wa.me/${phone}?text=${encodeURIComponent(message)}`,
    web: `https://web.whatsapp.com/send?phone=${phone}&text=${encodeURIComponent(message)}`,
  };
}

export async function copyReservationQuote(message: string, clipboard?: Pick<Clipboard, 'writeText'>): Promise<boolean> {
  if (!clipboard) return false;
  try { await clipboard.writeText(message); return true; } catch { return false; }
}

export function WhatsAppQuoteActions({ number, message }: { number: string; message: string }) {
  const { t } = useLocale();
  const links = reservationWhatsAppLinks(number, message);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'manual'>('idle');
  const manualCopy = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (copyState === 'manual') { manualCopy.current?.focus(); manualCopy.current?.select(); } }, [copyState]);
  useEffect(() => { setCopyState('idle'); }, [message]);
  if (!links) return <Alert>{t('تعذر تجهيز رابط واتساب. تواصل مع فريق الحجز باستخدام مرجع الطلب.', 'The WhatsApp link is unavailable. Contact the booking team with your request reference.', 'WhatsApp bağlantısı hazır değil. Talep numaranızla rezervasyon ekibine başvurun.')}</Alert>;
  return <div className="w-full" data-whatsapp-quote-actions>
    <div className="flex flex-wrap gap-3">
      <a className="portal-button portal-button-primary" href={links.app} target="_self" rel="noreferrer">
        <SiWhatsapp size={18} />{t('إرسال العرض عبر واتساب', 'Send quote on WhatsApp', "Teklifi WhatsApp'tan gönder")}
      </a>
      <Button variant="secondary" onClick={async () => { setCopyState(await copyReservationQuote(message, navigator.clipboard) ? 'copied' : 'manual'); }}>
        <Copy size={17} />{t('نسخ العرض', 'Copy quote', 'Teklifi kopyala')}
      </Button>
      <a className="portal-link" href={links.web} target="_self" rel="noreferrer">{t('فتح واتساب ويب', 'Open WhatsApp Web', "WhatsApp Web'i aç")}</a>
    </div>
    <p className="mt-3 text-sm leading-7 text-coffee/65">{t('إذا لم يفتح واتساب، انسخ العرض وأرسله إلى الرقم التالي. يمكنك الرجوع إلى هذه الصفحة لمتابعة حالة طلبك المحفوظ.',
      'If WhatsApp does not open, copy the quote and send it to the number below. Return to this page to check your saved request.',
      'WhatsApp açılmazsa teklifi kopyalayıp aşağıdaki numaraya gönderin. Kayıtlı talebinizi kontrol etmek için bu sayfaya dönebilirsiniz.')} <span dir="ltr" className="inline-block font-bold text-teal">+{links.phone}</span></p>
    {copyState === 'copied' && <p role="status" className="mt-2 text-sm font-bold text-teal">{t('تم نسخ العرض. الصقه في محادثة واتساب وأرسله.', 'Quote copied. Paste it into the WhatsApp chat and send it.', 'Teklif kopyalandı. WhatsApp sohbetine yapıştırıp gönderin.')}</p>}
    {copyState === 'manual' && <label className="mt-3 grid gap-2 text-sm font-bold">{t('تعذر النسخ التلقائي. حدد النص وانسخه يدويًا.', 'Automatic copying is unavailable. Select and copy this text manually.', 'Otomatik kopyalama kullanılamıyor. Metni seçip elle kopyalayın.')}
      <textarea ref={manualCopy} readOnly dir="auto" rows={9} className={field + ' leading-7'} value={message} onFocus={event => event.currentTarget.select()} />
    </label>}
  </div>;
}
