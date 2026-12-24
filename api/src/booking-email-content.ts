import { structuredEmail, type EmailLanguage, type EmailRow } from './email-template.js';
export type { EmailLanguage } from './email-template.js';
export type HotelEmailKind = 'hotel_booking_confirmation' | 'hotel_arrival_reminder' | 'hotel_booking_cancelled';
export type BookingEmailDetails = {
  id: string; guest_name: string; guest_email: string; guest_phone: string;
  check_in: string; check_out: string; room_count: number; guest_count: number; created_at: Date;
  total_halalas: number; hotel_name_ar: string; hotel_name_en: string; hotel_name_tr: string;
  room_name_ar: string; room_name_en: string; room_name_tr: string;
};

/** Use Saudi calendar dates, irrespective of the server's timezone or DST. */
export function arrivalReminderAt(checkIn: string, hour = 9, now = new Date()): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(checkIn) || !Number.isInteger(hour) || hour < 0 || hour > 23) throw new Error('Invalid arrival reminder date or hour');
  const arrival = new Date(`${checkIn}T00:00:00+03:00`);
  if (!Number.isFinite(arrival.getTime())) throw new Error('Invalid arrival reminder date');
  const due = new Date(arrival.getTime() - 86_400_000 + hour * 3_600_000);
  // No second email for same-day bookings or bookings made after reminder time.
  return due.getTime() > now.getTime() ? due : null;
}

const labels = {
  ar: { confirmation: 'تأكيد حجز جديد', reminder: 'تذكير بوصول ضيف غدًا', cancelled: 'إلغاء حجز', reference: 'مرجع الحجز', hotel: 'الفندق', room: 'نوع الغرفة', guest: 'اسم الضيف', email: 'بريد الضيف', phone: 'هاتف الضيف', arrival: 'الوصول', departure: 'المغادرة', rooms: 'عدد الغرف', guests: 'عدد الضيوف', info: 'هذا إشعار لموظفي الفندق، ولا يتطلب تسجيل الدخول. الحجز مؤكد والدفع مستلم لدى رحلة الراحة؛ هذا لا يعني تحويل مستحقات الفندق.', cancelledInfo: 'أُلغي هذا الحجز. لا تعتمد على التأكيد أو التذكير السابق. الإلغاء لا يعني تنفيذ استرداد مالي.', privacy: 'بيانات الضيف مخصصة لتنفيذ إقامته فقط. لا تشاركها خارج فريق الفندق المخول.' },
  en: { confirmation: 'New booking confirmed', reminder: 'Guest arrival reminder for tomorrow', cancelled: 'Booking cancelled', reference: 'Booking reference', hotel: 'Hotel', room: 'Room type', guest: 'Guest name', email: 'Guest email', phone: 'Guest phone', arrival: 'Check-in', departure: 'Check-out', rooms: 'Rooms', guests: 'Guests', info: 'Hotel staff notification; no system login is required. The booking is confirmed and payment received by Raha. This does not mean the hotel has been paid its settlement.', cancelledInfo: 'This booking has been cancelled. Disregard earlier confirmations or reminders. Cancellation does not mean a refund has been issued.', privacy: 'Use guest details only to fulfil this stay. Share only with authorized staff at this hotel.' },
  tr: { confirmation: 'Yeni rezervasyon onaylandı', reminder: 'Yarın gelecek misafir için hatırlatma', cancelled: 'Rezervasyon iptal edildi', reference: 'Rezervasyon numarası', hotel: 'Otel', room: 'Oda türü', guest: 'Misafir adı', email: 'Misafir e-postası', phone: 'Misafir telefonu', arrival: 'Giriş', departure: 'Çıkış', rooms: 'Oda sayısı', guests: 'Misafir sayısı', info: 'Otel personeli bildirimi; sisteme giriş gerekmez. Rezervasyon onaylandı ve ödeme Raha tarafından alındı. Bu, otele ödeme yapıldığı anlamına gelmez.', cancelledInfo: 'Bu rezervasyon iptal edildi. Önceki onay ve hatırlatmaları dikkate almayın. İptal, para iadesi yapıldığı anlamına gelmez.', privacy: 'Misafir bilgilerini yalnızca bu konaklama için kullanın ve sadece bu otelin yetkili personeliyle paylaşın.' },
};

const confirmationWithoutRecordedPayment = {
  ar: 'الحجز مؤكد. يمكن لفريق الفندق استخدام هذا الإشعار للتحقق من الحجز عند وصول الضيف.',
  en: 'The booking is confirmed. Hotel staff can use this email to verify the reservation when the guest arrives.',
  tr: 'Rezervasyon onaylandı. Otel personeli, misafir geldiğinde rezervasyonu bu e-postayla doğrulayabilir.',
};

