import { describe, it, expect } from "bun:test";
import {
  stayFingerprint,
  validStay,
  mergePaymentResult,
  checkoutExpired,
  checkoutRemaining,
  type StaySearch,
} from "../src/portal/customer/booking-state";
const stay: StaySearch = {
  hotelId: "hotel-a",
  roomTypeId: "room-a",
  checkIn: "2026-10-10",
  checkOut: "2026-10-12",
  rooms: 1,
  guests: 2,
};
describe("customer reservation safety", () => {
  it("accepts a valid stay including a same-day arrival", () =>
    expect(validStay(stay, 2, "2026-10-10")).toBe(true));
  it("rejects reversed, equal, past and impossible dates", () => {
    for (const change of [
      { checkOut: stay.checkIn },
      { checkOut: "2026-10-09" },
      { checkIn: "2026-09-30" },
      { checkIn: "2026-02-30" },
      { checkOut: "" },
    ])
      expect(validStay({ ...stay, ...change }, 2, "2026-10-10")).toBe(false);
  });
  it("rejects empty selections, fractional counts, excessive rooms and guest capacity", () => {
    for (const change of [
      { hotelId: "" },
      { roomTypeId: "" },
      { rooms: 0 },
      { rooms: 11 },
      { rooms: 1.5 },
      { guests: 0 },
      { guests: 3 },
      { guests: 51 },
      { guests: NaN },
    ])
      expect(validStay({ ...stay, ...change }, 2, "2026-10-10")).toBe(false);
  });
  it("invalidates the quote when any selection changes", () => {
    for (const [key, value] of Object.entries({
      hotelId: "hotel-b",
      roomTypeId: "room-b",
      checkIn: "2026-10-11",
      checkOut: "2026-10-13",
      rooms: 2,
      guests: 1,
    }))
      expect(stayFingerprint({ ...stay, [key]: value })).not.toBe(
        stayFingerprint(stay),
      );
  });
  it("keeps fingerprints stable regardless of property insertion order", () =>
    expect(stayFingerprint({ ...stay })).toBe(
      stayFingerprint({
        guests: 2,
        rooms: 1,
        checkOut: stay.checkOut,
        checkIn: stay.checkIn,
        roomTypeId: stay.roomTypeId,
        hotelId: stay.hotelId,
      }),
    ));
  it("never lets a late poll downgrade verified confirmation", () => {
    const confirmed = { status: "confirmed", bookingId: "booking-a" };
    for (const status of ["pending", "expired", "manual_review"])
      expect(mergePaymentResult(confirmed, { status })).toEqual(confirmed);
  });
  it("preserves manual review until the server confirms payment", () => {
    const review = { status: "manual_review" };
    expect(mergePaymentResult(review, { status: "pending" })).toEqual(review);
    expect(
      mergePaymentResult(review, {
        status: "confirmed",
        bookingId: "booking-a",
      }).status,
    ).toBe("confirmed");
  });
  it("allows a late verified payment to upgrade an expired display", () =>
    expect(
      mergePaymentResult({ status: "expired" }, { status: "manual_review" })
        .status,
    ).toBe("manual_review"));
  it("closes checkout at the exact deadline or when a deadline is invalid", () => {
    const now = Date.parse("2026-10-10T10:00:00Z");
    expect(checkoutExpired("2026-10-10T10:00:00Z", now)).toBe(true);
    expect(checkoutExpired("invalid", now)).toBe(true);
    expect(checkoutExpired("2026-10-10T10:01:00Z", now)).toBe(false);
  });
  it("uses a finite, non-negative countdown and fails closed on malformed time", () => {
    const now = Date.parse("2026-10-10T10:00:00Z");
    expect(checkoutRemaining("2026-10-10T10:01:00Z", now)).toBe(60000);
    expect(checkoutRemaining("2026-10-10T09:00:00Z", now)).toBe(0);
    expect(checkoutRemaining("invalid", now)).toBe(0);
    expect(checkoutRemaining("2026-10-10T10:01:00Z", NaN)).toBe(0);
  });
});
