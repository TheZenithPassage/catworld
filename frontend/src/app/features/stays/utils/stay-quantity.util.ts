/// <reference lib="es2023.intl" />

export function formatLitterQuantity(value: string, locale: string): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 3 }).format(value as `${number}`);
}
