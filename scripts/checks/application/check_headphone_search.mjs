// People search a headphone by its model number alone: "hd 600", "m50". Its own rows come before models that only hold
// those characters, such as the Denon AH-D600, with the catalogs the site ships.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mergeSearchGroups, prepareSearchGroups, searchRows, searchText } from '../../../site/lib/search.ts';

// 1. The order, on made-up rows. Rows that fit equally well stay in catalog order.
const wanted = [
  'HD600', // the typed text and nothing else
  'Best HD 600', 'Best HD 600 S2', // whole words
  'Acme HD600x', // the number, with letters after it
  'Acme HD 6000', // the start of a longer number
  'Able AH-D600', 'Dale GHD 600', // inside another word
];
const rows = ['Echo One', ...wanted].sort().map(name => ({ name, note: name === 'Echo One' ? 'HD 600 pads' : '' })), fields = row => [row.name, row.note];
const names = (query, include = () => true) => prepareSearchGroups(rows, fields)(query, include).flat().map(row => row.name);
for (const query of ['hd 600', 'hd600', 'HD-600']) assert.deepEqual(names(query), [...wanted, 'Echo One'], query);
assert.deepEqual(names('best hd 600'), ['Best HD 600', 'Best HD 600 S2'], 'the brand and the model');
assert.deepEqual(names('600 best'), ['Best HD 600', 'Best HD 600 S2'], 'words in another order');
assert.deepEqual(names('hd 600', row => row.name !== 'HD600'), [...wanted.slice(1), 'Echo One'], 'a left-out row');
assert.equal(names('').length, rows.length, 'no search shows every row');

// 2. The catalogs, searched and combined as the headphone lists do.
const read = file => JSON.parse(readFileSync(new URL(`../../../site/data/${file}-catalog.json`, import.meta.url), 'utf8')).entries;
const lists = [
  [read('autoeq').concat(read('jaysaudio')), row => [row.name, row.source, row.rig ?? '']],
  [read('peqdb-studio'), ([kind, source, model, variant]) => [model, source, variant, kind === 'ie' ? 'In-ear' : 'Over-ear', 'PEQdB Studio']],
].map(([entries, columns]) => ({ entries, columns, search: prepareSearchGroups(entries, columns) }));
const top = {
  'hd 600': 'sennheiser hd 600', hd600: 'sennheiser hd 600', 'sennheiser hd 600': 'sennheiser hd 600',
  m50: 'audio technica ath m50', 'ath m50': 'audio technica ath m50', 'he 400': 'hifiman he 400',
  'hd 800 s': 'sennheiser hd 800 s', hd800s: 'sennheiser hd 800 s', 'wh 1000xm4': 'sony wh 1000xm4', 'k 371': 'akg k371',
};
for (const [query, model] of Object.entries(top)) {
  const groups = lists.map(({ search }) => search(query, () => true));
  const first = mergeSearchGroups(...groups).slice(0, 6).map(row => searchText(Array.isArray(row) ? row[2] : row.name));
  assert.equal(first[0], model, `The first result for "${query}"`);
  // The model may be written with other spaces, or have its own versions: ATH-M50x and HD 600 with other pads.
  const compact = name => name.replaceAll(' ', '');
  for (const name of first) assert.ok(compact(name).startsWith(compact(model)), `"${query}" shows ${name} in the first six`);
  lists.forEach(({ entries, columns, search }, i) => {
    assert.deepEqual(new Set(groups[i].flat()), new Set(searchRows(entries, query, columns)), `"${query}" leaves no matching row out`);
    const place = new Map(search('', () => true).flat().map((row, at) => [row, at]));
    for (const group of groups[i]) assert.ok(group.every((row, at) => !at || place.get(group[at - 1]) < place.get(row)), `"${query}" keeps the catalog order`);
  });
}
console.log(`PASS ${Object.keys(top).length} searches by model number find their headphone first in ${lists[0].entries.length + lists[1].entries.length} rows.`);
