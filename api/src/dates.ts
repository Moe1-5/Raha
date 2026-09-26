export function todayInSaudi(at = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(at);
  const part = (type: string) => parts.find((item) => item.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function stayDates(checkIn: string, checkOut: string): string[] {
  const valid = /^\d{4}-\d{2}-\d{2}$/;
  if (!valid.test(checkIn) || !valid.test(checkOut)) throw new Error('Dates must use YYYY-MM-DD');
  const start = Date.parse(`${checkIn}T00:00:00Z`);
  const end = Date.parse(`${checkOut}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end) || new Date(start).toISOString().slice(0, 10) !== checkIn || new Date(end).toISOString().slice(0, 10) !== checkOut) throw new Error('Invalid calendar date');
  const count = (end - start) / 86_400_000;
  if (!Number.isInteger(count) || count < 1 || count > 30) throw new Error('Stay must be between 1 and 30 nights');
  if (checkIn < todayInSaudi()) throw new Error('Check-in cannot be in the past');
  return Array.from({ length: count }, (_, index) => new Date(start + index * 86_400_000).toISOString().slice(0, 10));
}
