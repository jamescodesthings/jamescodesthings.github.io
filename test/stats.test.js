import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, mkdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { tidyFloor, downloadsFrom, ratingFrom, replaceValue, refresh, UsageError } from '../scripts/stats.js';

// Nothing here touches the network: refresh() only ever gets the stub fetch below.
const repo = resolve(import.meta.dirname, '..');
const published = { total: 2, hits: [{ downloadCount: 1200 }, { downloadCount: 34 }] };
const design = {
  instances: [
    { ratingScoreTotal: 49, ratingCount: 10 },
    { ratingScoreTotal: 8, ratingCount: 2 },
  ],
};
const stub =
  (over = {}) =>
  async url => {
    const body = url.includes('/published/') ? (over.published ?? published) : (over.design ?? design);
    return { ok: !over.status, status: over.status ?? 200, json: async () => body };
  };

async function tempRoot() {
  const root = await mkdtemp(join(tmpdir(), 'stats-'));
  await mkdir(join(root, 'data/projects'), { recursive: true });
  for (const f of ['data/site.json', 'data/projects/dome-whoop-canopy.json']) await cp(join(repo, f), join(root, f));
  return root;
}
const read = (root, f) => readFile(join(root, f), 'utf8');

test('tidyFloor rounds down at each step and adds a plus', () => {
  const cases = {
    1: '1',
    9: '9',
    10: '10+',
    43: '40+',
    99: '90+',
    100: '100+',
    899: '800+',
    1015: '1,000+',
    1234: '1,200+',
    9999: '9,900+',
    10000: '10,000+',
    12345: '12,000+',
    123456: '123,000+',
  };
  for (const [n, text] of Object.entries(cases)) assert.equal(tidyFloor(Number(n)), text);
});

test('tidyFloor refuses anything that is not a positive whole number', () => {
  for (const bad of [0, -1, 1.5, NaN, undefined, null, '12']) assert.throws(() => tidyFloor(bad), /positive whole/);
});

test('downloads are summed over the published models', () => {
  assert.equal(downloadsFrom(published), 1234);
});

test('downloads refuse a partial or malformed list', () => {
  assert.throws(() => downloadsFrom({ total: 60, hits: published.hits }), /2 of 60/);
  assert.throws(() => downloadsFrom({ total: 1, hits: [{}] }), /downloadCount/);
  assert.throws(() => downloadsFrom({}), /models/);
});

test('rating is the average over every print profile, rounded down to one decimal', () => {
  assert.deepEqual(ratingFrom(design), { average: '4.7', count: 12 });
  assert.deepEqual(ratingFrom({ instances: [{ ratingScoreTotal: 49, ratingCount: 10 }] }), {
    average: '4.9',
    count: 10,
  });
  assert.throws(() => ratingFrom({ instances: [] }), /ratings/);
  assert.throws(() => ratingFrom({}), /ratings/);
  assert.throws(() => ratingFrom({ instances: [{ ratingScoreTotal: 98, ratingCount: 10 }] }), /9\.8/);
});

test('replaceValue changes only the one value and refuses an ambiguous one', () => {
  assert.equal(replaceValue('{ "a": "1+", "b": 1 }', '1+', '2+'), '{ "a": "2+", "b": 1 }');
  assert.throws(() => replaceValue('["x", "x"]', 'x', 'y'), /once/);
});

test('refresh writes the figures and leaves the rest of each file alone', async () => {
  const root = await tempRoot();
  const before = JSON.parse(await read(root, 'data/site.json'));
  const results = await refresh({ root, fetch: stub() });
  const site = JSON.parse(await read(root, 'data/site.json'));
  const dome = JSON.parse(await read(root, 'data/projects/dome-whoop-canopy.json'));
  assert.equal(site.proof.find(p => p.id === 'makerworld-downloads').value, '1,200+');
  assert.equal(dome.stat, 'Rated 4.7 from 10+ ratings');
  assert.deepEqual(
    results.map(r => r.raw),
    ['1234', '4.7 from 12'],
  );
  before.proof.find(p => p.id === 'makerworld-downloads').value = '1,200+';
  assert.deepEqual(site, before);
  const again = await refresh({ root, fetch: stub() });
  assert.ok(again.every(r => r.before === r.after));
});

test('a figure lower than the committed one is marked', async () => {
  const root = await tempRoot();
  const run = given => refresh({ root, given });
  await run({ downloads: '2345', rating: '4.8,120' });
  assert.deepEqual(
    (await run({ downloads: '999', rating: '4.8,90' })).map(r => r.lower),
    [true, true],
  );
  assert.deepEqual(
    (await run({ downloads: '1234', rating: '4.8,100' })).map(r => r.lower),
    [false, false],
  );
});

test('a dry run writes nothing', async () => {
  const root = await tempRoot();
  const before = await read(root, 'data/site.json');
  const [downloads] = await refresh({ root, fetch: stub(), dryRun: true });
  assert.equal(downloads.after, '1,200+');
  assert.equal(await read(root, 'data/site.json'), before);
});

test('figures given by hand are floored the same way and use no network', async () => {
  const root = await tempRoot();
  const fetch = () => assert.fail('no request expected');
  const [downloads, ...rest] = await refresh({ root, fetch, given: { downloads: '2345' } });
  assert.equal(downloads.after, '2,300+');
  assert.equal(rest.length, 0);
  const [rating] = await refresh({ root, fetch, given: { rating: '4.8,23' } });
  assert.equal(rating.after, 'Rated 4.8 from 20+ ratings');
  for (const bad of ['4.8', '5.1,23', '4.85,23', 'x,23', '4.8,0'])
    await assert.rejects(refresh({ root, fetch, given: { rating: bad } }), UsageError);
  for (const bad of ['', '1,234', 'lots', '0'])
    await assert.rejects(refresh({ root, fetch, given: { downloads: bad } }), UsageError);
});

test('a blocked or failed source writes nothing at all', async () => {
  const root = await tempRoot();
  const before = await read(root, 'data/site.json');
  await assert.rejects(refresh({ root, fetch: stub({ status: 403 }) }), /403/);
  await assert.rejects(refresh({ root, fetch: stub({ design: {} }) }), /ratings/);
  assert.equal(await read(root, 'data/site.json'), before);
});
