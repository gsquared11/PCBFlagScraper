# PCB Flag Status Scraper

Records the beach warning flag at Panama City Beach, Florida, every four hours, so its history can be charted at **[pcb.gsquared.dev](https://pcb.gsquared.dev)**.

![Beach warning flags: Double Red, water closed to public use; Red, high hazard; Yellow, medium hazard; Green, low hazard; Purple, marine pests such as jellyfish, stingrays and dangerous fish](https://github.com/user-attachments/assets/0ca109e4-1c53-40e6-9913-75414c9e284d)

Panama City Beach posts its current warning flag on the [Visit Panama City Beach website](https://www.visitpanamacitybeach.com/plan-your-trip/stay-pcb-current/), but the page only shows the flag flying now. This project checks it six times a day and saves what it finds. Its companion, the [PCB Flag Data Visualizer](https://github.com/gsquared11/PCBFlagVisualizer), turns those readings into a calendar and charts.

> This is a personal project. It isn't affiliated with Panama City Beach and isn't a safety service: always follow the flags and lifeguards at the beach.

## How it works

The scraper is a small [Cloudflare Worker](https://developers.cloudflare.com/workers/) written in TypeScript. Cloudflare runs it on a schedule, every four hours from midnight UTC. Each time, it:

1. loads the flag page;
2. looks for the first picture on the page that matches one of five flags: Yellow, Red, Double Red, Yellow over Purple or Red over Purple;
3. saves that flag and the time to a [Cloudflare D1](https://developers.cloudflare.com/d1/) database, which the visualizer reads.

If the page can't be reached, times out, returns an error or shows none of those flags, nothing is saved for that run. Each run's time can only be saved once, so a retried run never adds a duplicate.

The [scheduled handler](worker/index.ts) passes the scheduled time to [the scraper](worker/scraper.ts). There is no production HTTP endpoint.

## Run it on your computer

You'll need [Node.js](https://nodejs.org/) 22 (22.19 or later), 24, or 26 and later.

```bash
npm ci
npm run check   # type checks, tests and a dry-run deploy
```

To try a real run against the live flag page, saving to a local database:

```bash
npx wrangler d1 execute FLAGS --local --file test/schema/0001_create_flag_data.sql
npm run dev
```

Then, from another terminal, start one run:

```bash
curl "http://localhost:8787/cdn-cgi/local/scheduled"
```

The scheduled URL is local to Wrangler. Check the development terminal for the result. To inspect the last row locally, run `npx wrangler d1 execute FLAGS --local --command "SELECT * FROM flag_data ORDER BY date_time DESC LIMIT 1"`. The local run contacts the source site but leaves the production database untouched.

## More detail

[Maintaining the scraper](docs/maintaining.md) covers the run in more detail, deploying, the schedule and how to stop it.

[openapi.json](openapi.json) documents the Worker's entry points in OpenAPI 3.1. It has no HTTP routes, so the scheduled run is listed under `x-entrypoints`. `npm test` fails if a handler is added or removed without updating it.
