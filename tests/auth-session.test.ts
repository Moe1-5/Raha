import { afterAll, beforeEach, expect, test } from "bun:test";
import {
  readCustomer,
  saveCustomer,
} from "../src/portal/shared/customer-session";
import {
  readOperationsSession,
  saveOperationsSession,
} from "../src/portal/shared/operations-session";
const original = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
const memory = new Map<string, string>();
Object.defineProperty(globalThis, "sessionStorage", {
  configurable: true,
  value: {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => memory.set(key, value),
    removeItem: (key: string) => memory.delete(key),
  },
});
beforeEach(() => memory.clear());
afterAll(() => {
  if (original) Object.defineProperty(globalThis, "sessionStorage", original);
  else Reflect.deleteProperty(globalThis, "sessionStorage");
});
test("shared login keeps only the newly authenticated role in this tab", () => {
  saveOperationsSession({
    token: "synthetic-admin-token",
    user: { id: "admin", role: "admin", email: "admin@example.invalid" },
    expiresAt: Date.now() + 60000,
  });
  saveCustomer({
    token: "synthetic-customer-token",
    customer: {
      id: "customer",
      role: "customer",
      email: "customer@example.invalid",
    },
    expiresAt: Date.now() + 60000,
  });
  expect(readOperationsSession("admin")).toBeNull();
  expect(readCustomer()?.customer.role).toBe("customer");
  saveOperationsSession({
    token: "synthetic-staff-token",
    user: { id: "staff", role: "hotel_staff", email: "staff@example.invalid" },
    expiresAt: Date.now() + 60000,
  });
  expect(readCustomer()).toBeNull();
  expect(readOperationsSession("hotel_staff")?.user.role).toBe("hotel_staff");
});
test("switching role does not remove private guest booking credentials", () => {
  memory.set("raha-booking:synthetic", "private-test-booking-token");
  saveCustomer({
    token: "synthetic",
    customer: {
      id: "customer",
      role: "customer",
      email: "customer@example.invalid",
    },
    expiresAt: Date.now() + 60000,
  });
  expect(memory.get("raha-booking:synthetic")).toBe(
    "private-test-booking-token",
  );
});
test("expired or corrupt operations sessions cannot open a workspace", () => {
  memory.set("raha-admin-session", "not JSON");
  expect(readOperationsSession("admin")).toBeNull();
  saveOperationsSession({
    token: "synthetic",
    user: { id: "admin", role: "admin", email: "admin@example.invalid" },
    expiresAt: Date.now() - 1000,
  });
  expect(readOperationsSession("admin")).toBeNull();
});
test("customer registration cannot save an admin role", () => {
  expect(() =>
    saveCustomer({
      token: "synthetic",
      customer: { id: "admin", role: "admin", email: "admin@example.invalid" },
      expiresAt: Date.now() + 60000,
    }),
  ).toThrow();
});
