export type EmailLanguage = 'ar' | 'en' | 'tr';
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

export function hotelBookingEmail(booking: BookingEmailDetails, kind: HotelEmailKind, language: EmailLanguage) {
  const l = labels[language], suffix = language;
  const title = kind === 'hotel_booking_cancelled' ? l.cancelled : kind === 'hotel_arrival_reminder' ? l.reminder : l.confirmation;
  // Subject contains no guest PII. Never include booking access tokens, recovery links,
  // bank/card data, internal margins or support conversations in a hotel email.
  return { subject: `Raha — ${title} — ${booking.id}`, text: [title, '',
    `${l.reference}: ${booking.id}`, `${l.hotel}: ${booking[`hotel_name_${suffix}`]}`,
    `${l.room}: ${booking[`room_name_${suffix}`]}`, `${l.guest}: ${booking.guest_name}`,
    `${l.email}: ${booking.guest_email}`, `${l.phone}: ${booking.guest_phone}`,
    `${l.arrival}: ${booking.check_in} (Asia/Riyadh)`, `${l.departure}: ${booking.check_out} (Asia/Riyadh)`,
    `${l.rooms}: ${booking.room_count}`, `${l.guests}: ${booking.guest_count}`, '',
    kind === 'hotel_booking_cancelled' ? l.cancelledInfo : l.info, '', l.privacy,
  ].join('\n') };
}
