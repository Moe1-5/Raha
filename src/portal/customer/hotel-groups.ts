export const hotelCities = ["makkah", "madinah"] as const;
export function groupHotels<T extends { city: string }>(hotels: T[]) {
  return [...new Set<string>([...hotelCities,...hotels.map(hotel=>hotel.city)])]
    .map((city) => ({
      city,
      hotels: hotels.filter((hotel) => hotel.city === city),
    }))
    .filter((group) => group.hotels.length > 0);
}

export function cityLabel(hotel: {city:string;cityNameAr?:string;cityNameEn?:string;cityNameTr?:string} | undefined | null, t:(ar:string,en:string,tr?:string)=>string) {
  if(!hotel)return t('المدينة','City','Şehir');
  if(hotel.cityNameAr&&hotel.cityNameEn)return t(hotel.cityNameAr,hotel.cityNameEn,hotel.cityNameTr||hotel.cityNameEn);
  if(hotel.city==='makkah')return t('مكة المكرمة','Makkah','Mekke');
  if(hotel.city==='madinah')return t('المدينة المنورة','Madinah','Medine');
  return hotel.city;
}
