# PCB Flag Status Scraper

A scheduled Cloudflare Worker records the Panama City Beach warning flag every four hours. The [viewer](https://github.com/gsquared11/PCBFlagVisualizer) charts those readings at [pcb.gsquared.dev](https://pcb.gsquared.dev).

![Beach warning flags and their meanings](https://github.com/user-attachments/assets/0ca109e4-1c53-40e6-9913-75414c9e284d)

> This independent project samples the flag periodically. Follow posted flags and lifeguards at the beach.

The [scraper](worker/scraper.ts) reads the first recognized flag image on [Visit Panama City Beach](https://www.visitpanamacitybeach.com/plan-your-trip/stay-pcb-current/). It saves the flag and the scheduled UTC time in D1. A failed fetch or unrecognized image leaves a gap. Retries cannot duplicate a timestamp.

## Run it on your computer

Use [Node.js](https://nodejs.org/) 22.19 or later in the 22 line, 24, or 26 and later.

```sh
npm ci
npm run check
npx wrangler d1 execute FLAGS --local --file test/schema/0001_create_flag_data.sql
npm run dev
```

From a second terminal, fetch the live page once and inspect the local database.

```sh
curl http://localhost:8787/cdn-cgi/local/scheduled
npx wrangler d1 execute FLAGS --local --command "SELECT * FROM flag_data ORDER BY date_time DESC LIMIT 1"
```

Only local development exposes that URL. Production has one [scheduled entry point](openapi.json). See [maintenance](docs/maintaining.md) for deployment and missed readings.
