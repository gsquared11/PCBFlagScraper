// Measures the CPU time of scheduled runs against the real page, in a fresh
// process. The first run is cold, like a Worker isolate started for a cron
// tick; the rest are warm. Fetch and D1 are stubbed: waiting on them is not
// CPU time in Workers either. Decoding and scanning the 585 KB page are.
//
// Node implements Response and AbortSignal.timeout in JavaScript that loads
// on first use (about 14 ms); workerd implements them natively. They are
// warmed first, so the cold run measures the scraper's own code.
//
// Prints the samples in milliseconds as JSON. Run by cpu.test.mjs.
import { readFile } from 'node:fs/promises';

const runs = Number(process.argv[2] || 20);
const page = await readFile(new URL('../fixtures/stay-pcb-current.html', import.meta.url));
const { scrape } = await import('../../worker/scraper.ts');

await new Response(new Uint8Array([60, 112, 62])).text();
AbortSignal.timeout(1);

globalThis.fetch = async () => new Response(page, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
const stored = [];
const db = { prepare: () => ({ bind: (...values) => ({ run: async () => (stored.push(values), { meta: { changes: 1 } }) }) }) };
console.log = () => {};

const samples = [];
for (let run = 0; run < runs; run++) {
  const before = process.cpuUsage();
  await scrape(db, Date.UTC(2026, 11, 16) + run * 4 * 3600_000);
  const used = process.cpuUsage(before);
  if (stored[run][0] !== 'Double Red Flag') throw new Error(`unexpected flag ${stored[run][0]}`);
  samples.push((used.user + used.system) / 1000);
}
process.stdout.write(JSON.stringify(samples));
process.exit(0); // AbortSignal.timeout would otherwise keep the process open for 30 s.
