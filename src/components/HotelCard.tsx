import { ArrowRight, BedDouble, ExternalLink, MapPin } from "lucide-react";
import { HotelCardLink } from './HotelCardLink';

interface HotelCardProps {
  hotel: string;
  image: string;
  city: string;
  label: string;
  name: string;
  description: string;
  amenities: string[];
  bookingLabel: string;
  bookingHref: string;
  mapLabel: string;
  mapHref: string;
}

export function HotelCard({
  hotel,
  image,
  city,
  label,
  name,
  description,
  amenities,
  bookingLabel,
  bookingHref,
  mapLabel,
  mapHref,
}: HotelCardProps) {
  return (
    <article className="hotel-summary-card group relative isolate flex h-[31rem] flex-col overflow-hidden rounded-3xl border border-coffee/10 bg-porcelain transition duration-300 hover:-translate-y-0.5 hover:shadow-card sm:h-[28rem]">
      <HotelCardLink href={bookingHref} label={`${bookingLabel}: ${name}`} />
      <div
        className="relative grid h-40 shrink-0 place-items-center overflow-hidden bg-gradient-to-br from-teal to-teal-deep"
      >
        {image ? <img
          src={image}
          referrerPolicy="no-referrer"
          alt={name}
          className="h-full w-full object-cover"
          loading="lazy"
          width="1080"
          height="1440"
        /> : <BedDouble size={64} className="text-fawn" aria-hidden="true" />}
        <span className="absolute end-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-paper/95 px-3 py-1.5 text-xs font-black text-coffee shadow">
          <MapPin size={14} />
          {city}
        </span>
      </div>

      <div className="flex min-h-0 flex-1 flex-col p-4">
        <p className="mb-1 truncate text-xs font-black uppercase leading-4 tracking-[0.12em] text-olive">
          {label}
        </p>
        <h3 className="mb-2 h-12 shrink-0 line-clamp-2 break-words font-display text-lg font-black leading-6 text-coffee-deep" title={name}>
          {name}
        </h3>
        <p className="h-12 shrink-0 line-clamp-2 text-sm leading-6 text-coffee/65">
          {description}
        </p>

        <ul className="my-1.5 flex h-14 shrink-0 flex-wrap content-start gap-1.5 overflow-hidden" aria-label="Amenities">
          {amenities.slice(0,3).map((amenity) => (
            <li
              key={amenity}
              className="max-w-full truncate rounded-full bg-fawn-soft px-2 py-1 text-xs font-extrabold leading-4 text-coffee" title={amenity}
            >
              {amenity}
            </li>
          ))}
          {amenities.length>3&&<li className="rounded-full bg-fawn-soft px-2 py-1 text-xs font-extrabold leading-4 text-coffee" dir="ltr">+{amenities.length-3}</li>}
        </ul>

        <div className="mt-auto grid shrink-0 gap-2 border-t border-coffee/10 pt-3 sm:grid-cols-2">
          <a
            href={bookingHref}
            data-hotel={hotel}
            className="relative z-20 inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-[#196b51] px-3 py-2.5 text-center text-xs font-black leading-5 text-white transition hover:bg-[#125540]"
          >
            <ArrowRight
              size={18}
              className="rtl:rotate-180"
              aria-hidden="true"
            />
            <span className="min-w-0 truncate">{bookingLabel}</span>
          </a>
          <a
            href={mapHref}
            target="_blank"
            rel="noopener noreferrer"
            className="relative z-20 inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-coffee/15 bg-paper px-3 py-2.5 text-center text-xs font-black leading-5 text-coffee transition hover:bg-fawn-soft"
          >
            <ExternalLink size={16} aria-hidden="true" />
            <span className="min-w-0 truncate">{mapLabel}</span>
          </a>
        </div>
      </div>
    </article>
  );
}
