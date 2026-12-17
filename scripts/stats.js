// Refreshes the live numbers on the site from MakerWorld's public JSON and writes them into data/.
// The build only reads the committed files, so a third party being down or blocking scripts never
// breaks a deploy. Run it through scripts/stats.sh (`npm run stats`), which holds the flags and prints.
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

// makerworld.com puts scripts behind a bot check. This is the API host, which answers the same JSON
// to a plain request with no login. If it starts refusing too, pass the figures by hand.
const API = 'https://api.bambulab.com/v1/design-service';
const USER_ID = 1274619931; // @jamescodesthing
const DOME_ID = 1244940; // The Dome Air65 & Air75 Canopy Mk. 2
const MAX_MODELS = 100;

// The one flooring rule. Always rounds down, so the plus sign is always true:
//   1 to 9            exact, no plus    7 -> 7
//   10 to 99          down to tens      43 -> 40+
//   100 to 9,999      down to hundreds  1,234 -> 1,200+
//   10,000 and over   down to thousands 12,345 -> 12,000+
export function tidyFloor(n) {
  if (!Number.isInteger(n) || n < 1) throw new Error(`expected a positive whole number, got ${n}`);
  if (n < 10) return String(n);
  const step = n < 100 ? 10 : n < 10000 ? 100 : 1000;
  return `${(Math.floor(n / step) * step).toLocaleString('en-GB')}+`;
}

// Model downloads only. The profile's own downloadCount is higher because it also adds print profile downloads.
export function downloadsFrom(list) {
  if (!Array.isArray(list?.hits)) throw new Error('MakerWorld sent no list of models');
  if (list.hits.length !== list.total) throw new Error(`MakerWorld sent ${list.hits.length} of ${list.total} models`);
  return list.hits.reduce((sum, model) => {
    if (!Number.isInteger(model.downloadCount)) throw new Error('a MakerWorld model has no downloadCount');
    return sum + model.downloadCount;
  }, 0);
}

// Star ratings live on a model's print profiles. commentCount is a different number: it counts replies too.
export function ratingFrom(design) {
  const profiles = design?.instances ?? [];
  const count = profiles.reduce((sum, p) => sum + p.ratingCount, 0);
  const total = profiles.reduce((sum, p) => sum + p.ratingScoreTotal, 0);
  if (!(count > 0 && total > 0)) throw new Error('MakerWorld sent no ratings');
  const average = Math.floor((total * 10) / count) / 10;
  if (average < 1 || average > 5) throw new Error(`MakerWorld sent an average rating of ${average}, not 1 to 5`);
  return { average: average.toFixed(1), count };
}

// Swaps one JSON string value in place, so the file keeps its formatting.
export function replaceValue(text, before, after) {
  const parts = text.split(JSON.stringify(before));
  if (parts.length !== 2) throw new Error(`expected ${JSON.stringify(before)} exactly once, found ${parts.length - 1}`);
  return parts.join(JSON.stringify(after));
}

// A figure typed wrongly is a usage error: exit 2, not 1.
export class UsageError extends Error {}

const STATS = [
  {
    key: 'downloads',
    name: 'MakerWorld downloads',
    file: 'data/site.json',
    url: `${API}/published/${USER_ID}/design?limit=${MAX_MODELS}&offset=0`,
    current: site => site.proof.find(item => item.id === 'makerworld-downloads').value,
    fetched: downloadsFrom,
    typed(text) {
      if (!/^[1-9]\d*$/.test(text))
        throw new UsageError(`--downloads takes a whole number such as 1234, got "${text}"`);
      return Number(text);
    },
    show: n => ({ raw: String(n), after: tidyFloor(n) }),
  },
  {
    key: 'rating',
    name: 'Dome canopy rating',
    file: 'data/projects/dome-whoop-canopy.json',
    url: `${API}/design/${DOME_ID}`,
    current: project => project.stat,
    fetched: ratingFrom,
    typed(text) {
      const match = text.match(/^([1-4]\.\d|5\.0),([1-9]\d*)$/);
      if (!match) throw new UsageError(`--rating takes average,count such as 4.9,10, got "${text}"`);
      return { average: match[1], count: Number(match[2]) };
    },
    show: ({ average, count }) => ({
      raw: `${average} from ${count}`,
      after: `Rated ${average} from ${tidyFloor(count)} ratings`,
    }),
  },
];

// The count in a shown figure: "1,200+" or "Rated 4.9 from 10+ ratings".
const shownCount = shown => Number(shown.match(/([\d,]+)\+?( \w+)?$/)?.[1].replaceAll(',', ''));

async function fetchJson(stat, fetch) {
  const res = await fetch(stat.url, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`${stat.name}: MakerWorld answered ${res.status}`);
  return res.json();
}

// Reads every source before writing anything, so a failure leaves all the files as they were.
// `given` holds figures typed by hand, by stat key; when there are any, only those stats change and nothing is fetched.
export async function refresh({ root, fetch, given = {}, dryRun = false }) {
  const byHand = Object.keys(given).length > 0;
  const results = [];
  for (const stat of STATS.filter(s => !byHand || given[s.key] !== undefined)) {
    const value = byHand ? stat.typed(given[stat.key]) : stat.fetched(await fetchJson(stat, fetch));
    const { raw, after } = stat.show(value);
    const path = resolve(root, stat.file);
    const text = await readFile(path, 'utf8');
    const before = stat.current(JSON.parse(text));
    const next = before === after ? text : replaceValue(text, before, after);
    const lower = shownCount(after) < shownCount(before);
    results.push({
      name: stat.name,
      file: stat.file,
      from: byHand ? 'the command line' : stat.url,
      raw,
      before,
      after,
      lower,
      path,
      next,
    });
  }
  if (!dryRun) for (const r of results) if (r.before !== r.after) await writeFile(r.path, r.next);
  return results;
}

// Prints one `kind<TAB>text` line per message for scripts/stats.sh to show.
if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      'dry-run': { type: 'boolean' },
      'verbose': { type: 'boolean' },
      'downloads': { type: 'string' },
      'rating': { type: 'string' },
    },
  });
  const { 'dry-run': dryRun, verbose, ...given } = values;
  const line = (kind, text) => console.log(`${kind}\t${text}`);
  try {
    const results = await refresh({ root: resolve(import.meta.dirname, '..'), fetch, given, dryRun });
    for (const r of results) {
      if (verbose) line('info', `${r.name}: read ${r.raw} from ${r.from}`);
      if (r.before === r.after) line('ok', `${r.name}: ${r.after}, unchanged`);
      else line('ok', `${r.name}: ${r.before} ${dryRun ? 'would become' : 'is now'} ${r.after} (${r.file})`);
    }
    for (const r of results)
      if (r.lower) line('warn', `${r.name}: lower than the figure it replaces, check it on MakerWorld`);
    if (!dryRun && results.some(r => r.before !== r.after)) line('info', 'check the change with: git diff data');
  } catch (error) {
    line('fail', `${error.message}; nothing written`);
    line('info', 'to give the figures by hand: npm run stats -- --downloads 1234 --rating 4.9,10');
    process.exitCode = error instanceof UsageError ? 2 : 1;
  }
}
