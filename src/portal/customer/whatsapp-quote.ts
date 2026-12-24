import type { Language } from "../../i18n";

export type WhatsAppQuoteDetails = {
  hotel: [string, string, string];
  room: [string, string, string];
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  checkIn: string;
  checkOut: string;
  rooms: number;
  guests: number;
};

type Quote = {
  id: string;
  amountHalalas: number;
  discountHalalas?: number;
  discountCode?: string | null;
  whatsappDetails: WhatsAppQuoteDetails;
};

const labels = {
  ar: {
    title: "طلب حجز — رحلة الراحة", greeting: "السلام عليكم، أرغب في متابعة طلب الحجز التالي.",
    reference: "مرجع الطلب", guest: "بيانات الضيف", name: "الاسم", email: "البريد الإلكتروني", phone: "رقم الجوال",
    stay: "تفاصيل الإقامة", hotel: "الفندق", room: "نوع الغرفة", arrival: "تاريخ الوصول", departure: "تاريخ المغادرة",
    nights: "عدد الليالي", rooms: "عدد الغرف", guests: "عدد الضيوف", amount: "الإجمالي المعروض للإقامة",
    discount: "الخصم المطبق", currency: "ريال سعودي",
    pending: "الطلب بانتظار تأكيد الإدارة، والتوفر والسعر النهائي يخضعان للمراجعة.",
  },
  en: {
    title: "Reservation request — Rihlat Al Raha", greeting: "Hello, I would like to proceed with this reservation request.",
    reference: "Request reference", guest: "Guest details", name: "Name", email: "Email", phone: "Phone",
    stay: "Stay details", hotel: "Hotel", room: "Room type", arrival: "Check-in date", departure: "Check-out date",
    nights: "Nights", rooms: "Rooms", guests: "Guests", amount: "Quoted stay total",
    discount: "Applied discount", currency: "SAR",
    pending: "Awaiting confirmation by the reservation team. Availability and the final price are subject to review.",
  },
  tr: {
    title: "Rezervasyon talebi — Rihlat Al Raha", greeting: "Merhaba, aşağıdaki rezervasyon talebiyle devam etmek istiyorum.",
    reference: "Talep numarası", guest: "Misafir bilgileri", name: "Ad soyad", email: "E-posta", phone: "Telefon",
    stay: "Konaklama bilgileri", hotel: "Otel", room: "Oda türü", arrival: "Giriş tarihi", departure: "Çıkış tarihi",
    nights: "Gece sayısı", rooms: "Oda sayısı", guests: "Misafir sayısı", amount: "Teklif edilen toplam konaklama tutarı",
    discount: "Uygulanan indirim", currency: "SAR",
    pending: "Rezervasyon ekibinin onayı bekleniyor. Müsaitlik ve son fiyat incelemeye tabidir.",
  },
};

export function reservationWhatsAppMessage(quote: Quote, language: Language): string {
  const l = labels[language];
  const details = quote.whatsappDetails;
  const index = { ar: 0, en: 1, tr: 2 }[language];
  // Keep user-entered text on its own line without WhatsApp formatting controls.
  const clean = (value: string) => value.replace(/[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069*_~`]/g, " ").replace(/\s+/g, " ").trim();
  const date = (value: string) => value.split("-").reverse().join("/");
  const money = (halalas: number) => new Intl.NumberFormat("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(halalas / 100);
  const nights = (Date.parse(details.checkOut) - Date.parse(details.checkIn)) / 86_400_000;
  return [
    `*${l.title}*`, "", l.greeting, "",
    `*${l.reference}*`, quote.id, "",
    `*${l.guest}*`,
    `${l.name}: ${clean(details.guestName)}`,
    `${l.phone}: ${clean(details.guestPhone)}`,
    `${l.email}: ${clean(details.guestEmail)}`, "",
    `*${l.stay}*`,
    `${l.hotel}: ${clean(details.hotel[index])}`,
    `${l.room}: ${clean(details.room[index])}`,
    `${l.arrival}: ${date(details.checkIn)}`,
    `${l.departure}: ${date(details.checkOut)}`,
    `${l.nights}: ${nights}`,
    `${l.rooms}: ${details.rooms}`,
    `${l.guests}: ${details.guests}`, "",
    ...((quote.discountHalalas ?? 0) > 0 ? [`${l.discount}: ${money(quote.discountHalalas!)} ${l.currency}${quote.discountCode ? ` (${clean(quote.discountCode)})` : ""}`] : []),
    `*${l.amount}: ${money(quote.amountHalalas)} ${l.currency}*`, "",
    l.pending,
  ].join("\n");
}
