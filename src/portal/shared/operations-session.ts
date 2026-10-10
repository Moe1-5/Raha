import type { Role, Session } from "../api";
export function readOperationsSession(role: Role): Session | null {
  try {
    const value = JSON.parse(
      sessionStorage.getItem(`raha-${role}-session`) || "null",
    ) as Session | null;
    if (
      value?.user?.role === role &&
      value.expiresAt > Date.now() &&
      typeof value.token === "string"
    )
      return value;
  } catch {
    /* Browser storage is never proof of authentication. */
  }
  sessionStorage.removeItem(`raha-${role}-session`);
  return null;
}
export function saveOperationsSession(value: Session) {
  if (value.user.role !== "admin" && value.user.role !== "hotel_staff")
    throw new Error("Unsupported operations role");
  sessionStorage.removeItem("raha-customer-session");
  sessionStorage.removeItem(
    value.user.role === "admin"
      ? "raha-hotel_staff-session"
      : "raha-admin-session",
  );
  sessionStorage.setItem(
    `raha-${value.user.role}-session`,
    JSON.stringify(value),
  );
}
