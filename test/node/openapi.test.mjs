// openapi.json documents the Worker's entry points. The Worker has no fetch
// handler, so the document has no paths; its one scheduled handler is listed
// under x-entrypoints. These tests fail when the document and the Worker disagree.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import worker from '../../worker/index.ts';

const spec = JSON.parse(await readFile(new URL('../../openapi.json', import.meta.url), 'utf8'));
const config = await readFile(new URL('../../wrangler.jsonc', import.meta.url), 'utf8');
const handlers = { fetch: 'paths', scheduled: 'scheduled', queue: 'queue', email: 'email', tail: 'tail' };

test('openapi.json is an OpenAPI 3.1 document', () => {
  assert.match(spec.openapi, /^3\.1\.\d+$/);
  assert.ok(spec.info.title);
  assert.ok(Array.isArray(spec['x-entrypoints']));
});

test('the document lists exactly the handlers the Worker exports', () => {
  const exported = Object.keys(worker).sort();
  for (const name of exported) assert.ok(name in handlers, `document the ${name} handler`);
  assert.equal(Object.keys(spec.paths).length > 0, exported.includes('fetch'), 'paths need a fetch handler');
  const documented = spec['x-entrypoints'].map((entry) => entry.type);
  assert.deepEqual(
    [...new Set(documented)].sort(),
    exported.filter((name) => name !== 'fetch').map((name) => handlers[name]).sort(),
  );
});

test('the documented schedule is the one the repository describes', () => {
  for (const entry of spec['x-entrypoints'].filter((item) => item.type === 'scheduled')) {
    assert.ok(entry.cron.length > 0);
    for (const cron of entry.cron) assert.ok(config.includes(`"${cron}"`), `${cron} is not the schedule in wrangler.jsonc`);
  }
});

// A public repository documents only what it already publishes: public operations, and hosts and Workers named in
// its own wrangler.jsonc or README. Resource IDs never appear.
test('the public document names only what this repository already publishes', async () => {
  const published = (await readFile(new URL('../../wrangler.jsonc', import.meta.url), 'utf8')) +
    (await readFile(new URL('../../README.md', import.meta.url), 'utf8'));
  const operations = Object.values(spec.paths).flatMap((item) => Object.values(item));
  const servers = [spec.servers ?? [], ...Object.values(spec.paths).map((item) => item.servers ?? [])].flat();
  const names = [
    ...servers.flatMap((server) => [new URL(server.url).host, server['x-worker']]),
    ...spec['x-entrypoints'].map((entry) => entry.worker),
  ].filter(Boolean);
  for (const name of names) assert.ok(published.includes(name), name + ' is not published in this repository');
  for (const operation of operations) assert.equal(operation['x-auth'], 'public');
  assert.doesNotMatch(JSON.stringify(spec), /[0-9a-f]{8}-[0-9a-f]{4}-|\b[0-9a-f]{32}\b/i);
});
