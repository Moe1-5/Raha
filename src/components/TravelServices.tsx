import { BusFront, Plane } from 'lucide-react';
import { SiWhatsapp } from 'react-icons/si';
import type { Language } from '../i18n';
import { useSiteMedia } from '../portal/shared/site-media';
import { MarketingImageSlider, type MarketingSlide } from './MarketingImageSlider';
import { travelWhatsappUrl } from '../lib/whatsapp';

export const travelHeroCopy={eyebrow:'Uçuş ve otobüs organizasyonu',title:'Yolculuğunuzu birlikte planlayalım.',body:'Umre acentaları ve gruplar için tarifeli, zincir ve charter uçuşlar; devre kamil otobüs hizmetleri ve grup transferleri. Programınızı paylaşın, seyahatinizi birlikte planlayalım.',contact:"WhatsApp'tan bilgi al",explore:'Hizmetleri incele'};
export const travelCopy={
  ar:{
    eyebrow:'للشركات والمجموعات',title:'نرتب رحلتكم، من الطيران إلى الطريق.',
    body:'نساعد شركات العمرة والمجموعات في تنسيق رحلات الطيران وخدمات الحافلات والتنقلات. شاركنا برنامجك لنخطط لرحلتك معًا.',
    offers:'العروض الحالية',contact:'للطيران والحافلات:',hotelNote:'تستمر حجوزات الفنادق عبر الرقم الحالي.',
    flight:{label:'خدمات الطيران',title:'تنسيق رحلات الطيران المنتظمة والعارضة للمجموعات',body:'نساعد في تنظيم رحلات الطيران لشركات العمرة والمجموعات. تواصل معنا لمعرفة الخيارات المناسبة لتواريخك وعدد المسافرين والتوفر.',button:'استفسر عن الطيران',message:'السلام عليكم، أرغب في الاستفسار عن تنظيم رحلات الطيران لمجموعتنا.'},
    bus:{label:'خدمات الحافلات',title:'خدمات الحافلات وتنقلات المجموعات',body:'تنسيق الحافلات للتنقلات وبرامج الزيارات. شاركنا المسار والتواريخ وعدد الركاب لنخطط لخيارات النقل معًا.',button:'استفسر عن الحافلات',message:'السلام عليكم، أرغب في الاستفسار عن خدمات الحافلات وتنقلات مجموعتنا.'},
  },
  en:{
    eyebrow:'For agencies and groups',title:'Plan your journey, from the skies to the road.',
    body:'We help Umrah agencies and groups coordinate flights, bus services and group transfers. Share your itinerary so we can plan your journey together.',
    offers:'Current offers',contact:'Flights and buses:',hotelNote:'Hotel reservations continue through the existing number.',
    flight:{label:'Flight services',title:'Scheduled, series and charter flight arrangements',body:'We coordinate flight arrangements for Umrah agencies and groups. Contact our team for options suited to your dates, group size and availability.',button:'Ask about flights',message:'Hello, I would like information about flight arrangements for our group.'},
    bus:{label:'Bus services',title:'Bus services and group transport',body:'Bus arrangements for group transfers and visit itineraries. Share your route, dates and passenger count so we can plan your transport options together.',button:'Ask about buses',message:'Hello, I would like information about bus services and transfers for our group.'},
  },
  tr:{
    eyebrow:'Acentalara ve gruplara özel',title:'Gökyüzünden yola, yolculuğunuzu birlikte planlayalım.',body:travelHeroCopy.body,
    offers:'Güncel teklifler',contact:'Uçuş ve otobüs için:',hotelNote:'Otel rezervasyonları mevcut numaradan devam eder.',
    flight:{label:'Uçuş hizmetleri',title:'Tarifeli, zincir ve charter uçuş çözümleri',body:'Umre acentaları ve gruplar için uçuş organizasyonunu koordine ediyoruz. Tarihlerinize, kişi sayınıza ve müsaitliğe uygun seçenekler için ekibimizle görüşün.',button:'Uçuş için bilgi al',message:'Merhaba, grubumuz için tarifeli, zincir veya charter uçuş organizasyonu hakkında bilgi almak istiyorum.'},
    bus:{label:'Otobüs hizmetleri',title:'Devre kamil hizmetleri ve grup ulaşımı',body:'Grup transferleri ve ziyaret programlarınız için otobüs organizasyonu. Güzergâhınızı, tarihlerinizi ve yolcu sayınızı paylaşın; ulaşım seçeneklerini birlikte planlayalım.',button:'Otobüs için bilgi al',message:'Merhaba, grubumuz için devre kamil otobüs hizmetleri ve transfer organizasyonu hakkında bilgi almak istiyorum.'},
  },
};

