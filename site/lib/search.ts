/** Search only already-visible rows; never changes the stored display/provenance. */
export function searchText(value: string) {
  return value.normalize("NFKD").replace(/\p{M}/gu, "").toLocaleLowerCase("en").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function prepareFields(fields: readonly string[]) {
  const values = fields.map(searchText);
  return { compact: values.map(value => value.replace(/ /g, "")), words: values.join(" ").split(/ +/) };
}

function prepareQuery(query: string) {
  const value = searchText(query);
  return { compact: value.replace(/ /g, ""), tokens: value.split(/ +/) };
}

function scoreFields(query: ReturnType<typeof prepareQuery>, fields: ReturnType<typeof prepareFields>) {
  if (!query.compact) return 0;
  if (fields.compact.includes(query.compact)) return 3;
  if (query.tokens.every(token => fields.words.some(word => word.startsWith(token)) || fields.compact.some(value => value.includes(token)))) return 2;
  if (fields.compact.some(value => value.includes(query.compact)) || query.tokens.every(token => fields.words.some(word => word.includes(token)))) return 1;
  return -1;
}

export function searchScore(query: string, fields: readonly string[]): number {
  const prepared = prepareQuery(query);
  return prepared.compact ? scoreFields(prepared, prepareFields(fields)) : 0;
}

const names = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
type DisplayOrder = { name: string; detail: string };
function displayOrder([name = "", ...detail]: readonly string[]): DisplayOrder {
  return { name, detail: detail.join(" ") };
}
function compareDisplay(a: DisplayOrder, b: DisplayOrder) {
  return names.compare(a.name, b.name) || names.compare(a.detail, b.detail);
}

export function searchRows<T>(rows: readonly T[], query: string, fields: (row: T) => string[]): T[] {
  const prepared = prepareQuery(query);
  return rows.map(row => {
    const display = fields(row);
    return { row, order: displayOrder(display), score: prepared.compact ? scoreFields(prepared, prepareFields(display)) : 0 };
  }).filter(item => item.score >= 0).sort((a, b) => b.score - a.score || compareDisplay(a.order, b.order)).map(item => item.row);
}

/** Normalize and order a stable catalog once for repeated searches. */
export function prepareSearchGroups<T>(rows: readonly T[], fields: (row: T) => string[], preferName = true) {
  const indexed = rows.map(row => {
    const display = fields(row);
    return { row, order: displayOrder(display), fields: prepareFields(display) };
  }).sort((a, b) => compareDisplay(a.order, b.order));
  return (query: string, include: (row: T) => boolean) => {
    const prepared = prepareQuery(query);
    const scores: T[][] = [[], [], [], [], [], []];
    for (const { row, fields } of indexed) {
      if (!include(row)) continue;
      const score = scoreFields(prepared, fields);
      if (score < 0) continue;
      // Model matches outrank incidental mentions in rig or variant notes.
      const model = fields.compact[0];
      if (preferName && prepared.compact && model && prepared.tokens.every(token => model.includes(token))) {
        scores[model === prepared.compact ? 5 : 4].push(row);
      } else scores[score].push(row);
    }
    return scores.reverse();
  };
}

export function prepareSearchRows<T>(rows: readonly T[], fields: (row: T) => string[]) {
  const search = prepareSearchGroups(rows, fields, false);
  return (query: string, include: (row: T) => boolean) => search(query, include).flat();
}

/** Preserve relevance across catalogs, alternating equally ranked matches. */
export function mergeSearchGroups<A, B>(primary: A[][], secondary: B[][]): (A | B)[] {
  const rows: (A | B)[] = [];
  for (let rank = 0; rank < primary.length; rank++) {
    const a = primary[rank], b = secondary[rank] ?? [];
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      if (i < a.length) rows.push(a[i]);
      if (i < b.length) rows.push(b[i]);
    }
  }
  return rows;
}

// Keep leading numbers and symbols together after lettered titles in either direction.
const titleCollator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
export function byTitle(a: string, b: string, descending = false) {
  return Number(/^\s*\p{L}/u.test(b)) - Number(/^\s*\p{L}/u.test(a)) ||
    (descending ? -1 : 1) * titleCollator.compare(a, b);
}
