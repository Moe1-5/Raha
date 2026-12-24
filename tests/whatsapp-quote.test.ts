import { expect, test } from "bun:test";
import { reservationWhatsAppMessage } from "../src/portal/customer/whatsapp-quote";

const quote = {
  id: "a92cf0cd-afad-46ba-8c8a-46306d4c5e08",
  amountHalalas: 25000,
  discountHalalas: 5000,
  discountCode: "WELCOME",
  clientToken: "private-checkout-token",
  whatsappDetails: {
    hotel: ["فندق رفاهية الكرام", "Rafahya Al Kiram Hotel", "Rafahya Al Kiram Otel"] as [string, string, string],
    room: ["غرفة مزدوجة تجريبية", "Pilot Double room", "Pilot Double oda"] as [string, string, string],
    guestName: "Guest\n*Example*",
    guestPhone: "+60104228944",
    guestEmail: "guest@example.invalid",
    checkIn: "2026-12-31",
    checkOut: "2027-01-02",
    rooms: 1,
    guests: 2,
  },
};

test("WhatsApp quotes label dates, nights, guest details and discounted stay totals in each language", () => {
  const expected = {
    ar: ["تاريخ الوصول: 31/12/2026", "تاريخ المغادرة: 02/01/2027", "عدد الليالي: 2", "الإجمالي المعروض للإقامة: 250.00 ريال سعودي", "بانتظار تأكيد الإدارة"],
    en: ["Check-in date: 31/12/2026", "Check-out date: 02/01/2027", "Nights: 2", "Quoted stay total: 250.00 SAR", "Awaiting confirmation"],
    tr: ["Giriş tarihi: 31/12/2026", "Çıkış tarihi: 02/01/2027", "Gece sayısı: 2", "Teklif edilen toplam konaklama tutarı: 250.00 SAR", "onayı bekleniyor"],
  };
  for (const language of ["ar", "en", "tr"] as const) {
    const message = reservationWhatsAppMessage(quote, language);
    for (const value of [...expected[language], quote.id, quote.whatsappDetails.guestPhone, quote.whatsappDetails.guestEmail, "50.00", "WELCOME"]) {
      expect(message).toContain(value);
    }
    expect(message).toContain("Guest Example");
    expect(message).not.toContain(quote.clientToken);
    expect(message).not.toMatch(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/);
  }
});

test("undiscounted quotes omit the discount section", () => {
  const message = reservationWhatsAppMessage({ ...quote, discountHalalas: 0, discountCode: null }, "en");
  expect(message).not.toContain("Applied discount");
  expect(message).not.toContain("WELCOME");
  expect(message).toContain("\n\n*Guest details*\n");
});
