import { useState, type FormEvent } from "react";
import { BedDouble, Plus } from "lucide-react";
import { api, type Hotel, type RoomType, type City } from "../api";
import { useAction, useResource } from "../shared/hooks";
import { useLocale } from "../shared/Locale";
import {
  Alert,
  Button,
  Empty,
  Field,
  Loading,
  Panel,
  Status,
  field,
} from "../shared/ui";
import type { OperationsProps, RoomsResponse } from "./types";
import { HotelContentEditor } from './HotelContentEditor';
import { Cities, CitySelect } from './Cities';
import { RoomPhotosEditor } from './RoomPhotosEditor';
import { HotelMarketingMedia } from './SiteMedia';
const blankHotel = {
  slug: "",
  nameAr: "",
  nameEn: "",
  nameTr: "",
  city: "",
};
type Names = { nameAr: string; nameEn: string; nameTr: string };
function NameFields({
  value,
  update,
}: {
  value: Names;
  update: (value: Names) => void;
}) {
  const { t } = useLocale();
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      {(["nameAr", "nameEn", "nameTr"] as const).map((key, index) => (
        <Field
          key={key}
          label={
            [
              t("الاسم بالعربية", "Arabic name", "Arapça ad"),
              t("الاسم بالإنجليزية", "English name", "İngilizce ad"),
              t("الاسم بالتركية", "Turkish name", "Türkçe ad"),
            ][index]
          }
        >
          <input
            className={field}
            required
            minLength={2}
            maxLength={150}
            dir={index === 0 ? "rtl" : "ltr"}
            value={value[key]}
            onChange={(e) => update({ ...value, [key]: e.target.value })}
          />
        </Field>
      ))}
    </div>
  );
}
function HotelEditor({
  hotel,
  token,
  onSaved,
  cities,
}: {
  hotel: Hotel;
  token: string;
  onSaved: () => void;
  cities: City[];
}) {
  const { t } = useLocale(),
    action = useAction(),
    [value, setValue] = useState({ ...hotel });
  async function save(event: FormEvent) {
    event.preventDefault();
    await action.run(
      async () => {
        await api(`/v1/admin/hotels/${hotel.id}`, {
          method: "PATCH",
          token,
          body: {
            nameAr: value.nameAr,
            nameEn: value.nameEn,
            nameTr: value.nameTr,
            slug: value.slug,
            city: value.city,
            isActive: value.isActive,
            isPublished: value.isPublished,
          },
        });
        onSaved();
      },
      t("تم حفظ الفندق.", "Hotel saved.", "Otel kaydedildi."),
    );
  }
  return (
    <form onSubmit={save} className="grid gap-5">
      <Alert>{action.error}</Alert>
      <Alert success>{action.notice}</Alert>
      <NameFields
        value={value}
        update={(names) => setValue((v) => ({ ...v, ...names }))}
      />
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <Field label={t("معرّف الرابط", "URL slug", "URL adı")} hint={t("الجزء الأخير من رابط الفندق، مثال: verta-mahbas في /hotels/verta-mahbas. استخدم حروفًا إنجليزية صغيرة وأرقامًا وشرطات، دون مسافات.", "The last part of the hotel address, e.g. verta-mahbas in /hotels/verta-mahbas. Use lowercase letters, numbers and hyphens without spaces.")}>
          <input
            className={field}
            dir="ltr"
            required
            pattern="[a-z0-9]+(-[a-z0-9]+)*"
            maxLength={80}
            value={value.slug}
            onChange={(e) => setValue((v) => ({ ...v, slug: e.target.value }))}
          />
        </Field>
        <CitySelect cities={cities} value={value.city} onChange={city=>setValue(v=>({...v,city}))}/>
      </div>
      <label className="flex items-center gap-3 text-sm">
        <input
          type="checkbox"
          className="h-5 w-5 accent-teal"
          checked={!!value.isActive}
          onChange={(e) =>
            setValue((v) => ({ ...v, isActive: e.target.checked, isPublished: e.target.checked ? true : v.isPublished }))
          }
        />
        {t(
          "إظهار الفندق للعملاء (بعد التحقق من الأسعار والغرف)",
          "Make hotel bookable (only after verifying rooms and rates)",
          "Odalar ve fiyatlar doğrulanınca oteli aktif et",
        )}
      </label>
      <label className="flex items-center gap-3 text-sm"><input type="checkbox" className="h-5 w-5 accent-teal" disabled={!!value.isActive} checked={!!value.isPublished} onChange={e => setValue(v => ({ ...v, isPublished: e.target.checked }))} />{t('عرض الفندق في القائمة العامة (لا يفعّل الحجز)', 'Publish hotel in public catalogue (does not enable booking)')}</label>
      <Button type="submit" busy={action.busy}>
        {t("حفظ بيانات الفندق", "Save hotel", "Oteli kaydet")}
      </Button>
    </form>
  );
}
function RoomEditor({
  room,
  token,
  onSaved,
}: {
  room: RoomType;
  token: string;
  onSaved: () => void;
}) {
  const { t } = useLocale(),
    action = useAction(),
    [value, setValue] = useState({ ...room });
  async function save(event: FormEvent) {
    event.preventDefault();
    await action.run(
      async () => {
        await api(`/v1/admin/room-types/${room.id}`, {
          method: "PATCH",
          token,
          body: value,
        });
        onSaved();
      },
      t("تم حفظ الغرفة.", "Room saved.", "Oda kaydedildi."),
    );
  }
  return (
    <details className="rounded-2xl border border-coffee/10 p-4">
      <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 font-bold">
        {room.nameEn}
        <Status value={room.isActive ? "active" : "inactive"} />
      </summary>
      <form onSubmit={save} className="mt-5 grid gap-4">
        <Alert>{action.error}</Alert>
        <Alert success>{action.notice}</Alert>
        <NameFields
          value={value}
          update={(names) => setValue((v) => ({ ...v, ...names }))}
        />
        <Field
          label={t(
            "الحد الأقصى للضيوف لكل غرفة",
            "Guest capacity per room",
            "Oda misafir kapasitesi",
          )}
        >
          <input
            className={field}
            type="number"
            min={1}
            max={20}
            required
            value={value.maxGuests}
            onChange={(e) =>
              setValue((v) => ({ ...v, maxGuests: Number(e.target.value) }))
            }
          />
        </Field>
        <label className="flex gap-3 text-sm">
          <input
            className="h-5 w-5 accent-teal"
            type="checkbox"
            checked={!!value.isActive}
            onChange={(e) =>
              setValue((v) => ({ ...v, isActive: e.target.checked }))
            }
          />
          {t("نوع غرفة نشط", "Active room type", "Aktif oda tipi")}
        </label>
        <Button type="submit" busy={action.busy}>
          {t("حفظ الغرفة", "Save room", "Odayı kaydet")}
        </Button>
      </form>
    </details>
  );
}
export function Catalog(props: OperationsProps) {
  const cities=useResource<{cities:City[]}>('/v1/cities');
  const { t, name } = useLocale(),
    action = useAction(),
    [newHotel, setNewHotel] = useState(blankHotel),
    [newRoom, setNewRoom] = useState({
      nameAr: "",
      nameEn: "",
      nameTr: "",
      maxGuests: 2,
    });
  const selected = props.hotels.find((h) => h.id === props.hotelId),
    rooms = useResource<RoomsResponse>(
      selected ? `/v1/admin/hotels/${selected.id}/room-types` : null,
      props.token,
    );
  async function createHotel(event: FormEvent) {
    event.preventDefault();
    await action.run(
      async () => {
        await api("/v1/admin/hotels", {
          method: "POST",
          token: props.token,
          body: newHotel,
        });
        setNewHotel(blankHotel);
        props.refreshHotels();
      },
      t(
        "تم إنشاء الفندق كمسودة غير نشطة.",
        "Hotel created as an inactive draft.",
        "Otel pasif taslak olarak oluşturuldu.",
      ),
    );
  }
  async function createRoom(event: FormEvent) {
    event.preventDefault();
    await action.run(
      async () => {
        await api(`/v1/admin/hotels/${props.hotelId}/room-types`, {
          method: "POST",
          token: props.token,
          body: newRoom,
        });
        setNewRoom({ nameAr: "", nameEn: "", nameTr: "", maxGuests: 2 });
        rooms.refresh();
      },
      t(
        "تم إنشاء نوع الغرفة كمسودة.",
        "Room type created as a draft.",
        "Oda tipi taslak olarak oluşturuldu.",
      ),
    );
  }
  return (
    <div className="grid gap-6">
      <Alert>{action.error || rooms.error || cities.error}</Alert>
      <Alert success>{action.notice}</Alert>
      {selected ? (
        <Panel
          title={name(selected)}
          subtitle={t(
            "تحكم بالأسماء والمدينة والعرض العام والحجز. عدّل الصور والوصف والخدمات في القسم التالي.",
            "Manage names, city, publication and booking. Edit photos, descriptions and amenities below.",
            "Adları, şehri, yayın ve rezervasyonu yönetin. Fotoğrafları ve açıklamaları aşağıdan düzenleyin.",
          )}
        >
          <HotelEditor
            key={selected.id}
            hotel={selected}
            token={props.token}
            onSaved={props.refreshHotels}
            cities={cities.data?.cities||[]}
          />
        </Panel>
      ) : (
        <Empty
          title={t(
            "اختر فندقًا لإدارته",
            "Choose a hotel to manage",
            "Yönetmek için otel seçin",
          )}
        />
      )}
      {selected && <HotelContentEditor key={`${selected.id}:${JSON.stringify(selected.content)}`} hotel={selected} token={props.token} onSaved={props.refreshHotels} />}
      {selected&&<HotelMarketingMedia key={selected.id} hotel={selected} token={props.token}/>}
      <Panel
        title={t("الغرف والسعة", "Rooms & capacity", "Odalar ve kapasite")}
        action={<BedDouble className="text-olive" />}
      >
        {rooms.loading ? (
          <Loading />
        ) : rooms.data?.roomTypes.length ? (
          <div className="grid gap-3">
            {rooms.data.roomTypes.map((room) => (<div key={`${room.id}:${JSON.stringify(room)}`}>
              <RoomEditor
                key={`${room.id}:${room.isActive}:${room.maxGuests}:${room.nameEn}`}
                room={room}
                token={props.token}
                onSaved={rooms.refresh}
              />
              {selected&&<RoomPhotosEditor hotel={selected} room={room} token={props.token} onSaved={rooms.refresh}/>}
              </div>
            ))}
          </div>
        ) : (
          <Empty
            title={t(
              "لا توجد أنواع غرف بعد",
              "No room types yet",
              "Henüz oda tipi yok",
            )}
          />
        )}
        {selected && (
          <details className="mt-6">
            <summary className="cursor-pointer font-bold text-teal">
              {t("إضافة نوع غرفة", "Add a room type", "Oda tipi ekle")}
            </summary>
            <form className="mt-5 grid gap-4" onSubmit={createRoom}>
              <NameFields
                value={newRoom}
                update={(names) => setNewRoom((v) => ({ ...v, ...names }))}
              />
              <Field label={t("سعة الغرفة", "Capacity", "Kapasite")}>
                <input
                  required
                  type="number"
                  min={1}
                  max={20}
                  className={field}
                  value={newRoom.maxGuests}
                  onChange={(e) =>
                    setNewRoom((v) => ({
                      ...v,
                      maxGuests: Number(e.target.value),
                    }))
                  }
                />
              </Field>
              <Button type="submit" busy={action.busy}>
                <Plus size={17} />
                {t(
                  "إنشاء مسودة غرفة",
                  "Create room draft",
                  "Oda taslağı oluştur",
                )}
              </Button>
            </form>
          </details>
        )}
      </Panel>
      <Cities token={props.token} cities={cities.data?.cities||[]} onCreated={cities.refresh}/>
      <Panel
        title={t("إضافة فندق", "Add a hotel", "Otel ekle")}
        subtitle={t(
          "يُنشأ الفندق غير نشط. فعّله بعد مراجعة التفاصيل والتوفر.",
          "New hotels are inactive until reviewed and activated.",
          "Yeni oteller incelenene kadar pasiftir.",
        )}
      >
        <form onSubmit={createHotel} className="grid gap-4">
          <NameFields
            value={newHotel}
            update={(names) => setNewHotel((v) => ({ ...v, ...names }))}
          />
          <div className="grid items-start gap-4 sm:grid-cols-2">
            <Field label={t("معرّف الرابط", "URL slug", "URL adı")} hint={t("مثال: verta-mahbas. سيظهر في رابط الفندق: /hotels/verta-mahbas. حروف إنجليزية صغيرة وأرقام وشرطات دون مسافات.", "Example: verta-mahbas becomes /hotels/verta-mahbas. Use lowercase letters, numbers and hyphens without spaces.")}>
              <input
                className={field}
                required
                dir="ltr"
                pattern="[a-z0-9]+(-[a-z0-9]+)*"
                maxLength={80}
                value={newHotel.slug}
                onChange={(e) =>
                  setNewHotel((v) => ({ ...v, slug: e.target.value }))
                }
              />
            </Field>
            <CitySelect cities={cities.data?.cities||[]} loading={cities.loading} value={newHotel.city} onChange={city=>setNewHotel(v=>({...v,city}))}/>
          </div>
          <Button type="submit" busy={action.busy} disabled={cities.loading||!newHotel.city}>
            <Plus size={17} />
            {t(
              "إنشاء مسودة فندق",
              "Create hotel draft",
              "Otel taslağı oluştur",
            )}
          </Button>
        </form>
      </Panel>
    </div>
  );
}
