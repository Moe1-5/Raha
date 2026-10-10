/** Redirect destinations are local and allowlisted. The authenticated server role wins. */
export function customerDestination(next: string | null): string {
  if (next === "/book") return "/book";
  if (next === "/checkout") return "/checkout";
  if (next === "/account") return "/account";
  if (
    next &&
    /^\/account\?booking=[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:&claim=1)?$/i.test(
      next,
    )
  )
    return next;
  return "/account";
}
export function authDestination(role: string, next: string | null): string {
  if (role === "admin") return next && /^\/admin\/(ar|en)\/?$/.test(next) ? next : "/admin";
  if (role === "hotel_staff") return next && /^\/staff\/(ar|en)\/?$/.test(next) ? next : "/staff";
  if (role === "customer") return customerDestination(next);
  throw new Error("Unsupported account role");
}
export function loginHref(next: string, register = false): string {
  return `${register ? "/register" : "/login"}?${new URLSearchParams({ next })}`;
}
