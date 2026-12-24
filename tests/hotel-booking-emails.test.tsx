import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { Children, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  BookingEmailForm,
  HotelBookingEmails,
  bookingEmailError,
  defaultBookingEmails,
  type BookingEmailSettings,
} from "../src/portal/operations/HotelBookingEmails";
import { People } from "../src/portal/operations/People";
import type { OperationsProps } from "../src/portal/operations/types";

const noop = () => {};
const recipient = { name: "Hotel reception", email: "reception@example.com", language: "en" as const };
const settings = (count = 1): BookingEmailSettings => ({
  ...defaultBookingEmails(),
  recipients: Array.from({ length: count }, (_, index) => ({ ...recipient, email: `reception${index}@example.com` })),
});
const props: OperationsProps = {
  token: "test", role: "admin", hotelId: "second", refreshHotels: noop,
  hotels: ["first", "second"].map(id => ({ id, slug: id, nameAr: id, nameEn: id, nameTr: id, city: "city" })),
};
const form = (value = settings(), dirty = true, busy = false) => renderToStaticMarkup(
  <BookingEmailForm value={value} dirty={dirty} busy={busy} onSave={noop} onChange={noop} onDiscard={noop} />,
);

test("defaults are disabled with a 09:00 enabled reminder and independent empty contact lists", () => {
  expect(defaultBookingEmails()).toEqual({ enabled: false, reminderEnabled: true, reminderHour: 9, checkInLinksEnabled: false, recipients: [] });
  const changed = defaultBookingEmails();
  changed.recipients.push(recipient);
  expect(defaultBookingEmails().recipients).toEqual([]);
  expect(bookingEmailError(defaultBookingEmails())).toBeNull();
});

test("recipient limit accepts ten and rejects eleven, including while sending is disabled", () => {
  expect(bookingEmailError(settings(10))).toBeNull();
  expect(bookingEmailError(settings(11))).toBe("limit");
});

test("enabling hotel emails requires at least one valid recipient", () => {
  expect(bookingEmailError({ ...defaultBookingEmails(), enabled: true })).toBe("required");
  expect(bookingEmailError({ ...settings(), enabled: true })).toBeNull();
});

test("duplicate email detection ignores case and surrounding spaces", () => {
  expect(bookingEmailError({ ...settings(), recipients: [recipient, { ...recipient, email: " RECEPTION@EXAMPLE.COM " }] })).toBe("duplicate");
  expect(bookingEmailError(settings(2))).toBeNull();
});

test("names are checked after trimming and accept only two through 150 characters", () => {
  for (const name of ["", "  ", " a ", "a".repeat(151)]) {
    expect(bookingEmailError({ ...settings(), recipients: [{ ...recipient, name }] })).toBe("name");
  }
  for (const name of [" ab ", "a".repeat(150)]) {
    expect(bookingEmailError({ ...settings(), recipients: [{ ...recipient, name }] })).toBeNull();
  }
});

test("email validation checks syntax and the 254 character boundary", () => {
  const longest = `${"a".repeat(64)}@${"b".repeat(63)}.${"c".repeat(63)}.${"d".repeat(58)}.co`;
  expect(longest.length).toBe(254);
  for (const email of [longest, ` ${recipient.email} `]) {
    expect(bookingEmailError({ ...settings(), recipients: [{ ...recipient, email }] })).toBeNull();
  }
  for (const email of ["", "not-an-email", "a@@example.com", "a b@example.com", `a${longest}`]) {
    expect(bookingEmailError({ ...settings(), recipients: [{ ...recipient, email }] })).toBe("email");
  }
});

test("Saudi reminder hour accepts 0 and 23 but rejects fractions and out of range values", () => {
  for (const reminderHour of [0, 9, 23]) expect(bookingEmailError({ ...settings(), reminderHour })).toBeNull();
  for (const reminderHour of [-1, 24, 9.5, NaN]) expect(bookingEmailError({ ...settings(), reminderHour })).toBe("hour");
});

test("all three recipient languages are accepted and unsupported languages rejected", () => {
  for (const language of ["ar", "en", "tr"] as const) {
    expect(bookingEmailError({ ...settings(), recipients: [{ ...recipient, language }] })).toBeNull();
  }
  expect(bookingEmailError({ ...settings(), recipients: [{ ...recipient, language: "fr" as "en" }] })).toBe("language");
});

test("email form has explicit top Update and Discard controls without credentials", () => {
  const markup = form();
  expect(markup.indexOf("data-booking-email-controls")).toBeLessThan(markup.indexOf("<fieldset"));
  expect(markup.match(/type="submit"/g)).toHaveLength(1);
  expect(markup).toContain("إلغاء التغييرات");
  expect(markup).not.toContain('type="password"');
  expect(markup).not.toContain('autocomplete="current-password"');
  expect(markup).not.toContain("<dialog");
  expect(markup).toContain('minLength="2"');
  expect(markup).toContain('maxLength="150"');
  expect(markup).toContain('maxLength="254"');
  expect(markup).toContain('type="email"');
});

