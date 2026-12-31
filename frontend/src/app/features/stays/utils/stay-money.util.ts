/// <reference lib="es2023.intl" />

export function formatPesos(value: string | bigint, locale: string, signed = false): string {
  return pesoFormatter(locale, signed, 0).format(value as bigint | `${number}`);
}

// Recorded amounts keep the decimal places supplied by the source, including trailing zeros.
export function formatRecordedPesos(value: string | null, locale: string): string | null {
  if (value === null) return null;
  const scale = value.split('.')[1]?.length ?? 0;
  if (scale > 20) return value;
  return pesoFormatter(locale, false, scale).format(value as `${number}`);
}

function pesoFormatter(locale: string, signed: boolean, scale: number) {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'ARS',
    currencyDisplay: 'narrowSymbol',
    useGrouping: 'always',
    minimumFractionDigits: scale,
    maximumFractionDigits: Math.max(2, scale),
    signDisplay: signed ? 'exceptZero' : 'auto',
  });
}

export function isValidWholeMoney(value: string): boolean {
  if (!/^\d+$/.test(value)) {
    return false;
  }

  return canonicalWholeMoney(value).length <= 19;
}

export function sameWholeMoney(first: string, second: string): boolean {
  return (
    isValidWholeMoney(first) &&
    isValidWholeMoney(second) &&
    canonicalWholeMoney(first) === canonicalWholeMoney(second)
  );
}

export function multiplyWholeMoney(value: string, multiplier: number): string | null {
  if (!isValidWholeMoney(value) || !Number.isSafeInteger(multiplier) || multiplier < 0) {
    return null;
  }

  const product = (BigInt(value) * BigInt(multiplier)).toString();
  return product.length <= 19 ? product : null;
}

function canonicalWholeMoney(value: string): string {
  return value.replace(/^0+(?=\d)/, '');
}
