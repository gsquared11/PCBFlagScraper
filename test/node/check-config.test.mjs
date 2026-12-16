// Runs under Node (node --test): the guard is a Node script, not Worker code.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { checkConfig, parseJsonc } from '../../scripts/check-config.mjs';

const config = parseJsonc(await readFile(new URL('../../wrangler.jsonc', import.meta.url), 'utf8'));
const clone = () => structuredClone(config);
const ID_A = '0a1b2c3d-0000-4000-8000-000000000001';
const ID_B = '0a1b2c3d-0000-4000-8000-000000000002';

test('the committed config passes the structural checks', () => {
  assert.doesNotThrow(() => checkConfig(clone()));
});

test('the committed config is ready for both targets', () => {
  assert.doesNotThrow(() => checkConfig(clone(), 'production'));
  assert.doesNotThrow(() => checkConfig(clone(), 'preview'));
});

test('deploys and remote runs are refused while a database ID is a placeholder', () => {
  const placeholder = clone();
  placeholder.d1_databases[0].database_id = 'PLACEHOLDER-production-from-terraform';
  placeholder.env.preview.d1_databases[0].database_id = 'PLACEHOLDER-preview-database';
  assert.doesNotThrow(() => checkConfig(placeholder));
  assert.throws(() => checkConfig(placeholder, 'production'), /placeholder/);
  assert.throws(() => checkConfig(placeholder, 'preview'), /placeholder/);
});

test('real, distinct IDs allow each target', () => {
  const ready = clone();
  ready.d1_databases[0].database_id = ID_A;
  ready.env.preview.d1_databases[0].database_id = ID_B;
  assert.doesNotThrow(() => checkConfig(ready, 'production'));
  assert.doesNotThrow(() => checkConfig(ready, 'preview'));
});

test('the preview may never bind the production database', () => {
  const shared = clone();
  shared.d1_databases[0].database_id = ID_A;
  shared.env.preview.d1_databases[0].database_id = ID_A;
  assert.throws(() => checkConfig(shared, 'preview'), /production database/);

  const named = clone();
  named.env.preview.d1_databases[0].database_name = 'gsquared-pcb-flags';
  assert.throws(() => checkConfig(named), /preview database name/);
});

test('a missing database ID is refused, since Wrangler would provision one', () => {
  const missing = clone();
  delete missing.d1_databases[0].database_id;
  assert.throws(() => checkConfig(missing), /provisions a new database/);
});

test('the schedule and routes belong to Terraform', () => {
  for (const triggers of [{ crons: ['0 */4 * * *'] }, { crons: [] }]) {
    const scheduled = clone();
    scheduled.triggers = triggers;
    assert.throws(() => checkConfig(scheduled), /triggers belong in Terraform/);
  }
  const previewScheduled = clone();
  previewScheduled.env.preview.triggers = { crons: ['* * * * *'] };
  assert.throws(() => checkConfig(previewScheduled), /env.preview: triggers/);

  const routed = clone();
  routed.routes = [{ pattern: 'pcb.gsquared.dev/scrape', zone_name: 'gsquared.dev' }];
  assert.throws(() => checkConfig(routed), /routes belong in Terraform/);
});

test('the scraper has no URL and carries no migrations', () => {
  const public_ = clone();
  public_.workers_dev = true;
  assert.throws(() => checkConfig(public_), /workers_dev/);

  const migrations = clone();
  migrations.d1_databases[0].migrations_dir = 'migrations';
  assert.throws(() => checkConfig(migrations), /viewer repository owns the migrations/);
});

test('JSONC comments and trailing commas are handled, strings are not touched', () => {
  assert.deepEqual(parseJsonc('{\n  // note\n  "a": "http://x/*y*/", /* b */ "c": [1, 2,],\n}'), { a: 'http://x/*y*/', c: [1, 2] });
});
