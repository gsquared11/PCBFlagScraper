// Guards wrangler.jsonc before any remote command.
//
//   node scripts/check-config.mjs              structure only; placeholders allowed
//   node scripts/check-config.mjs preview      also requires the preview database ID
//   node scripts/check-config.mjs production   also requires the production database ID
//
// The checks keep the preview off production data, stop Wrangler from
// provisioning a database Terraform is meant to own, and keep the schedule
// and routes in Terraform.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const PRODUCTION = { worker: 'gsquared-pcb-scraper', database: 'gsquared-pcb-flags' };
const PREVIEW = { worker: 'gsquared-pcb-scraper-preview', database: 'gsquared-pcb-flags-preview' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Removes // and /* comments outside strings, then trailing commas. */
export function parseJsonc(text) {
  let output = '';
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (char === '"') {
      let end = index + 1;
      while (end < text.length && text[end] !== '"') end += text[end] === '\\' ? 2 : 1;
      output += text.slice(index, end + 1);
      index = end;
    } else if (char === '/' && text[index + 1] === '/') {
      while (index < text.length && text[index] !== '\n') index++;
      output += '\n';
    } else if (char === '/' && text[index + 1] === '*') {
      index = text.indexOf('*/', index + 2) + 1;
    } else {
      output += char;
    }
  }
  return JSON.parse(output.replace(/,(\s*[}\]])/g, '$1'));
}

function checkWorker(config, label) {
  for (const key of ['triggers', 'routes', 'route']) {
    assert.ok(!(key in config), `${label}: ${key} belong in Terraform, not wrangler.jsonc; a deploy would replace Terraform's`);
  }
  assert.equal(config.workers_dev, false, `${label}: the scraper has no URL; workers_dev must be false`);
  assert.equal(config.preview_urls, false, `${label}: preview_urls must be false`);

  const bindings = (config.d1_databases ?? []).filter((binding) => binding.binding === 'FLAGS');
  assert.equal(bindings.length, 1, `${label}: expected exactly one FLAGS D1 binding`);
  const [binding] = bindings;
  assert.ok(binding.database_id, `${label}: database_id must be set, or Wrangler provisions a new database on deploy`);
  assert.ok(!('migrations_dir' in binding), `${label}: the viewer repository owns the migrations`);
  assert.ok(!('preview_database_id' in binding), `${label}: use env.preview for remote runs, not preview_database_id`);
  return binding;
}

export function checkConfig(config, target) {
  const production = checkWorker(config, 'production');
  const preview = checkWorker(config.env?.preview ?? {}, 'env.preview');

  assert.equal(config.name, PRODUCTION.worker, 'production Worker name');
  assert.equal(production.database_name, PRODUCTION.database, 'production database name');

  assert.equal(config.env.preview.name, PREVIEW.worker, 'preview Worker name');
  assert.equal(preview.database_name, PREVIEW.database, 'preview database name');
  assert.notEqual(preview.database_id, production.database_id, 'preview must not share the production database');

  const required = { production, preview }[target];
  if (target) {
    assert.ok(required, `unknown target ${target}; use preview or production`);
    assert.match(required.database_id, UUID, `${target} database_id is still a placeholder; set the real D1 ID first`);
  }

  return {
    production: UUID.test(production.database_id) ? 'database ID set' : 'database ID placeholder',
    preview: UUID.test(preview.database_id) ? 'database ID set' : 'database ID placeholder',
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const target = process.argv[2];
  try {
    const status = checkConfig(parseJsonc(await readFile('wrangler.jsonc', 'utf8')), target);
    console.log(`wrangler.jsonc OK${target ? ` for ${target}` : ''}: production ${status.production}, preview ${status.preview}.`);
  } catch (error) {
    console.error(`wrangler.jsonc check failed: ${error.message}`);
    process.exit(1);
  }
}