export function hotelBookingEmail(booking: BookingEmailDetails, kind: HotelEmailKind, language: EmailLanguage, paymentRecorded: boolean) {
  const l = labels[language], suffix = language;
  const title = kind === 'hotel_booking_cancelled' ? l.cancelled : kind === 'hotel_arrival_reminder' ? l.reminder : l.confirmation;
  const info = paymentRecorded ? l.info : confirmationWithoutRecordedPayment[language];
  // Subject contains no guest PII. Never include booking access tokens, recovery links,
  // bank/card data, internal margins or support conversations in a hotel email.
  const headings = sectionLabels[language];
  return { subject: `Raha — ${title} — ${booking.id.slice(0, 8).toUpperCase()}`,
    ...structuredEmail({ language, title, subtitle: kind === 'hotel_booking_cancelled' ? l.cancelledInfo : info,
      sections: [
        { title: headings.reservation, rows: [{ label: l.reference, value: booking.id, ltr: true }, ...stayRows(booking, language)] },
        { title: headings.contact, rows: contactRows(booking, language) },
      ], notice: l.privacy, footer: headings.timezone,
    }),
  };
}

const sectionLabels = {
  ar: { reservation: 'تفاصيل الحجز', contact: 'بيانات الضيف', timezone: 'جميع مواعيد الإقامة بتوقيت السعودية · Asia/Riyadh' },
  en: { reservation: 'Reservation details', contact: 'Guest details', timezone: 'All stay dates use Saudi time · Asia/Riyadh' },
  tr: { reservation: 'Rezervasyon bilgileri', contact: 'Misafir bilgileri', timezone: 'Tüm konaklama tarihleri Suudi Arabistan saatine göredir · Asia/Riyadh' },
};

export function bookingEmailDate(value: string): string {
  const [year, month, day] = value.split('-');
  return `${day}/${month}/${year}`;
}

function stayRows(booking: BookingEmailDetails, language: EmailLanguage): EmailRow[] {
  const l = labels[language];
  return [
    { label: l.hotel, value: booking[`hotel_name_${language}`] }, { label: l.room, value: booking[`room_name_${language}`] },
    { label: l.arrival, value: bookingEmailDate(booking.check_in), ltr: true },
    { label: l.departure, value: bookingEmailDate(booking.check_out), ltr: true },
    { label: l.rooms, value: String(booking.room_count) }, { label: l.guests, value: String(booking.guest_count) },
  ];
}

function contactRows(booking: BookingEmailDetails, language: EmailLanguage): EmailRow[] {
  const l = labels[language];
  return [{ label: l.guest, value: booking.guest_name }, { label: l.email, value: booking.guest_email, ltr: true },
    { label: l.phone, value: booking.guest_phone, ltr: true }];
}

const customerLabels = {
  ar: { title: 'تم تأكيد حجزك', intro: 'شكرًا لاختيارك رحلة الراحة. تجد تفاصيل إقامتك المؤكدة أدناه.', date: 'تاريخ الحجز', total: 'إجمالي الحجز', paid: 'المبلغ المدفوع',
    help: 'المساعدة واستعادة الحجز', recovery: 'للاطلاع على حجزك من جهاز آخر، استخدم مرجع الحجز والبريد الإلكتروني المسجل لطلب رمز استعادة الحجز.',
    changes: 'لأي تعديل أو طلب إلغاء، تواصل مع خدمة العملاء. تخضع الطلبات لمراجعة الدعم وسياسة الحجز.', support: 'خدمة العملاء', tourism: 'وزارة السياحة: 930' },
  en: { title: 'Your booking is confirmed', intro: 'Thank you for choosing Raha. Your confirmed stay details are below.', date: 'Booking date', total: 'Booking total', paid: 'Amount paid',
    help: 'Help and booking access', recovery: 'To view your booking on another device, use the booking reference and registered email to request a booking recovery code.',
    changes: 'Contact customer service for changes or cancellation requests. Requests are reviewed by support under the booking policy.', support: 'Customer service', tourism: 'Saudi Ministry of Tourism: 930' },
  tr: { title: 'Rezervasyonunuz onaylandı', intro: 'Raha’yı seçtiğiniz için teşekkür ederiz. Onaylanan konaklamanızın bilgileri aşağıdadır.', date: 'Rezervasyon tarihi', total: 'Rezervasyon toplamı', paid: 'Ödenen tutar',
    help: 'Yardım ve rezervasyona erişim', recovery: 'Rezervasyonunuzu başka bir cihazdan görüntülemek için rezervasyon numaranız ve kayıtlı e-posta adresinizle kurtarma kodu isteyin.',
    changes: 'Değişiklik veya iptal talepleri için müşteri hizmetlerine başvurun. Talepler rezervasyon koşulları kapsamında destek ekibi tarafından incelenir.', support: 'Müşteri hizmetleri', tourism: 'Suudi Arabistan Turizm Bakanlığı: 930' },
};

