# Maintaining the scraper

Notes for whoever changes, deploys or stops the scraper. The [README](../README.md) covers what it is and how to run it.

## A run in detail

The Worker is `gsquared-pcb-scraper`. A Cron Trigger runs it at 00, 04, 08, 12, 16 and 20 UTC, and a separate, private infrastructure repository owns that trigger with Terraform. Each run, in `worker/scraper.ts`:

1. Fetches the page with browser-like headers and a 30-second timeout.
2. Takes the first `<img src>` that matches one of five flag images, ignoring comments, scripts and styles.
3. Inserts that flag into `flag_data` in the D1 database `gsquared-pcb-flags`. `date_time` is the run's scheduled time in UTC, to the second, such as `2026-12-16T04:00:41Z`. D1 assigns the id.

A run stores nothing and fails if the page shows no known flag, returns an HTTP error, times out or can't be reached. A 401, 403 or 429 is logged as `BLOCKED: …`. `date_time` is unique, so a retried run for the same tick stores nothing.

The viewer repository owns the schema. `test/schema/` holds a copy for the tests.

## Deploying

[CI](../.github/workflows/ci.yml) checks pull requests without deployment credentials. Each push to `main` that passes checks deploys the latest `main` commit to Cloudflare. To retry, run CI on `main` in Actions. To roll back code, revert through a pull request.

The GitHub environment `cloudflare-production` allows only the `main` branch. Set `CLOUDFLARE_ACCOUNT_ID` as an environment variable and `CLOUDFLARE_API_TOKEN` as an environment secret with Workers Scripts Edit on the target account. Only the publish step receives the token. Rotate it in the environment when needed.

The deploy job publishes code only. It does not trigger a reading or manage the schedule.

Never add `triggers` or `routes` to `wrangler.jsonc`. A deploy replaces the Worker's cron triggers with the ones listed, so even an empty list would delete Terraform's. `test/node/config.test.mjs` enforces this.

Everything deployed is minified: `minify` in `wrangler.jsonc` covers production and the smoke run, and `npm test` fails if it is removed. `upload_source_maps` also uploads the source maps, so errors in Workers logs point at the source; Cloudflare keeps them private and never serves them.

## Smoke test

`npm run smoke:preview` runs the Worker on Cloudflare's network without deploying it, writing to `gsquared-pcb-flags-preview`. Trigger one run with `curl "http://localhost:8787/__scheduled?cron=0+*/4+*+*+*"`.

## Stopping the scraper

Terraform cannot delete cron triggers. To stop the scraper, delete its trigger in the Cloudflare dashboard: open the `gsquared-pcb-scraper` Worker, then Settings > Trigger events. Then set `enable_scraper = false` in the infrastructure repository.

There is no Azure fallback: the old Function App `pcbscraper` was deleted with the rest of Azure on 2026-12-16. Its code is at [f2f20a5](https://github.com/gsquared11/PCBFlagScraper/tree/f2f20a5).