export function TravelServices({language}:{language:Language}) {
  const media=useSiteMedia(),copy=travelCopy[language];
  return <TravelServicesContent language={language} flight={media.slides('travel-flight',language,copy.flight.label)}
    bus={media.slides('travel-bus',language,copy.bus.label)} offers={media.slides('offers',language,copy.offers)}/>;
}

/** Each gallery controls only its own optional card and selected language. */
export function TravelServicesContent({language,flight,bus,offers}:{language:Language;flight:MarketingSlide[];bus:MarketingSlide[];offers:MarketingSlide[]}) {
  const copy=travelCopy[language];
  const services=[{slot:'travel-flight',Icon:Plane,slides:flight,...copy.flight},{slot:'travel-bus',Icon:BusFront,slides:bus,...copy.bus}].filter(s=>s.slides.length>0);
  if(!services.length&&!offers.length)return null;
  return <section id={services.length?'travel-services':'offers'} lang={language} dir={language==='ar'?'rtl':'ltr'} className="scroll-mt-28 bg-teal py-12 text-white sm:py-16">
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
      {services.length>0&&<>
        <p className="mb-3 text-xs font-bold uppercase tracking-widest text-fawn">{copy.eyebrow}</p>
        <h2 className="max-w-3xl font-display text-3xl font-black leading-normal sm:text-4xl">{copy.title}</h2>
        <p className="mt-4 max-w-3xl text-sm leading-7 text-white/75">{copy.body}</p>
        <div className={`mt-8 grid gap-5 ${services.length>1?'md:grid-cols-2':'mx-auto max-w-lg'}`}>
          {services.map(s=><article key={s.slot} data-service={s.slot} className="flex min-w-0 flex-col overflow-hidden rounded-3xl border border-white/15 bg-white/5">
            <div className="mx-auto w-full max-w-sm p-3"><MarketingImageSlider slides={s.slides} language={language}/></div>
            <div className="flex flex-1 flex-col p-5"><p className="flex items-center gap-2 text-xs font-bold text-fawn"><s.Icon size={18}/>{s.label}</p><h3 className="mt-3 text-xl font-bold leading-8">{s.title}</h3><p className="mb-5 mt-3 text-sm leading-7 text-white/75">{s.body}</p><a data-travel-contact href={travelWhatsappUrl(s.message)} target="_blank" rel="noopener noreferrer" className="mt-auto inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-fawn px-4 py-3 text-sm font-bold text-coffee-deep"><SiWhatsapp/>{s.button}</a></div>
          </article>)}
        </div>
      </>}
      {offers.length>0&&<div id={services.length?'offers':undefined} className={`scroll-mt-28 ${services.length?'mt-8':''}`} data-optional-offers>
        {services.length?<h3 className="mb-4 text-xl font-bold">{copy.offers}</h3>:<h2 className="mb-4 text-3xl font-bold">{copy.offers}</h2>}
        <div className="mx-auto max-w-sm"><MarketingImageSlider slides={offers} language={language} footer/></div>
      </div>}
      {services.length>0&&<p className="mt-6 border-t border-white/15 pt-5 text-sm text-white/75">{copy.contact} <a href="tel:+905547490137" className="font-bold text-fawn" dir="ltr">+90 554 749 01 37</a> · {copy.hotelNote}</p>}
    </div>
  </section>;
}
