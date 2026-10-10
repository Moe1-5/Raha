import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { groupHotels } from "../src/portal/customer/hotel-groups";
import {
  nextPhoto,
  shouldAdvanceGallery,
} from "../src/portal/customer/gallery-state";
import { hotelContent } from "../src/portal/customer/hotel-content";
import {
  customerDestination,
  authDestination,
} from "../src/portal/shared/auth-routing";

describe("hotel browsing review", () => {
  test("separates Makkah and Madinah without reordering each city's hotels", () => {
    const groups = groupHotels(hotelContent);
    expect(groups.map((g) => [g.city, g.hotels.length])).toEqual([
      ["makkah", 2],
      ["madinah", 4],
    ]);
    expect(groups.flatMap((g) => g.hotels)).toEqual(hotelContent);
    expect(groupHotels([])).toEqual([]);
  });
  test("each property has at least four different image assets, localized descriptions and real local files", () => {
    for (const hotel of hotelContent) {
      expect(hotel.photos.length).toBeGreaterThanOrEqual(4);
      expect(new Set(hotel.photos.map((p) => p.src)).size).toBe(
        hotel.photos.length,
      );
      for (const photo of hotel.photos) {
        expect(photo.label.every(Boolean)).toBe(true);
        expect(existsSync(join(import.meta.dir, "../public", photo.src))).toBe(
          true,
        );
      }
    }
  });
  test("slider wraps in both directions, safely handles no photos", () => {
    expect(nextPhoto(3, 1, 4)).toBe(0);
    expect(nextPhoto(0, -1, 4)).toBe(3);
    expect(nextPhoto(0, 1, 0)).toBe(0);
  });
  test("auto advance stops on pause, reduced motion, off-screen/hidden page and interaction", () => {
    const running = {
      count: 4,
      paused: false,
      reducedMotion: false,
      visible: true,
      inView: true,
      interacting: false,
    };
    expect(shouldAdvanceGallery(running)).toBe(true);
    for (const stopped of [
      { count: 1 },
      { paused: true },
      { reducedMotion: true },
      { visible: false },
      { inView: false },
      { interacting: true },
    ])
      expect(shouldAdvanceGallery({ ...running, ...stopped })).toBe(false);
  });
  test("account invitation retains only the exact safe customer return destination", () => {
    const next =
      "/account?booking=11111111-1111-4111-8111-111111111111&claim=1";
    expect(customerDestination(next)).toBe(next);
    expect(customerDestination(next + "&role=admin")).toBe("/account");
    expect(
      customerDestination(
        next.replace("claim=1", "claim=https://evil.invalid"),
      ),
    ).toBe("/account");
    expect(authDestination("admin", next)).toBe("/admin");
    expect(authDestination("hotel_staff", next)).toBe("/staff");
  });
});