export function customerBookingEmail(booking: BookingEmailDetails, language: EmailLanguage, paymentRecorded: boolean, supportEmail: string) {
  const l = customerLabels[language], headings = sectionLabels[language];
  const createdDate = booking.created_at.toLocaleDateString('en-CA', { timeZone: 'Asia/Riyadh' });
  return { subject: `Raha — ${l.title} — ${booking.id.slice(0, 8).toUpperCase()}`,
    ...structuredEmail({ language, title: l.title, subtitle: l.intro,
      sections: [
        { title: headings.reservation, rows: [
          { label: labels[language].reference, value: booking.id, ltr: true },
          { label: l.date, value: bookingEmailDate(createdDate), ltr: true },
          ...stayRows(booking, language),
          { label: paymentRecorded ? l.paid : l.total, value: `SAR ${(booking.total_halalas / 100).toFixed(2)}`, ltr: true },
        ] },
        { title: headings.contact, rows: contactRows(booking, language) },
        { title: l.help, rows: [{ label: l.support, value: supportEmail, ltr: true }] },
      ], paragraphs: [l.recovery, l.changes, l.tourism], footer: headings.timezone,
    }),
  };
}

export function adminBookingEmail(booking: BookingEmailDetails, kind: 'admin_booking_confirmed' | 'admin_guest_checked_in', language: EmailLanguage, eventAt: Date) {
  const l = {
    ar: { confirmed: 'تم تأكيد حجز جديد', arrived: 'تم تسجيل وصول الضيف', intro: 'إشعار خاص بإدارة رحلة الراحة.', event: 'وقت تسجيل الحدث', status: 'حالة الحجز', confirmedStatus: 'مؤكد', arrivedStatus: 'تم تسجيل الوصول', total: 'إجمالي الحجز' },
    en: { confirmed: 'New booking confirmed', arrived: 'Guest checked in', intro: 'Raha administration notification.', event: 'Event recorded at', status: 'Booking status', confirmedStatus: 'Confirmed', arrivedStatus: 'Checked in', total: 'Booking total' },
    tr: { confirmed: 'Yeni rezervasyon onaylandı', arrived: 'Misafirin girişi kaydedildi', intro: 'Raha yönetim bildirimi.', event: 'İşlem kayıt zamanı', status: 'Rezervasyon durumu', confirmedStatus: 'Onaylandı', arrivedStatus: 'Giriş yapıldı', total: 'Rezervasyon toplamı' },
  }[language];
  const checkedIn = kind === 'admin_guest_checked_in', title = checkedIn ? l.arrived : l.confirmed;
  return { subject: `Raha — ${title} — ${booking.id.slice(0, 8).toUpperCase()}`, ...structuredEmail({ language, title, subtitle: l.intro,
    sections: [{ title: sectionLabels[language].reservation, rows: [
      { label: labels[language].reference, value: booking.id, ltr: true },
      { label: l.status, value: checkedIn ? l.arrivedStatus : l.confirmedStatus },
      { label: l.event, value: eventAt.toLocaleString(language === 'ar' ? 'ar-SA-u-ca-gregory' : language, { timeZone: 'Asia/Riyadh', dateStyle: 'medium', timeStyle: 'short' }) },
      ...stayRows(booking, language), { label: l.total, value: `SAR ${(booking.total_halalas / 100).toFixed(2)}`, ltr: true },
    ] }, { title: sectionLabels[language].contact, rows: contactRows(booking, language) }], footer: sectionLabels[language].timezone,
  }) };
}

export function hotelCheckInEmail(booking: BookingEmailDetails, language: EmailLanguage, url: string) {
  const l = {
    ar: { title: 'تسجيل وصول ضيف اليوم', intro: 'راجع بيانات الضيف ثم سجّل وصوله عند حضوره إلى الفندق. لا تحتاج إلى تسجيل الدخول.', action: 'عرض الحجز وتسجيل الوصول', notice: 'الرابط خاص بفريق الفندق ومتاح في يوم الوصول فقط، وينتهي عند منتصف الليل بتوقيت السعودية. فتحه وحده لا يسجّل الوصول. لا تشاركه مع الضيوف أو غير المخولين.' },
    en: { title: 'Today’s guest check-in', intro: 'Review the guest details and record check-in when the guest arrives at the hotel. No sign-in is needed.', action: 'Review booking and check in', notice: 'This private hotel link works only on arrival day and expires at midnight Saudi time. Opening it does not check the guest in. Do not share it with guests or unauthorized people.' },
    tr: { title: 'Bugünkü misafirin girişi', intro: 'Misafir bilgilerini inceleyin ve misafir otele geldiğinde girişini kaydedin. Oturum açmanız gerekmez.', action: 'Rezervasyonu incele ve giriş yap', notice: 'Otele özel bu bağlantı yalnızca varış günü çalışır ve Suudi Arabistan saatiyle gece yarısı sona erer. Bağlantıyı açmak giriş kaydı oluşturmaz. Misafirlerle veya yetkisiz kişilerle paylaşmayın.' },
  }[language];
  return { subject: `Raha — ${l.title} — ${booking.id.slice(0, 8).toUpperCase()}`, ...structuredEmail({ language, title: l.title, subtitle: l.intro,
    sections: [{ title: sectionLabels[language].reservation, rows: [{ label: labels[language].reference, value: booking.id, ltr: true }, ...stayRows(booking, language)] },
      { title: sectionLabels[language].contact, rows: contactRows(booking, language) }], action: { label: l.action, url }, notice: l.notice, footer: sectionLabels[language].timezone,
  }) };
}
