import { ArrowRight, BedDouble, MapPin } from 'lucide-react';
import { HotelCardLink } from '../../components/HotelCardLink';
import { hotelImageSrc, type Hotel } from '../api';
import { useLocale } from '../shared/Locale';
import { hotelHref, resolveHotelContent } from './hotel-content';
import { cityLabel } from './hotel-groups';

export function HotelListingCard({ hotel, online }: { hotel: Hotel; online: boolean }) {
  const { t, name } = useLocale();
  const content = resolveHotelContent(hotel), href = hotelHref(hotel.slug);
  const viewLabel = t('عرض الفندق والغرف', 'View hotel & rooms', 'Otel ve odaları görüntüle');
  return (
    <article className="group relative isolate overflow-hidden rounded-3xl border border-coffee/10 bg-paper shadow-sm transition duration-300 hover:-translate-y-0.5 hover:shadow-card">
      <HotelCardLink href={href} label={`${viewLabel}: ${name(hotel)}`} />
      <div className="bg-fawn-soft">
        {content.photos[0] ? (
          <img src={hotelImageSrc(content.photos[0].src)} alt={name(hotel)} width="900" height="600" loading="lazy" className="aspect-video max-h-56 w-full object-cover" />
        ) : (
          <span className="grid aspect-video max-h-56 place-items-center text-olive"><BedDouble size={48} aria-hidden="true" /></span>
        )}
      </div>
      <div className="p-4 sm:p-5">
        <p className="mb-1.5 flex items-center gap-2 text-xs text-olive"><MapPin size={15} aria-hidden="true" />{cityLabel(hotel,t)}</p>
        <h3 className="h-14 line-clamp-2 break-words text-lg font-extrabold leading-7" title={name(hotel)}>{name(hotel)}</h3>
        <p className="my-3 h-12 line-clamp-2 text-sm leading-6 text-coffee/60">
          {online ? t('تحقق من الغرف المتاحة والأسعار لتواريخك.', 'Check available rooms and rates for your dates.', 'Tarihleriniz için müsait oda ve fiyatları kontrol edin.')
            : t('اكتشف الفندق وتواصل معنا لتأكيد التوفر.', 'Discover the hotel and contact us to confirm availability.', 'Oteli keşfedin ve müsaitliği teyit edin.')}
        </p>
        <a className="portal-button portal-button-primary relative z-20 w-full" href={href}>
          {viewLabel}<ArrowRight size={17} className="rtl:rotate-180" aria-hidden="true" />
        </a>
      </div>
    </article>
  );
}
