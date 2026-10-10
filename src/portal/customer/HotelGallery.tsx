import { useEffect, useRef } from "react";
import {
  BedDouble,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
} from "lucide-react";
import { useLocale } from "../shared/Locale";
import type { HotelContent } from "./hotel-content";
import { useGallery } from "./use-gallery";
import { hotelImageSrc } from '../api';
import { HotelImage } from '../shared/HotelImage';

export function HotelGallery({ content, token }: { content?: HotelContent; token?: string }) {
  const { t } = useLocale();
  const photos = content?.photos || [];
  const gallery = useGallery(photos.length, content?.slug),
    { selected, setSelected } = gallery;
  const current = photos[selected] || photos[0];
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const next = photos[(selected + 1) % photos.length];
    if (next && gallery.autoplay && !token) {
      const image = new Image();
      image.referrerPolicy = 'no-referrer';
      image.src = hotelImageSrc(next.src);
    }
  }, [photos, selected, gallery.autoplay, token]);
  if (!current)
    return (
      <div className="mb-8 grid min-h-52 place-items-center rounded-4xl bg-fawn-soft p-8 text-center text-olive">
        <div>
          <BedDouble size={48} className="mx-auto mb-3" />
          <p>
            {t(
              "صور هذا الفندق لم تُضف بعد.",
              "Photos for this hotel have not been added yet.",
              "Bu otelin fotoğrafları henüz eklenmedi.",
            )}
          </p>
        </div>
      </div>
    );
  return (
    <section
      ref={gallery.container}
      aria-label={t("صور الفندق", "Hotel photographs", "Otel fotoğrafları")}
      aria-roledescription={t("عرض شرائح", "Carousel", "Slayt gösterisi")}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") gallery.setHovering(true);
      }}
      onPointerLeave={() => gallery.setHovering(false)}
      onFocusCapture={() => gallery.setFocused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget))
          gallery.setFocused(false);
      }}
      className="mb-8 grid min-w-0 gap-3"
    >
      <figure
        className="relative overflow-hidden rounded-4xl border border-coffee/10 bg-fawn-soft"
        onTouchStart={(event) => {
          const touch = event.touches[0];
          touchStart.current = { x: touch.clientX, y: touch.clientY };
        }}
        onTouchEnd={(event) => {
          const start = touchStart.current,
            end = event.changedTouches[0];
          touchStart.current = null;
          if (
            start &&
            Math.abs(end.clientX - start.x) > 50 &&
            Math.abs(end.clientX - start.x) > Math.abs(end.clientY - start.y)
          )
            gallery.step(end.clientX < start.x ? 1 : -1);
        }}
      >
        <HotelImage token={token}
          src={current.src}
          referrerPolicy="no-referrer"
          alt={t(...current.label)}
          className="h-[18rem] w-full object-contain sm:h-[30rem]"
          width="1200"
          height="800"
        />
        <figcaption
          aria-live={gallery.autoplay ? "off" : "polite"}
          aria-atomic="true"
          className="bg-paper px-5 py-3 text-sm"
        >
          {t(...current.label)}
        </figcaption>
        {photos.length > 1 && (
          <div
            dir="ltr"
            className="absolute inset-x-3 top-1/2 flex justify-between"
          >
            <button
              type="button"
              aria-label={t(
                "الصورة السابقة",
                "Previous photo",
                "Önceki fotoğraf",
              )}
              className="grid h-12 w-12 place-items-center rounded-full bg-paper shadow"
              onClick={() => gallery.step(-1)}
            >
              <ChevronLeft size={22} />
            </button>
            <button
              type="button"
              aria-label={t("الصورة التالية", "Next photo", "Sonraki fotoğraf")}
              className="grid h-12 w-12 place-items-center rounded-full bg-paper shadow"
              onClick={() => gallery.step(1)}
            >
              <ChevronRight size={22} />
            </button>
          </div>
        )}
      </figure>
      {photos.length > 1 && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-olive">
            <span dir="ltr">
              {selected + 1} / {photos.length}
            </span>
            {!gallery.reducedMotion && (
              <button
                type="button"
                onClick={() => gallery.setPaused(!gallery.paused)}
                className="flex min-h-11 items-center gap-2 rounded-full border border-coffee/10 bg-paper px-4 font-bold hover:bg-fawn-soft"
              >
                {gallery.paused ? <Play size={15} /> : <Pause size={15} />}
                {gallery.paused
                  ? t(
                      "تشغيل العرض التلقائي",
                      "Play slideshow",
                      "Slayt gösterisini oynat",
                    )
                  : t(
                      "إيقاف العرض التلقائي",
                      "Pause slideshow",
                      "Slayt gösterisini duraklat",
                    )}
              </button>
            )}
          </div>
          <div className="flex gap-3 overflow-x-auto pb-2">
            {photos.map((photo, index) => (
              <button
                key={photo.src}
                type="button"
                aria-label={t(...photo.label)}
                aria-pressed={selected === index}
                onClick={() => setSelected(index)}
                className={`shrink-0 overflow-hidden rounded-xl border-2 ${selected === index ? "border-teal" : "border-transparent"}`}
              >
                <HotelImage token={token}
                  src={photo.src}
                  alt=""
                  className="h-20 w-28 object-cover"
                  loading="lazy"
                  width="112"
                  height="80"
                />
              </button>
            ))}
          </div>
        </>
      )}
      <p className="text-xs leading-6 text-coffee/60">
        {t(
          "صور الفندق للتعريف به؛ تخطيط الغرفة ومرافقها يتأكد حسب النوع المختار.",
          "Hotel photographs are illustrative; the layout and facilities depend on your chosen room type.",
          "Otel fotoğrafları tanıtım amaçlıdır; oda düzeni ve olanakları seçilen tipe göre değişir.",
        )}
      </p>
    </section>
  );
}
