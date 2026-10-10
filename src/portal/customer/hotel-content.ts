import type { Hotel } from "../api";
import { hotelGalleryPhotos } from "./hotel-gallery-photos";
export type HotelContent = Hotel & {
  description: [string, string, string];
  photos: { src: string; label: [string, string, string] }[];
  amenities: [string, string, string][];
};
const photo = (file: string, ar: string, en: string, tr: string) => ({
  src: `/assets/marketing/${file}.jpg`,
  label: [ar, en, tr] as [string, string, string],
});
const common: [string, string, string][] = [
  ["خدمة العملاء", "Guest service", "Misafir hizmetleri"],
  ["واي فاي مجاني", "Free Wi-Fi", "Ücretsiz Wi-Fi"],
];
export const hotelContent: HotelContent[] = [
  {
    id: "",
    slug: "verta-hotel-mahbas",
    nameAr: "فندق فيرتا المحبس",
    nameEn: "Verta Hotel Mahbas",
    nameTr: "Verta Hotel Mahbas",
    city: "makkah",
    description: [
      "إقامة في محبس الجن بمكة، مع بوفية تركي مفتوح وخدمة نقل من وإلى الحرم. تواصل معنا لتأكيد تفاصيل الخدمات قبل الحجز.",
      "A stay in Mahbas Al Jin, Makkah, with a Turkish open buffet and transport to and from the Haram. Contact us to confirm service arrangements before booking.",
      "Mekke Mahbas Al Jin’de Türk açık büfesi ve Harem ulaşımı sunan konaklama. Hizmet ayrıntılarını rezervasyon öncesinde teyit edin.",
    ],
    photos: [
      photo(
        "verta-room",
        "غرف فيرتا المحبس",
        "Verta Mahbas rooms",
        "Verta Mahbas odaları",
      ),
      photo(
        "verta-buffet",
        "بوفية فيرتا المحبس",
        "Verta Mahbas buffet",
        "Verta Mahbas açık büfesi",
      ),
    ],
    amenities: [
      ...common,
      ["500 غرفة", "500 rooms", "500 oda"],
      ["13 مصعدًا", "13 lifts", "13 asansör"],
      ["بوفية تركي", "Turkish buffet", "Türk açık büfesi"],
      [
        "مصلى للرجال والنساء",
        "Men’s and women’s prayer rooms",
        "Kadın ve erkek mescitleri",
      ],
      [
        "مواقف خاصة مسبقة الدفع",
        "Prepaid private parking",
        "Ön ödemeli özel otopark",
      ],
      ["مسار نسك", "Nusuk route", "Nusuk güzergâhı"],
      ["نقل من وإلى الحرم", "Haram transport", "Harem ulaşımı"],
    ],
  },
  {
    id: "",
    slug: "rafahya-al-kiram",
    nameAr: "فندق رفاهية الكرام",
    nameEn: "Rafahya Al Kiram Hotel",
    nameTr: "Rafahya Al Kiram Otel",
    city: "makkah",
    description: [
      "تعرّف على غرف الفندق وصالة الاستقبال والبوفية في مكة. اختر تواريخ إقامتك لعرض التوفر الفعلي عندما تكون الحجوزات الإلكترونية متاحة.",
      "Explore the hotel’s rooms, reception and buffet in Makkah. Choose your dates for live availability when online booking is available.",
      "Mekke’deki otelin odalarını, resepsiyonunu ve açık büfesini keşfedin. Online rezervasyon açık olduğunda tarihlerinizle müsaitliği kontrol edin.",
    ],
    photos: [
      photo(
        "rafahya-room",
        "غرف رفاهية الكرام",
        "Rafahya Al Kiram rooms",
        "Rafahya Al Kiram odaları",
      ),
      photo(
        "rafahya-lobby",
        "صالة الاستقبال",
        "Reception lounge",
        "Resepsiyon salonu",
      ),
      photo("raf-buffet", "البوفية", "Buffet", "Açık büfe"),
    ],
    amenities: [
      ["مطعم وبوفية", "Restaurant & buffet", "Restoran ve açık büfe"],
      ["خدمة 24 ساعة", "24-hour service", "24 saat hizmet"],
    ],
  },
  ...(
    [
      [
        "miraj-tayba",
        "فندق مِراج طيبة",
        "Miraj Tayba Hotel",
        "Mirage Taiba Otel",
        "miraj-taiba",
      ],
      [
        "diwan-al-hijrah",
        "فندق ديوان الهجرة",
        "Diwan Al Hijrah Hotel",
        "Diwan Al Hijrah Otel",
        "diwan-al-hijrah",
      ],
      [
        "arjwan-al-rose",
        "فندق أرجوان روز",
        "Arjwan Al Rose Hotel",
        "Arjwan Al Rose Otel",
        "arjwan-rose",
      ],
      [
        "abraj-tabah",
        "فندق أبراج طابة",
        "Abraj Tabah Hotel",
        "Abraj Tabah Otel",
        "abraj-tabah",
      ],
    ] as const
  ).map(
    ([slug, nameAr, nameEn, nameTr, file]): HotelContent => ({
      id: "",
      slug,
      nameAr,
      nameEn,
      nameTr,
      city: "madinah",
      description: [
        "إقامة في المدينة المنورة. استعرض الصور المتاحة، وتواصل معنا لتأكيد الخدمات وأنواع الغرف قبل الحجز.",
        "A stay in Madinah. Explore the available photographs and confirm services and room options with our team before booking.",
        "Medine’de konaklama. Fotoğrafları inceleyin; hizmet ve oda ayrıntılarını ekibimizle teyit edin.",
      ],
      photos: [photo(file, nameAr, nameEn, nameTr)],
      amenities: [],
    }),
  ),
];
for (const hotel of hotelContent) {
  hotel.photos = hotelGalleryPhotos[hotel.slug] || hotel.photos;
}
export const hotelHref = (slug: string) =>
  `/hotels/${encodeURIComponent(slug)}`;

export function resolveHotelContent(hotel: Hotel): HotelContent {
  const previous = hotelContent.find(value => value.slug === hotel.slug);
  const presentation = hotel.content ?? (previous ? { description: previous.description, photos: previous.photos, amenities: previous.amenities } : { description: ['', '', ''] as [string, string, string], photos: [], amenities: [] });
  return { ...hotel, ...presentation };
}
