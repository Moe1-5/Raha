export function emptyInventoryEntry() {
  return {
    from: "",
    to: "",
    roomId: "",
    allotment: "",
    price: "",
    blocked: "",
  };
}
export type InventoryEntry = ReturnType<typeof emptyInventoryEntry>;
const validDate = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(`${value}T00:00:00Z`)) &&
  new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
const validCount = (value: string) =>
  value.trim() !== "" &&
  Number.isInteger(Number(value)) &&
  Number(value) >= 0 &&
  Number(value) <= 10000;
export function validInventoryEntry(entry: InventoryEntry, admin: boolean) {
  if (!entry.roomId || !validDate(entry.from)) return false;
  if (!admin) return validCount(entry.blocked);
  const count = (Date.parse(entry.to) - Date.parse(entry.from)) / 86400000 + 1;
  return (
    validDate(entry.to) &&
    Number.isInteger(count) &&
    count >= 1 &&
    count <= 90 &&
    validCount(entry.allotment) &&
    /^\d+(?:\.\d{1,2})?$/.test(entry.price) &&
    Number(entry.price) <= 10000000
  );
}
