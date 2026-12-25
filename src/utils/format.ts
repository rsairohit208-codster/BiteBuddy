import type { Coupon } from '../types';

export function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Math.round(amount));
}

export function calculateCouponDiscount(subtotalInr: number, coupon: Coupon | null): number {
  if (!coupon || !coupon.isActive || subtotalInr < coupon.minOrderInr) {
    return 0;
  }
  if (coupon.discountType === 'flat') {
    return Math.min(coupon.discountValue, subtotalInr);
  }
  const pct = Math.round((subtotalInr * coupon.discountValue) / 100);
  return Math.min(pct, coupon.maxDiscountInr, subtotalInr);
}

export function calculateOrderTotals(subtotalInr: number, deliveryFeeInr: number, discountInr: number) {
  const taxable = Math.max(0, subtotalInr - discountInr);
  // Indian restaurant GST rate is 5% (2.5% CGST + 2.5% SGST)
  const gstInr = Math.round(taxable * 0.05);
  const finalDeliveryFee = subtotalInr >= 699 ? 0 : deliveryFeeInr;
  const totalInr = Math.max(1, taxable + gstInr + finalDeliveryFee);
  return { taxable, gstInr, deliveryFeeInr: finalDeliveryFee, totalInr };
}

export function isValidIndianPinCode(pin: string): boolean {
  return /^[1-9][0-9]{5}$/.test(pin.trim());
}

export function isValidIndianPhone(phone: string): boolean {
  const digits = phone.replace(/\D/g, '');
  return digits.length >= 10 && digits.length <= 12;
}

export function formatOrderTimestamp(ts: unknown): string {
  if (!ts) return 'Just now';
  try {
    if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
      const date = (ts as { toDate: () => Date }).toDate();
      return date.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    }
    if (typeof ts === 'string' || typeof ts === 'number') {
      return new Date(ts).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    }
  } catch {
    return 'Just now';
  }
  return 'Just now';
}

export function generateOrderNumber(): string {
  const suffix = Math.floor(100000 + Math.random() * 900000);
  return `BB${suffix}`;
}

export function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now()}-${rand}`;
}
