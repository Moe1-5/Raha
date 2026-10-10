import { describe, expect, test } from "bun:test";
import {
  customerLanguages,
  operationsLanguages,
  initialPortalLanguage,
  portalLanguageKey,
} from "../src/portal/shared/locale-settings";
import {
  emptyInventoryEntry,
  validInventoryEntry,
} from "../src/portal/operations/inventory-entry";
describe("operations review refinements", () => {
  test("admin and staff start Arabic, allow English only, use a separate preference", () => {
    expect(operationsLanguages).toEqual(["ar", "en"]);
    expect(initialPortalLanguage(null, true)).toBe("ar");
    expect(initialPortalLanguage("tr", true)).toBe("ar");
    expect(initialPortalLanguage("en", true)).toBe("en");
    expect(portalLanguageKey(true)).not.toBe(portalLanguageKey(false));
    expect(customerLanguages).toEqual(["ar", "en", "tr"]);
    expect(initialPortalLanguage("tr", false)).toBe("tr");
  });
  test("a fresh or reset entry has no dates, room choice or numerical defaults", () => {
    expect(Object.values(emptyInventoryEntry())).toEqual([
      "",
      "",
      "",
      "",
      "",
      "",
    ]);
    expect(validInventoryEntry(emptyInventoryEntry(), true)).toBe(false);
    expect(validInventoryEntry(emptyInventoryEntry(), false)).toBe(false);
  });
  const entry = {
    from: "2026-10-20",
    to: "2026-10-21",
    roomId: "demo-room",
    allotment: "4",
    price: "280.50",
    blocked: "1",
  };
  test("explicit zero is valid but blank values are never silently treated as zero", () => {
    expect(validInventoryEntry(entry, true)).toBe(true);
    expect(
      validInventoryEntry({ ...entry, allotment: "0", price: "0" }, true),
    ).toBe(true);
    expect(validInventoryEntry({ ...entry, allotment: "" }, true)).toBe(false);
    expect(validInventoryEntry({ ...entry, price: "" }, true)).toBe(false);
    expect(validInventoryEntry({ ...entry, blocked: "0" }, false)).toBe(true);
    expect(validInventoryEntry({ ...entry, blocked: "" }, false)).toBe(false);
  });
  test("rejects invalid date ranges and counts in either role", () => {
    for (const change of [
      { from: "" },
      { to: "" },
      { roomId: "" },
      { from: "2026-02-30" },
      { to: "2026-10-19" },
      { to: "2027-10-21" },
      { allotment: "1.5" },
      { price: "-1" },
    ])
      expect(validInventoryEntry({ ...entry, ...change }, true)).toBe(false);
    expect(validInventoryEntry({ ...entry, blocked: "1.5" }, false)).toBe(
      false,
    );
    expect(validInventoryEntry({ ...entry, blocked: "-1" }, false)).toBe(false);
  });
});
