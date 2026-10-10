import { describe, expect, test } from "bun:test";
import { parseStaySelection } from "../src/portal/customer/stay-selection";
import { hotelContent, hotelHref } from "../src/portal/customer/hotel-content";
const stay = {
  hotelId: "11111111-1111-4111-8111-111111111111",
  roomTypeId: "22222222-2222-4222-8222-222222222222",
  checkIn: "2026-10-07",
  checkOut: "2026-10-08",
  rooms: 1,
  guests: 2,
};
describe("hotel-first reservation navigation", () => {
  test("accepts a stay selection, never carries a client price or role into checkout", () => {
    expect(parseStaySelection({ ...stay, price: 1, role: "admin" })).toEqual(
      stay,
    );
  });
  test("rejects missing, malformed or out-of-range selections", () => {
    for (const value of [
      null,
      {},
      { ...stay, hotelId: "bad" },
      { ...stay, rooms: 11 },
      { ...stay, guests: 0 },
      { ...stay, rooms: 1.5 },
    ])
      expect(parseStaySelection(value)).toBeNull();
  });
  test("each marketed hotel has its own details link and property photos", () => {
    expect(new Set(hotelContent.map((h) => h.slug)).size).toBe(6);
    expect(
      hotelContent.every(
        (h) => h.photos.length && hotelHref(h.slug).startsWith("/hotels/"),
      ),
    ).toBe(true);
    expect(hotelContent.find((h) => h.slug === "miraj-tayba")?.city).toBe(
      "madinah",
    );
  });
});
