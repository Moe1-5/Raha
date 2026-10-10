type Photo = { src: string; label: [string, string, string] };
const image = (
  slug: string,
  index: number,
  ar: string,
  en: string,
  tr: string,
): Photo => ({
  src: `/assets/hotels/${slug}/photo-${index}.webp`,
  label: [ar, en, tr],
});
const room = (slug: string, index: number, angle: number) =>
  image(
    slug,
    index,
    `غرف الفندق · زاوية ${angle}`,
    `Hotel rooms · view ${angle}`,
    `Otel odaları · görünüm ${angle}`,
  );
// Marketing photographs only: room names, capacity and availability come from the API.
export const hotelGalleryPhotos: Record<string, Photo[]> = {
  "verta-hotel-mahbas": [
    {
      src: "/assets/marketing/verta-room.jpg",
      label: ["غرف فيرتا المحبس", "Verta Mahbas rooms", "Verta Mahbas odaları"],
    },
    room("verta-hotel-mahbas", 2, 2),
    room("verta-hotel-mahbas", 3, 3),
    room("verta-hotel-mahbas", 1, 4),
    {
      src: "/assets/marketing/verta-buffet.jpg",
      label: [
        "بوفية فيرتا المحبس",
        "Verta Mahbas buffet",
        "Verta Mahbas açık büfesi",
      ],
    },
  ],
  "rafahya-al-kiram": [
    room("rafahya-al-kiram", 4, 1),
    room("rafahya-al-kiram", 5, 2),
    room("rafahya-al-kiram", 6, 3),
    image(
      "rafahya-al-kiram",
      2,
      "صالة الاستقبال",
      "Reception lounge",
      "Resepsiyon salonu",
    ),
    image(
      "rafahya-al-kiram",
      1,
      "مرافق الحمام",
      "Bathroom facilities",
      "Banyo olanakları",
    ),
    {
      src: "/assets/marketing/raf-buffet.jpg",
      label: ["البوفية", "Buffet", "Açık büfe"],
    },
  ],
  "miraj-tayba": [
    room("miraj-tayba", 4, 1),
    room("miraj-tayba", 3, 2),
    room("miraj-tayba", 5, 3),
    image(
      "miraj-tayba",
      7,
      "واجهة الفندق",
      "Hotel exterior",
      "Otel dış görünümü",
    ),
  ],
  "diwan-al-hijrah": [
    room("diwan-al-hijrah", 4, 1),
    room("diwan-al-hijrah", 6, 2),
    image(
      "diwan-al-hijrah",
      3,
      "الاستقبال والمصاعد",
      "Reception and lifts",
      "Resepsiyon ve asansörler",
    ),
    image(
      "diwan-al-hijrah",
      2,
      "واجهة الفندق",
      "Hotel exterior",
      "Otel dış görünümü",
    ),
  ],
  "arjwan-al-rose": [
    room("arjwan-al-rose", 3, 1),
    room("arjwan-al-rose", 2, 2),
    image(
      "arjwan-al-rose",
      1,
      "واجهة الفندق",
      "Hotel exterior",
      "Otel dış görünümü",
    ),
    image(
      "arjwan-al-rose",
      4,
      "مرافق الحمام",
      "Bathroom facilities",
      "Banyo olanakları",
    ),
  ],
  "abraj-tabah": [
    room("abraj-tabah", 1, 1),
    room("abraj-tabah", 5, 2),
    room("abraj-tabah", 6, 3),
    room("abraj-tabah", 7, 4),
    image(
      "abraj-tabah",
      3,
      "صالة الاستقبال",
      "Reception lounge",
      "Resepsiyon salonu",
    ),
  ],
};
