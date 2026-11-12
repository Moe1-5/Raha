export type Language = "ar" | "en" | "tr";

export const languages: {
  code: Language;
  label: string;
  shortLabel: string;
}[] = [
  { code: "ar", label: "العربية", shortLabel: "ع" },
  { code: "en", label: "English", shortLabel: "EN" },
  { code: "tr", label: "Türkçe", shortLabel: "TR" },
];

export const translations = {
  ar: {
    menu: "القائمة",
    closeMenu: "إغلاق القائمة",
    navHome: "الرئيسية",
    navHotels: "الفنادق",
    navOffers: "العروض",
    navAbout: "من نحن",
    navContact: "تواصل",
    heroEyebrow: "ضيافة منظمة في مكة المكرمة",
    heroTitle: "راحتك تبدأ من أول حجز.",
    heroBody:
      "فنادق مختارة وخدمة على مدار الساعة، مع فريق يساعدك من لحظة الاستفسار حتى الوصول.",
    startRequest: "ابدأ الحجز",
    exploreHotels: "استعرض الفنادق",
    service24: "خدمة 24 ساعة",
    freeWifi: "إنترنت مجاني",
    fastRequest: "طلب سريع",
    stayEyebrow: "إقامتك في مكة",
    stayTitle: "فنادق نرشحها لرحلتك",
    stayBody:
      "اختر الفندق المناسب، واستعرض الصور والخدمات، ثم اختر الغرفة وتواريخ إقامتك وتابع إلى الدفع عند توفر الحجز الإلكتروني.",
    makkah: "مكة المكرمة",
    featuredHotel: "فندق مميز",
    vertaName: "فندق فيرتا المحبس",
    vertaDescription:
      "إقامة مريحة في حي العزيزية مع إفطار وخدمة على مدار الساعة ونقل مجاني للحرم.",
    rafahyaName: "فندق رفاهية الكرام",
    rafahyaDescription:
      "غرف مرتبة في العزيزية مع مطعم وإفطار واستقبال متاح على مدار الساعة.",
    mirageName: "فندق مراج طيبة",
    diwanName: "فندق ديوان الهجرة",
    arjwanName: "فندق أرجوان روز",
    abrajName: "فندق أبراج طابة",
    mirageDescription:
      "غرف مجددة في المدينة المنورة مع إفطار واستقبال على مدار الساعة.",
    breakfast: "إفطار",
    haramTransfer: "نقل للحرم",
    restaurant: "مطعم",
    chooseHotel: "عرض الفندق والغرف",
    viewMap: "عرض الخريطة",
    aboutEyebrow: "عن رحلة الراحة",
    aboutTitle: "تنظيم واضح، ضيافة موثوقة، وراحة من البداية.",
    aboutBody:
      "نقدم حلول حجز الفنادق وخدمات الضيافة والنقل داخل مكة المكرمة، مع عناية بالتفاصيل وسهولة في التواصل.",
    serviceHotelTitle: "حجز الفنادق",
    serviceHotelBody: "خيارات إقامة مختارة ودعم قبل الوصول.",
    serviceTransportTitle: "خدمات النقل",
    serviceTransportBody: "تنظيم النقل داخل مكة وخدمة الحرم حيث تتوفر.",
    serviceHospitalityTitle: "الضيافة والإعاشة",
    serviceHospitalityBody: "تنسيق الإفطار والوجبات للمجموعات والضيوف.",
    requestEyebrow: "نموذج طلب اختياري",
    requestTitle: "أدخل التفاصيل، ونجهز رسالتك لواتساب.",
    requestBody:
      "هذا طلب أولي ولا يؤكد الحجز. يمكنك أيضاً استخدام أزرار واتساب السريعة دون تعبئة النموذج.",
    responseTitle: "لا يوجد تسجيل دخول",
    responseBody: "لا نخزن بياناتك؛ تُرسل التفاصيل فقط عند فتح واتساب.",
    hotelLabel: "الفندق",
    selectHotel: "اختر الفندق",
    arrivalLabel: "تاريخ الوصول",
    departureLabel: "تاريخ المغادرة",
    roomsLabel: "عدد الغرف",
    guestsLabel: "عدد الأشخاص",
    nameLabel: "الاسم",
    phoneLabel: "رقم الهاتف",
    notesLabel: "ملاحظات",
    namePlaceholder: "الاسم الكامل",
    phonePlaceholder: "+966",
    notesPlaceholder: "نوع الغرفة أو أي طلب إضافي",
    sendWhatsapp: "إرسال الطلب عبر واتساب",
    formError: "يرجى إكمال الحقول المطلوبة والتأكد من التواريخ.",
    footerIntro: "حلول فنادق وضيافة ونقل لرحلة أكثر راحة.",
    contactTitle: "تواصل معنا",
    followTitle: "تابعنا",
    legalName: "شركة رحلة الراحة للاستثمار",
    crLabel: "السجل التجاري",
    vatLabel: "الرقم الضريبي",
    rights: "جميع الحقوق محفوظة",
    whatsapp: "واتساب",
  },
  en: {
    menu: "Menu",
    closeMenu: "Close menu",
    navHome: "Home",
    navHotels: "Hotels",
    navOffers: "Offers",
    navAbout: "About",
    navContact: "Contact",
    heroEyebrow: "Organized hospitality in Makkah",
    heroTitle: "Comfort begins with your first reservation.",
    heroBody:
      "Selected hotels, round-the-clock service, and a team that supports you from your first question until arrival.",
    startRequest: "Start your reservation",
    exploreHotels: "Explore hotels",
    service24: "24-hour service",
    freeWifi: "Free Wi-Fi",
    fastRequest: "Quick request",
    stayEyebrow: "Your stay in Makkah",
    stayTitle: "Hotels selected for your journey",
    stayBody:
      "Choose a hotel, explore its photos and services, then select a room and dates and continue to checkout when online booking is available.",
    makkah: "Makkah",
    featuredHotel: "Featured hotel",
    vertaName: "Verta Hotel Mahbas",
    vertaDescription:
      "A comfortable stay in Al Aziziyah with breakfast, 24-hour service, and complimentary Haram transport.",
    rafahyaName: "Rafahya Al Karam Hotel",
    rafahyaDescription:
      "Well-kept rooms in Al Aziziyah with a restaurant, breakfast, and a 24-hour reception.",
    mirageName: "Mirage Taiba Hotel",
    diwanName: "Diwan Al Hijrah Hotel",
    arjwanName: "Arjwan Rose Hotel",
    abrajName: "Abraj Tabah Hotel",
    mirageDescription:
      "Renovated rooms in Madinah with breakfast and a 24-hour reception.",
    breakfast: "Breakfast",
    haramTransfer: "Haram transfer",
    restaurant: "Restaurant",
    chooseHotel: "View hotel & rooms",
    viewMap: "View map",
    aboutEyebrow: "About Rihlat Al Raha",
    aboutTitle:
      "Clear organization, trusted hospitality, comfort from the start.",
    aboutBody:
      "We provide hotel reservation, hospitality, and transport solutions in Makkah, with attention to detail and easy communication.",
    serviceHotelTitle: "Hotel reservations",
    serviceHotelBody: "Selected stays and support before arrival.",
    serviceTransportTitle: "Transport services",
    serviceTransportBody:
      "Organized transport in Makkah and Haram transfers where available.",
    serviceHospitalityTitle: "Hospitality & catering",
    serviceHospitalityBody:
      "Breakfast and meal coordination for groups and guests.",
    requestEyebrow: "Optional request form",
    requestTitle:
      "Enter the details and we will prepare your WhatsApp message.",
    requestBody:
      "This is an initial request, not a confirmed booking. You may also use the quick WhatsApp buttons without completing the form.",
    responseTitle: "No account required",
    responseBody:
      "We do not store your details; they are passed only when WhatsApp opens.",
    hotelLabel: "Hotel",
    selectHotel: "Choose a hotel",
    arrivalLabel: "Arrival date",
    departureLabel: "Departure date",
    roomsLabel: "Rooms",
    guestsLabel: "Guests",
    nameLabel: "Name",
    phoneLabel: "Phone number",
    notesLabel: "Notes",
    namePlaceholder: "Full name",
    phonePlaceholder: "+966",
    notesPlaceholder: "Room type or any additional request",
    sendWhatsapp: "Send request on WhatsApp",
    formError: "Please complete the required fields and check the dates.",
    footerIntro:
      "Hotel, hospitality, and transport solutions for an easier journey.",
    contactTitle: "Contact",
    followTitle: "Follow us",
    legalName: "Rihlat Al Raha Investment Company",
    crLabel: "Commercial registration",
    vatLabel: "VAT number",
    rights: "All rights reserved",
    whatsapp: "WhatsApp",
  },
  tr: {
    menu: "Menü",
    closeMenu: "Menüyü kapat",
    navHome: "Ana sayfa",
    navHotels: "Oteller",
    navOffers: "Kampanyalar",
    navAbout: "Hakkımızda",
    navContact: "İletişim",
    heroEyebrow: "Mekke ve Medine'de düzenli konaklama",
    heroTitle: "Konforunuz ilk rezervasyonla başlar.",
    heroBody:
      "Seçili oteller, 24 saat hizmet ve ilk sorunuzdan varışınıza kadar size destek olan bir ekip.",
    startRequest: "Rezervasyona başla",
    exploreHotels: "Otelleri incele",
    service24: "24 saat hizmet",
    freeWifi: "Ücretsiz Wi-Fi",
    fastRequest: "Hızlı talep",
    stayEyebrow: "Mekke ve Medine'deki konaklamanız",
    stayTitle: "Yolculuğunuz için seçili oteller",
    stayBody:
      "Otelinizi seçin, fotoğraf ve hizmetleri inceleyin; online rezervasyon açıksa oda ve tarih seçerek ödemeye geçin.",
    makkah: "Mekke",
    featuredHotel: "Öne çıkan otel",
    vertaName: "Verta Karim Otel",
    vertaDescription:
      "Mahbes bölgesinde restoran, kahvaltı ve 24 saat resepsiyon hizmeti sunan konforlu odalar.",
    rafahyaName: "Rafahya Al Karam Otel",
    rafahyaDescription:
      "Mahbes bölgesinde restoran, kahvaltı ve 24 saat resepsiyon hizmeti sunan konforlu odalar.",
    mirageName: "Mirage Taiba Otel",
    diwanName: "Diwan Al Hijrah Otel",
    arjwanName: "Arjwan Rose Otel",
    abrajName: "Abraj Tabah Otel",
    mirageDescription:
      "Medine'de merkezi konum, yenilenmiş odalar, kahvaltı ve 24 saat resepsiyon hizmeti.",
    breakfast: "Kahvaltı",
    haramTransfer: "Harem servisi",
    restaurant: "Restoran",
    chooseHotel: "Otel ve odaları görüntüle",
    viewMap: "Haritada gör",
    aboutEyebrow: "Rihlat Al Raha hakkında",
    aboutTitle:
      "Düzenli hizmet, güvenilir konaklama, ilk andan itibaren rahatlık.",
    aboutBody:
      "Mekke ve Medine'de otel rezervasyonu ve konaklama çözümleri sunuyor; ayrıntılara ve kolay iletişime önem veriyoruz.",
    serviceHotelTitle: "Otel rezervasyonu",
    serviceHotelBody: "Seçili konaklama ve varış öncesi destek.",
    serviceTransportTitle: "Ulaşım hizmetleri",
    serviceTransportBody:
      "Mekke içi ulaşım ve mevcut olduğu yerlerde Harem servisi.",
    serviceHospitalityTitle: "Konaklama ve yemek",
    serviceHospitalityBody:
      "Gruplar ve misafirler için kahvaltı ve yemek organizasyonu.",
    requestEyebrow: "İsteğe bağlı talep formu",
    requestTitle: "Bilgileri girin, WhatsApp mesajınızı hazırlayalım.",
    requestBody:
      "Bu bir ön taleptir ve rezervasyonu kesinleştirmez. Formu doldurmadan hızlı WhatsApp düğmelerini de kullanabilirsiniz.",
    responseTitle: "Hesap gerekmez",
    responseBody:
      "Bilgilerinizi saklamıyoruz; yalnızca WhatsApp açıldığında aktarılır.",
    hotelLabel: "Otel",
    selectHotel: "Otel seçin",
    arrivalLabel: "Giriş tarihi",
    departureLabel: "Çıkış tarihi",
    roomsLabel: "Oda",
    guestsLabel: "Kişi",
    nameLabel: "Ad soyad",
    phoneLabel: "Telefon",
    notesLabel: "Notlar",
    namePlaceholder: "Ad soyad",
    phonePlaceholder: "+90",
    notesPlaceholder: "Oda tipi veya ek talebiniz",
    sendWhatsapp: "Talebi WhatsApp'tan gönder",
    formError: "Lütfen zorunlu alanları doldurun ve tarihleri kontrol edin.",
    footerIntro:
      "Daha rahat bir yolculuk için otel, konaklama ve ulaşım çözümleri.",
    contactTitle: "İletişim",
    followTitle: "Bizi takip edin",
    legalName: "Rihlat Al Raha Yatırım Şirketi",
    crLabel: "Ticaret sicili",
    vatLabel: "Vergi numarası",
    rights: "Tüm hakları saklıdır",
    whatsapp: "WhatsApp",
  },
} as const;

export type TranslationKey = keyof typeof translations.ar;
export type Copy = { [Key in TranslationKey]: string };

export function getCopy(language: Language): Copy {
  return translations[language] as Copy;
}
