/**
 * Exact INR money helpers backed strictly by integer paise.
 * Avoids IEEE-754 floating-point arithmetic on currency amounts.
 */

const INDIAN_INT_FORMATTER = new Intl.NumberFormat('en-IN');

export function parseInrToPaise(rawInput: string): { ok: true; paise: number } | { ok: false; error: string } {
  const cleaned = rawInput.trim().replace(/[₹,\s]/g, '');
  if (!cleaned) {
    return { ok: false, error: 'Enter an amount in INR.' };
  }
  if (cleaned.startsWith('-')) {
    return { ok: false, error: 'Amount cannot be negative.' };
  }
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) {
    return { ok: false, error: 'Enter a valid amount with up to 2 decimal places (e.g. 1500 or 1499.50).' };
  }

  const wholePart = Number(match[1]);
  const fracRaw = match[2] ?? '';
  const fracPadded = fracRaw.padEnd(2, '0');
  const paisePart = Number(fracPadded);

  if (!Number.isSafeInteger(wholePart)) {
    return { ok: false, error: 'Amount is too large.' };
  }

  const totalPaise = wholePart * 100 + paisePart;
  if (!Number.isSafeInteger(totalPaise)) {
    return { ok: false, error: 'Amount exceeds safe integer limits.' };
  }

  return { ok: true, paise: totalPaise };
}

export function assertIntegerPaise(paise: number, label = 'amount'): number {
  if (!Number.isSafeInteger(paise)) {
    throw new Error(`Invalid integer paise value for ${label}.`);
  }
  return paise;
}

export function addPaise(a: number, b: number): number {
  return assertIntegerPaise(a, 'left operand') + assertIntegerPaise(b, 'right operand');
}

export function subtractPaise(a: number, b: number): number {
  return assertIntegerPaise(a, 'left operand') - assertIntegerPaise(b, 'right operand');
}

export function sumPaise(values: readonly number[]): number {
  let total = 0;
  for (const val of values) {
    total += assertIntegerPaise(val, 'sum item');
  }
  return total;
}

export function formatInrFromPaise(
  paise: number,
  options: { showDecimals?: 'always' | 'when_nonzero' } = {},
): string {
  const safe = assertIntegerPaise(paise, 'formatInrFromPaise');
  const negative = safe < 0;
  const abs = Math.abs(safe);
  const rupees = Math.trunc(abs / 100);
  const remPaise = abs % 100;
  const formattedRupees = INDIAN_INT_FORMATTER.format(rupees);
  const showDecimals = options.showDecimals ?? 'when_nonzero';

  const sign = negative ? '-' : '';
  if (showDecimals === 'always' || remPaise > 0) {
    return `${sign}₹${formattedRupees}.${String(remPaise).padStart(2, '0')}`;
  }
  return `${sign}₹${formattedRupees}`;
}

export function paiseToInputString(paise: number): string {
  const safe = assertIntegerPaise(paise, 'paiseToInputString');
  const abs = Math.abs(safe);
  const rupees = Math.trunc(abs / 100);
  const remPaise = abs % 100;
  if (remPaise === 0) {
    return String(rupees);
  }
  return `${rupees}.${String(remPaise).padStart(2, '0')}`;
}
