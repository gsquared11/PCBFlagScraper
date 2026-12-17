# Maintaining the scraper

Notes for whoever changes, deploys or stops the scraper. The [README](../README.md) covers what it is and how to run it.

## A run in detail

The Worker is `gsquared-pcb-scraper`. A Cron Trigger runs it at 00, 04, 08, 12, 16 and 20 UTC, and a separate, private infrastructure repository owns that trigger with Terraform. Each run, in `worker/scraper.ts`:

1. Fetches the page with browser-like headers and a 30-second timeout.
2. Takes the first `<img src>` that matches one of five flag images, ignoring comments, scripts and styles.
3. Inserts that flag into `flag_data` in the D1 database `gsquared-pcb-flags`. `date_time` is the run's scheduled time in UTC, to the second, such as `2026-12-16T04:00:41Z`. D1 assigns the id.

A run stores nothing and fails if the page shows no known flag, returns an HTTP error, times out or can't be reached. A 401, 403 or 429 is logged as `BLOCKED: …`. `date_time` is unique, so a retried run for the same tick stores nothing.

The [viewer migrations](https://github.com/gsquared11/PCBFlagVisualizer/tree/main/migrations) define the schema. Keep [the test schema](../test/schema/) compatible with the viewer when changing the `FLAGS` binding or insert. Test with `npm run check` before opening a PR.

## Deploying

[CI](../.github/workflows/ci.yml) checks pull requests without deployment credentials. Each push to `main` that passes checks deploys the latest `main` commit to Cloudflare. To retry, run CI on `main` in Actions. To roll back code, revert through a pull request.

The GitHub environment `cloudflare-production` allows only the `main` branch. Set `CLOUDFLARE_ACCOUNT_ID` as an environment variable and `CLOUDFLARE_API_TOKEN` as an environment secret: an account API token with Workers Editor on the target account. Only the publish step receives the token. Rotate it in the environment when needed.

The deploy job publishes code only. It does not trigger a reading or manage the schedule. Verify the released commit and check the next scheduled invocation in Worker logs. Compare its timestamp with the viewer's [freshness response](https://pcb.gsquared.dev/api/freshness). A recent row alone cannot prove which invocation wrote it.

If a reading is missing, check the schedule, fetch result and image match before changing the parser. A duplicate timestamp is harmless. A blocked request or unknown flag needs investigation. Never fill a gap by assigning today's flag to a past interval.

Never add `triggers` or `routes` to `wrangler.jsonc`. A deploy replaces the Worker's cron triggers with the ones listed, so even an empty list would delete Terraform's. `test/node/config.test.mjs` enforces this.

[openapi.json](../openapi.json) documents the scheduled handler, including its UTC cron. If the infrastructure repository changes the schedule, update the cron and run times in openapi.json, the `wrangler.jsonc` comment, the README and these docs in one PR. `npm test` fails while the cron in openapi.json is missing from the `wrangler.jsonc` comment, or when a handler is added or removed without updating the document.

Everything deployed is minified: `minify` in `wrangler.jsonc` covers the deployed Worker, and `npm test` fails if it is removed. `upload_source_maps` also uploads the source maps, so errors in Workers logs point at the source; Cloudflare keeps them private and never serves them.

## Stopping the scraper

With the current Terraform provider, removing the schedule from state can leave the live trigger running. For an approved stop, remove only this Worker's cron under **Settings → Trigger events** and verify that the trigger list is empty. Reconcile the schedule in the infrastructure repository through review. To resume, verify the Worker and database binding first, restore the trigger through the same process and check the next scheduled reading.
