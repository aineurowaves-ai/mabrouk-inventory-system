/** Format a monetary amount as Moroccan Dirham (MAD). Matches RecipesPage style: `MAD 12.50`. */
export function formatMad(
  value: number | string | null | undefined,
  empty = '—',
): string {
  if (value == null || value === '') return empty;
  const n = typeof value === 'number' ? value : Number(value);
  if (Number.isNaN(n)) return empty;
  return `MAD ${n.toFixed(2)}`;
}

/** Number-only money for dense tables (currency shown in the column header). */
export function formatMoneyAmount(
  value: number | string | null | undefined,
  empty = '—',
): string {
  if (value == null || value === '') return empty;
  const n = typeof value === 'number' ? value : Number(value);
  if (Number.isNaN(n)) return empty;
  return n.toFixed(2);
}
