# PCB Flag Status Scraper

A Cloudflare Worker, `gsquared-pcb-scraper`, that records the beach flag shown on the [Visit Panama City Beach website](https://www.visitpanamacitybeach.com/plan-your-trip/stay-pcb-current/) every 4 hours. Each reading goes to the D1 database `gsquared-pcb-flags`, which the [PCB Flag Data Viewer](https://github.com/gsquared11/PCBFlagVisualizer) shows at [pcb.gsquared.dev](https://pcb.gsquared.dev).

![beachflags-100x100](https://github.com/user-attachments/assets/0ca109e4-1c53-40e6-9913-75414c9e284d)

## How it works

A Cron Trigger runs the Worker at 00, 04, 08, 12, 16 and 20 UTC. Terraform in the infra repository owns that trigger. Each run, in `worker/scraper.ts`:

1. Fetches the page with browser-like headers and a 30-second timeout.
2. Takes the first `<img src>` that matches one of five flag images, ignoring comments, scripts and styles.
3. Inserts that flag with `date_time` set to the tick's scheduled time in UTC, such as `2026-12-16T04:00:00Z`. D1 assigns the id.

A run stores nothing and fails if the page shows no known flag, returns an HTTP error, times out or can't be reached. A 401, 403 or 429 is logged as `BLOCKED: …`. `date_time` is unique, so a retried run for the same tick stores nothing.

The viewer repository owns the schema. `test/schema/` holds a copy for the tests.

## Local development

Requires Node 22.19+ or 24+.

```bash
npm ci
npm run check   # typecheck, tests and a deploy dry run
```

To run it against the live page and a local database:

```bash
npx wrangler d1 execute FLAGS --local --file test/schema/0001_create_flag_data.sql
npm run dev
curl "http://localhost:8787/cdn-cgi/local/scheduled"
```

## Deploying

Everything deployed is minified, at the owner's request: `minify` in `wrangler.jsonc` covers production and the smoke run, and `npm test` fails if it is removed. `upload_source_maps` also uploads the source maps, so errors in Workers logs point at the source; Cloudflare keeps them private and never serves them.

[CI](.github/workflows/ci.yml) checks pull requests without deployment credentials. Each push to main that passes checks deploys the latest main commit to Cloudflare. To retry, run CI on main in Actions. Revert through a pull request to roll back code.

The GitHub environment `cloudflare-production` allows only the main branch. Set `CLOUDFLARE_ACCOUNT_ID` as an environment variable and `CLOUDFLARE_API_TOKEN` as an environment secret with Workers Scripts Edit on the target account. Only the publish step receives the token. Rotate it in the environment when needed.

The deploy job publishes code only. It does not trigger a reading or manage the schedule.

Never add `triggers` or `routes` to `wrangler.jsonc`. A deploy replaces the Worker's cron triggers with the ones listed, so even an empty list would delete Terraform's. `test/node/config.test.mjs` enforces this.

`npm run smoke:preview` runs the Worker on Cloudflare's network without deploying it, writing to `gsquared-pcb-flags-preview`. Trigger one run with `curl "http://localhost:8787/__scheduled?cron=0+*/4+*+*+*"`.

## Rollback

Terraform cannot delete cron triggers. To stop the scraper, delete its trigger in the Cloudflare dashboard: open the `gsquared-pcb-scraper` Worker, then Settings > Trigger events. Then set `enable_scraper = false` in the infra repository. The old Azure Function App `pcbscraper` is stopped, not deleted, until Azure is retired, and starting it resumes the Azure scraper. Its code is at [f2f20a5](https://github.com/gsquared11/PCBFlagScraper/tree/f2f20a5).
