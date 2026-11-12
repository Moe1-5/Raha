import { MapPin, Sparkles } from "lucide-react";
import { type Hotel } from "../api";
import { PortalLocale, useLocale } from "../shared/Locale";
import { Alert, CustomerHeader, Loading } from "../shared/ui";
import { useResource } from "../shared/hooks";
import { hotelContent, resolveHotelContent } from "./hotel-content";
import { groupHotels, cityLabel } from "./hotel-groups";
import { HotelListingCard } from './HotelListingCard';

export function HotelsPage() {
  return (
    <PortalLocale>
      <Hotels />
    </PortalLocale>
  );
}
function Hotels() {
  const { t } = useLocale(),
    catalog = useResource<{ hotels: Hotel[] }>("/v1/hotels");
  const presentation = useResource<{ hotels: Hotel[] }>('/v1/hotel-content');
  const hotels = presentation.data ? presentation.data.hotels.map(resolveHotelContent) : hotelContent;
  return (
    <div className="portal-root">
      <CustomerHeader />
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
        <p className="eyebrow">
          {t(
            "إقامتك تبدأ هنا",
            "Your stay starts here",
            "Konaklamanız burada başlar",
          )}
        </p>
        <h1 className="text-3xl font-extrabold leading-[1.6] sm:text-5xl">
          {t(
            "اختر فندقك، واكتشف التفاصيل.",
            "Choose a hotel. Discover your stay.",
            "Otelinizi seçin, konaklamanızı keşfedin.",
          )}
        </h1>
        <p className="mb-8 mt-3 max-w-2xl text-sm leading-8 text-coffee/60">
          {t(
            "استعرض الصور والخدمات، ثم اختر نوع الغرفة وتواريخ الإقامة من صفحة الفندق.",
            "Explore photographs and services, then choose a room and dates on the hotel’s page.",
            "Fotoğraf ve hizmetleri inceleyin, ardından otel sayfasında oda ve tarih seçin.",
          )}
        </p>
        <Alert>{catalog.error || presentation.error}</Alert>
        {catalog.loading && <Loading />}
        <div className="grid gap-12 sm:gap-16">
          {groupHotels(hotels).map((group) => (
            <section key={group.city} aria-labelledby={`city-${group.city}`}>
              <div className="mb-7 grid grid-cols-[3rem_minmax(0,1fr)] items-center gap-x-3 gap-y-3 sm:flex sm:gap-6">
                <span
                  aria-hidden="true"
                  className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-fawn/50 bg-fawn-soft text-olive"
                >
                  <MapPin size={24} />
                </span>
                <div className="min-w-0 sm:shrink-0">
                  <p className="mb-1 text-[0.65rem] font-extrabold tracking-widest text-olive">
                    {t(
                      "وجهتك القادمة",
                      "YOUR NEXT DESTINATION",
                      "SIRADAKİ DURAĞINIZ",
                    )}
                  </p>
                  <h2
                    id={`city-${group.city}`}
                    className="text-2xl font-extrabold leading-[1.6] sm:text-3xl"
                  >
                    {cityLabel(group.hotels[0],t)}
                  </h2>
                </div>
                <div
                  aria-hidden="true"
                  className="col-span-2 flex min-w-0 flex-1 items-center gap-2 text-olive/60"
                >
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-fawn" />
                  <span className="h-px flex-1 bg-gradient-to-r from-fawn/30 via-fawn to-fawn/30" />
                  <Sparkles size={17} />
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-fawn" />
                </div>
              </div>
              <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                {group.hotels.map((hotel) => {
                  const online = catalog.data?.hotels.some(
                      (h) => h.slug === hotel.slug && h.roomTypes?.length,
                    );
                  return (
                    <HotelListingCard key={hotel.slug} hotel={hotel} online={!!online} />
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </main>
    </div>
  );
}
