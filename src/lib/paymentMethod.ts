import type { PaymentMethod } from '../types/domain';

const PAYMENT_METHOD_SHORT: Record<PaymentMethod, string> = {
  upi: 'UPI',
  cash: 'Cash',
  card: 'Card',
  bank_transfer: 'Bank Transfer',
};

const PAYMENT_METHOD_LONG: Record<PaymentMethod, string> = {
  upi: 'UPI',
  cash: 'Cash',
  card: 'Card (POS)',
  bank_transfer: 'Bank Transfer (NEFT/IMPS)',
};

/**
 * Formats an internal payment method identifier into clean UI copy.
 */
export function formatPaymentMethod(
  method: PaymentMethod | string,
  variant: 'short' | 'long' = 'short',
): string {
  const table = variant === 'long' ? PAYMENT_METHOD_LONG : PAYMENT_METHOD_SHORT;
  return table[method as PaymentMethod] ?? String(method);
}