test("enable and reminder checkboxes are independent; reminder hours span a Saudi day", () => {
  const markup = form(defaultBookingEmails());
  const checkboxes = markup.match(/<input[^>]*type="checkbox"[^>]*>/g)!;
  expect(checkboxes).toHaveLength(3);
  expect(checkboxes[0]).not.toContain("checked");
  expect(checkboxes[1]).toContain('checked=""');
  expect(markup).toContain("Asia/Riyadh");
  expect(markup).toContain('<option value="0">00:00</option>');
  expect(markup).toContain('<option value="23">23:00</option>');
  expect(markup).toContain('<option value="9" selected="">09:00</option>');
  expect(form({ ...settings(), reminderEnabled: false })).toMatch(/<select[^>]*disabled=""/);
  expect(markup).toContain("حجوزات الوصول في اليوم نفسه تتلقى التأكيد الفوري فقط");
});

test("Add is capped at ten, clean drafts disable Update, and saving locks all edits", () => {
  const buttons = form(settings(10)).match(/<button[^>]*>.*?<\/button>/g)!;
  expect(buttons.at(-1)).toContain('disabled=""');
  expect(form(settings(9)).match(/<button[^>]*>.*?<\/button>/g)!.at(-1)).not.toContain("disabled");
  expect(form(settings(), false)).toMatch(/<button type="submit"[^>]*disabled=""/);
  expect(form(settings(), true, true)).toContain('<fieldset disabled=""');
});

test("hotel selector uses the requested hotel or first hotel and never has an all-hotels option", () => {
  const selected = renderToStaticMarkup(<HotelBookingEmails {...props} />);
  expect(selected).toContain('<option value="second" selected="">');
  expect(selected).not.toContain('<option value="">');
  expect(renderToStaticMarkup(<HotelBookingEmails {...props} hotelId="missing" />)).toContain('<option value="first" selected="">');
  expect(renderToStaticMarkup(<HotelBookingEmails {...props} hotels={[]} />)).not.toContain("<select");
  expect(renderToStaticMarkup(<HotelBookingEmails {...props} role="hotel_staff" />)).toBe("");
});

test("panel is first on admin staff People only and the existing staff creation form remains", () => {
  const staff = renderToStaticMarkup(<People {...props} kind="staff" />);
  expect(staff.indexOf("بريد حجوزات الفندق")).toBeLessThan(staff.indexOf("فريق الفنادق"));
  expect(staff).toContain("إضافة موظف");
  expect(staff.toLowerCase()).toContain('autocomplete="new-password"');
  expect(renderToStaticMarkup(<People {...props} kind="customers" />)).not.toContain("بريد حجوزات الفندق");
  expect(renderToStaticMarkup(<People {...props} role="hotel_staff" kind="staff" />)).not.toContain("بريد حجوزات الفندق");
});

test("editing, adding and removing contacts update only the draft; save and discard are explicit", () => {
  const saved = settings();
  let draft = saved, updates = 0;
  let tree: ReactNode;
  function Capture() {
    tree = BookingEmailForm({ value: draft, dirty: draft !== saved, busy: false,
      onChange: value => { draft = value; },
      onSave: event => { event.preventDefault(); updates++; },
      onDiscard: () => { draft = saved; },
    });
    return tree;
  }
  function elements(node: ReactNode): ReactElement[] {
    return Children.toArray(node).flatMap(child => isValidElement(child) ? [child, ...elements(child.props.children)] : []);
  }
  function controls() {
    renderToStaticMarkup(<Capture />);
    return elements(tree);
  }
  const nameInput = controls().find(element => element.type === "input" && element.props.minLength === 2)!;
  nameInput.props.onChange({ target: { value: "New reception name" } });
  expect(draft.recipients[0].name).toBe("New reception name");
  expect(saved.recipients[0].name).toBe(recipient.name);
  expect(updates).toBe(0);

  controls().find(element => element.props.children === "إضافة جهة اتصال (حتى 10 لكل فندق)")!.props.onClick();
  expect(draft.recipients).toHaveLength(2);
  expect(draft.recipients[1]).toEqual({ name: "", email: "", language: "ar" });
  controls().find(element => Array.isArray(element.props.children) && element.props.children[0] === "إزالة جهة الاتصال" && element.props.children[2] === 2)!.props.onClick();
  expect(draft.recipients).toHaveLength(1);
  controls().find(element => element.props.children === "إلغاء التغييرات")!.props.onClick();
  expect(draft).toBe(saved);
  expect(updates).toBe(0);

  let prevented = false;
  controls().find(element => element.type === "form")!.props.onSubmit({ preventDefault: () => { prevented = true; } });
  expect(prevented).toBe(true);
  expect(updates).toBe(1);
});

test("new notification kinds have Arabic, English and Turkish labels and suppression is explained", () => {
  const source = readFileSync(new URL("../src/portal/operations/Logs.tsx", import.meta.url), "utf8");
  for (const kind of ["hotel_booking_confirmation", "hotel_arrival_reminder", "hotel_booking_cancelled"]) {
    expect(source).toMatch(new RegExp(`${kind}: \\["[^"\\n]+", "[^"\\n]+", "[^"\\n]+"\\]`));
  }
  expect(source).toContain("SUPPRESSED:");
  expect(source).toContain("No email was sent.");
  expect(source).not.toMatch(/\bbooking_cancelled:/);
  expect(source).toContain("booking_cancellation:");
});
