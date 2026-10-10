export type CustomerSession = {
  token: string;
  customer: { id: string; email: string; role: string };
  expiresAt: number;
};
export function readCustomer(): CustomerSession | null {
  try {
    const value = JSON.parse(
      sessionStorage.getItem("raha-customer-session") || "null",
    ) as CustomerSession | null;
    if (
      value?.expiresAt &&
      value.expiresAt > Date.now() &&
      value.customer &&
      typeof value.token === "string"
    )
      return value;
  } catch {
    /* Corrupt browser storage is not a valid session. */
  }
  sessionStorage.removeItem("raha-customer-session");
  return null;
}
export function saveCustomer(value: CustomerSession) {
  if (value.customer.role !== "customer")
    throw new Error("Customer role required");
  sessionStorage.removeItem("raha-admin-session");
  sessionStorage.removeItem("raha-hotel_staff-session");
  sessionStorage.setItem("raha-customer-session", JSON.stringify(value));
}
