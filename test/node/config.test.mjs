// wrangler.jsonc must keep these properties, or a deploy could change production.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const text = await readFile(new URL('../../wrangler.jsonc', import.meta.url), 'utf8');
const config = JSON.parse(text.replace(/^\s*\/\/.*$/gm, ''));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

test('Terraform owns the schedule: no triggers or routes, and no public URL', () => {
  for (const env of [config, ...Object.values(config.env ?? {})]) {
    for (const key of ['triggers', 'routes', 'route']) assert.ok(!(key in env), `${key} would replace Terraform's`);
    assert.equal(env.workers_dev, false);
    assert.equal(env.preview_urls, false);
  }
});

test('the Worker deploys minified, with private source maps', () => {
  assert.equal(config.minify, true);
  assert.equal(config.upload_source_maps, true);
});

test('the Worker binds the Terraform-created production database', () => {
  const [production, ...others] = config.d1_databases;
  assert.equal(others.length, 0);
  assert.equal(production.binding, 'FLAGS');
  assert.equal(production.database_name, 'gsquared-pcb-flags');
  assert.match(production.database_id, UUID);
});
