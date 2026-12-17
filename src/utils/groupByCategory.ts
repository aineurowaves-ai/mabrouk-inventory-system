export type CategoryGroup<T> = {
  category: string;
  items: T[];
};

/**
 * Group items under category headers (Drinks, Snacks, …).
 * Empty category → uncategorizedLabel (sorted last). Items sorted by name inside each group.
 */
export function groupByCategory<T>(
  items: T[],
  getCategory: (item: T) => string | undefined | null,
  getName: (item: T) => string,
  uncategorizedLabel = 'Other',
): CategoryGroup<T>[] {
  const buckets = new Map<string, T[]>();

  for (const item of items) {
    const raw = getCategory(item)?.trim();
    const key = raw || uncategorizedLabel;
    const list = buckets.get(key);
    if (list) list.push(item);
    else buckets.set(key, [item]);
  }

  const names = [...buckets.keys()].sort((a, b) => {
    if (a === uncategorizedLabel) return 1;
    if (b === uncategorizedLabel) return -1;
    return a.localeCompare(b, undefined, { sensitivity: 'base' });
  });

  return names.map((category) => ({
    category,
    items: [...(buckets.get(category) || [])].sort((a, b) =>
      getName(a).localeCompare(getName(b), undefined, { sensitivity: 'base' }),
    ),
  }));
}
