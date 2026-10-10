import type { Hotel, Role, RoomType } from "../api";
export type OperationsProps = {
  token: string;
  role: Role;
  hotelId: string;
  hotels: Hotel[];
  refreshHotels: () => void;
};
export type InventoryDay = {
  roomTypeId: string;
  roomTypeName: string;
  date: string;
  allotment: number;
  blocked: number;
  held: number;
  booked: number;
  available: number;
  priceHalalas?: number;
};
export type RoomsResponse = { roomTypes: RoomType[] };
