import { describe, expect, test } from "bun:test";
import {
  authDestination,
  customerDestination,
  loginHref,
} from "../src/portal/shared/auth-routing";
describe("shared authentication routing", () => {
  test("server role selects the team workspace regardless of requested destination", () => {
    expect(authDestination("admin", "/staff")).toBe("/admin");
    expect(authDestination("hotel_staff", "/admin")).toBe("/staff");
  });
  test("customers cannot route into a privileged or external destination", () => {
    for (const destination of [
      "/admin",
      "/staff",
      "/admin/ar/",
      "/staff/en/",
      "https://evil.example",
      "//evil.example",
      "javascript:alert(1)",
      "/account?next=https://evil.example",
    ])
      expect(authDestination("customer", destination)).toBe("/account");
  });
  test("preserves an approved language only for the authenticated role", () => {
    expect(authDestination("admin", "/admin/en/")).toBe("/admin/en/");
    expect(authDestination("hotel_staff", "/staff/ar/")).toBe("/staff/ar/");
    expect(authDestination("hotel_staff", "/admin/en/")).toBe("/staff");
    expect(authDestination("admin", "/admin/en/?next=//evil.example")).toBe("/admin");
  });
  test("preserves only approved customer destinations", () => {
    expect(customerDestination("/book")).toBe("/book");
    expect(customerDestination("/checkout")).toBe("/checkout");
    const booking = "/account?booking=3aae0b24-faeb-4229-a5d5-752bd9620a4f";
    expect(customerDestination(booking)).toBe(booking);
    expect(customerDestination(null)).toBe("/account");
    expect(customerDestination("/account?booking=not-a-uuid")).toBe("/account");
  });
  test("unrecognized roles fail closed", () => {
    expect(() => authDestination("owner", "/admin")).toThrow();
  });
  test("all role entry points use the shared login page", () => {
    expect(loginHref("/staff")).toBe("/login?next=%2Fstaff");
    expect(loginHref("/account", true)).toBe("/register?next=%2Faccount");
  });
});
