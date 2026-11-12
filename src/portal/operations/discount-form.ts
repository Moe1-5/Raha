export type DiscountForm = {
  code: string;
  kind: 'percentage' | 'fixed';
  value: string;
  cap: string;
  minimum: string;
  hotelId: string;
  startsAt: string;
  endsAt: string;
  maxUses: string;
};

export function blankDiscountForm(): DiscountForm {
  return { code: '', kind: 'percentage', value: '', cap: '', minimum: '', hotelId: '', startsAt: '', endsAt: '', maxUses: '' };
}

/** Parse decimal SAR exactly rather than silently rounding extra decimal places. */
export function discountMoney(value: string, optional = false): number {
  const text = value.trim();
  if (optional && !text) return 0;
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) throw new Error('Discount amounts must use at most two decimal places');
  const [whole, fraction = ''] = text.split('.');
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(amount) || amount > 100000000) throw new Error('Discount amount is outside the supported range');
  return amount;
}

export function discountRequest(form: DiscountForm) {
  const code = form.code.trim().toUpperCase();
  if (code && !/^[A-Z0-9][A-Z0-9_-]{2,31}$/.test(code)) throw new Error('Enter a valid discount code');
  if (!['percentage', 'fixed'].includes(form.kind)) throw new Error('Select a valid discount type');
  const value = form.kind === 'percentage' ? Number(form.value) : discountMoney(form.value);
  if (!form.value.trim() || !Number.isInteger(value) || value <= 0 || (form.kind === 'percentage' && value > 90)) {
    throw new Error('Enter a valid discount value');
  }
  const cap = form.cap.trim() ? discountMoney(form.cap) : null;
  if (cap === 0) throw new Error('Discount cap must be greater than zero');
  const startsAt = new Date(form.startsAt), endsAt = new Date(form.endsAt);
  if (!form.startsAt || !form.endsAt || !Number.isFinite(startsAt.getTime()) || !Number.isFinite(endsAt.getTime()) || endsAt <= startsAt) {
    throw new Error('Discount end must be after its start');
  }
  const maxUses = Number(form.maxUses);
  if (!/^\d+$/.test(form.maxUses.trim()) || !Number.isInteger(maxUses) || maxUses < 1 || maxUses > 1000000) {
    throw new Error('Discount usage limit must be between 1 and 1000000');
  }
  return {
    ...(code ? { code } : {}), kind: form.kind, value, maxDiscountHalalas: cap,
    minimumHalalas: discountMoney(form.minimum, true), hotelId: form.hotelId || null,
    startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(), maxUses,
  };
}

export function discountState(discount: {
  isActive: boolean; startsAt: string; endsAt: string; used: number; reserved: number; maxUses: number;
}, now = Date.now()): 'disabled' | 'expired' | 'scheduled' | 'exhausted' | 'reserved' | 'available' {
  if (!discount.isActive) return 'disabled';
  if (Date.parse(discount.endsAt) <= now) return 'expired';
  if (Date.parse(discount.startsAt) > now) return 'scheduled';
  if (discount.used >= discount.maxUses) return 'exhausted';
  if (discount.used + discount.reserved >= discount.maxUses) return 'reserved';
  return 'available';
}
