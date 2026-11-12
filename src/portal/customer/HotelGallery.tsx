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
      <div className="mb-8 grid min-h-52 place-items-center rounded-4xl p-8 text-center text-olive">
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
      {photos.length>1&&<div data-gallery-toolbar className="flex flex-wrap items-center justify-center gap-3 text-sm text-olive">
        <span dir="ltr">{selected+1} / {photos.length}</span>
        {!gallery.reducedMotion&&<button type="button" aria-pressed={gallery.paused} onClick={()=>gallery.setPaused(!gallery.paused)} className="flex min-h-11 items-center gap-2 rounded-full bg-teal px-5 font-bold text-white shadow-sm hover:bg-teal/90">
          {gallery.paused?<Play size={18}/>:<Pause size={18}/>}
          {gallery.paused?t('تشغيل العرض التلقائي','Play slideshow','Slayt gösterisini oynat'):t('إيقاف العرض التلقائي','Pause slideshow','Slayt gösterisini duraklat')}
        </button>}
      </div>}
      <figure
        className="mx-auto grid w-fit max-w-full gap-2"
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
        <div data-gallery-image-frame className="relative mx-auto w-fit max-w-full overflow-hidden rounded-2xl">
        <HotelImage token={token}
          src={current.src}
          referrerPolicy="no-referrer"
          alt={t(...current.label)}
          className="block h-auto max-h-[18rem] w-auto max-w-full object-contain sm:max-h-[30rem]"
          width="1200"
          height="800"
        />
        {photos.length > 1 && (
          <div
            dir="ltr"
            className="pointer-events-none absolute inset-x-2 top-1/2 flex -translate-y-1/2 justify-between"
          >
            <button
              type="button"
              aria-label={t(
                "الصورة السابقة",
                "Previous photo",
                "Önceki fotoğraf",
              )}
              className="pointer-events-auto grid h-11 w-11 place-items-center rounded-full bg-paper/95 text-coffee shadow ring-1 ring-coffee/10"
              onClick={() => gallery.step(-1)}
            >
              <ChevronLeft size={22} />
            </button>
            <button
              type="button"
              aria-label={t("الصورة التالية", "Next photo", "Sonraki fotoğraf")}
              className="pointer-events-auto grid h-11 w-11 place-items-center rounded-full bg-paper/95 text-coffee shadow ring-1 ring-coffee/10"
              onClick={() => gallery.step(1)}
            >
              <ChevronRight size={22} />
            </button>
          </div>
        )}
        </div>
        <figcaption aria-live={gallery.autoplay?'off':'polite'} aria-atomic="true" className="px-2 py-1 text-center text-sm">{t(...current.label)}</figcaption>
      </figure>
      {photos.length > 1 && (
        <>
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
