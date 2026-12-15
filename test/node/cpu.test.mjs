// Workers Free allows 10 ms of CPU time per invocation, Cron Triggers
// included (https://developers.cloudflare.com/workers/platform/limits/).
// Each fresh process gives one cold run and warm runs against the real page;
// see measure-cpu.mjs. The medians must stay under the limit.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const FREE_CPU_MS = 10;
const script = fileURLToPath(new URL('./measure-cpu.mjs', import.meta.url));
const median = (values) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)];

test('a scheduled run against the real page fits in Workers Free CPU time', (t) => {
  const processes = Array.from({ length: 3 }, () =>
    JSON.parse(execFileSync(process.execPath, [script, '10'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })),
  );
  const cold = median(processes.map((samples) => samples[0]));
  const warm = median(processes.flatMap((samples) => samples.slice(1)));
  t.diagnostic(`CPU per run: cold ${cold.toFixed(2)} ms, warm ${warm.toFixed(2)} ms (limit ${FREE_CPU_MS} ms)`);
  assert.ok(cold < FREE_CPU_MS, `cold run used ${cold} ms of CPU`);
  assert.ok(warm < FREE_CPU_MS, `warm runs used ${warm} ms of CPU`);
});
