import { isUuid } from "../api";
export type StaySelection = {
  hotelId: string;
  roomTypeId: string;
  checkIn: string;
  checkOut: string;
  rooms: number;
  guests: number;
};
export function parseStaySelection(value: unknown): StaySelection | null {
  if (!value || typeof value !== "object") return null;
  const s = value as StaySelection;
  if (
    typeof s.hotelId !== "string" ||
    !isUuid(s.hotelId) ||
    typeof s.roomTypeId !== "string" ||
    !isUuid(s.roomTypeId) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(s.checkIn) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(s.checkOut) ||
    !Number.isInteger(s.rooms) ||
    s.rooms < 1 ||
    s.rooms > 10 ||
    !Number.isInteger(s.guests) ||
    s.guests < 1 ||
    s.guests > 50
  )
    return null;
  return {
    hotelId: s.hotelId,
    roomTypeId: s.roomTypeId,
    checkIn: s.checkIn,
    checkOut: s.checkOut,
    rooms: s.rooms,
    guests: s.guests,
  };
}
export function readStaySelection(): StaySelection | null {
  try {
    return parseStaySelection(
      JSON.parse(sessionStorage.getItem("raha-stay-selection") || "null"),
    );
  } catch {
    return null;
  }
}
