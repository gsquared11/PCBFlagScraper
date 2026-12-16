# PCB Flag Status Scraper

A Cloudflare Worker, `gsquared-pcb-scraper`, that records the beach flag shown on the [Visit Panama City Beach website](https://www.visitpanamacitybeach.com/plan-your-trip/stay-pcb-current/) every 4 hours. It writes each reading to the D1 database `gsquared-pcb-flags`, which powers the [PCB Flag Data Viewer](https://github.com/gsquared11/PCBFlagVisualizer) at `pcb.gsquared.dev`. It replaces the Azure Function in `function_app.py`, which keeps running until cutover.

![beachflags-100x100](https://github.com/user-attachments/assets/0ca109e4-1c53-40e6-9913-75414c9e284d)

## How it works

The Worker has one scheduled handler and no URL. A Cron Trigger runs it at 00, 04, 08, 12, 16 and 20 UTC (`0 */4 * * *`). Terraform in the infra repository owns that trigger; see [Deploying](#deploying-to-cloudflare).

Each run does what the Azure Function did:

1. Fetch the page with the same request headers (from commit c5d2d70, which ended the 2026-08-27 block) and a 30-second timeout. Redirects are followed.
2. Take every `<img src>` in document order, ignoring markup inside comments, scripts and styles, and return the first one that contains one of five flag image URLs: Double Red Flag, Red Flag, Yellow Flag, Red Over Purple Flag, Yellow Over Purple Flag.
3. Store that label with the time.

`worker/scraper.ts` holds all of it, about 60 lines; `worker/index.ts` calls it.

What is stored, and when nothing is:

- A recognised flag is inserted as `flag_type` with `date_time` = the cron tick's scheduled time, UTC, whole seconds (`2026-12-16T04:00:00Z`). The id is left to D1, which continues Azure's ids.
- If no known flag image is on the page, the run fails with `No known flag on the page; nothing stored`. "No Flag" is never stored.
- An HTTP status other than 200, a timeout or a network error fails the run and stores nothing. A 401, 403 or 429 is logged as `BLOCKED: the flag page refused the scraper, HTTP 403: …` with the start of the response body.
- Cloudflare may retry a failed run. `date_time` is unique in the schema, and the insert is `ON CONFLICT (date_time) DO NOTHING`, so a retried run for the same tick logs `… is already recorded; nothing stored` instead of adding a row.

Differences from the Azure Function:

- `date_time` is the tick's scheduled time, not the moment the fetch finished (Azure's were 0–1 seconds after the hour). That is what lets a retry be recognised.
- The page is read with two regular expressions instead of BeautifulSoup. On the saved page both find the same 14 images in the same order. They differ only on malformed markup, such as `<img>` text inside an attribute value.

## Data written

The viewer repository owns the schema (`migrations/0001_create_flag_data.sql`) and applies it; this repository has no migrations. `test/schema/` holds an unchanged copy, used only by the tests.

| Column | Written as |
| --- | --- |
| `flag_type` | One of the five labels above |
| `date_time` | `YYYY-MM-DDTHH:MM:SSZ`, UTC. The schema's `CHECK` rejects any other layout |
| `id` | Not supplied; D1 assigns the highest id plus one |

## Local development

Requires Node 22.19+ or 24+.

```bash
npm ci
npm run check   # typecheck, tests, deploy dry runs, config guard
```

The tests run the handler in the Workers runtime against a local D1 with the schema applied:

- the real page, saved in `test/fixtures/stay-pcb-current.html` on 2026-12-15 (one user's name and comment, and one key value, are replaced with x's and 0s of the same length);
- each flag, unknown flags and a page without images;
- HTTP errors, blocked responses, timeouts and network errors;
- ids, timestamps and retries against the unique index.

`test/node/cpu.test.mjs` checks the CPU time of a run against the real page with the Workers Free limit of 10 ms. It measures about 2 ms cold and under 2 ms warm.

To run the Worker locally against the live page and a local database:

```bash
npx wrangler d1 execute FLAGS --local --file test/schema/0001_create_flag_data.sql
npm run dev
```

Then trigger a run with `curl "http://localhost:8787/cdn-cgi/local/scheduled"`. The terminal shows `Flag status: … detected at …`.

## Deploying to Cloudflare

Nothing in this repository deploys or creates Cloudflare resources, and merging does not deploy. The owner runs the production steps locally.

| Environment | Worker | D1 database (`FLAGS`) | Schedule |
| --- | --- | --- | --- |
| production (top level, `--env=`) | `gsquared-pcb-scraper` | `gsquared-pcb-flags`, provisioned by Terraform | `0 */4 * * *`, owned by Terraform (`enable_scraper`) |
| `preview` | `gsquared-pcb-scraper-preview`, never deployed | `gsquared-pcb-flags-preview` | none; used only by `npm run smoke:preview` |

- Both `database_id` values are the IDs Terraform created, from `terraform output` in `live/production/pcb`. Wrangler would create a database on deploy if the ID were missing. `scripts/check-config.mjs` refuses to deploy or run remotely while the target's ID is a placeholder rather than a real UUID, and refuses if the preview shares the production database.
- `wrangler.jsonc` must never have `triggers`. A deploy replaces the Worker's cron triggers with the ones listed, and an empty list deletes them; with the key left out, deploys keep Terraform's trigger. The guard also refuses `routes`, a `workers.dev` URL and `migrations_dir`.

### Production

Steps 1–6 were done on 2026-12-16: the preview run stored a reading from Cloudflare's network, the Worker was deployed, the Azure Function was stopped after its 00:00 UTC run, its one new reading was loaded, and the trigger was applied.

In order, each step approved by the owner. The viewer README's production steps 1–7 come first: the database exists, has the schema and holds the imported rows.

1. Done: the top-level D1 binding in `wrangler.jsonc` has `terraform output database_id` from `live/production/pcb`, and `env.preview` has `preview_database_id`. `node scripts/check-config.mjs production` and `preview` pass.
2. Optional, recommended: one real run from Cloudflare's network, since upstream has blocked the scraper before. Apply the schema to the preview database from the viewer repository (`npm run db:migrate:preview`). Run `npm run smoke:preview`, then `curl "http://localhost:8787/__scheduled?cron=0+*/4+*+*+*"`. Expect `Flag status: … detected at …` and one new row in `gsquared-pcb-flags-preview`. If it logs `BLOCKED`, keep Azure running and do not continue.
3. `npm run deploy:production`. The Worker has no schedule yet (`enable_scraper` is false), so it does nothing.

Then the viewer README's step 8, "Switch the scraper":

4. Stop the Azure scraper between two ticks: stop the Function App `pcbscraper` (resource group `pcbscraper2`). Stop it; don't delete it, so it can be started again for rollback.
5. In the viewer repository, export again and load only the new rows: `node scripts/import-export.mjs <export.json> --after-id <highest id in D1>`, then load `seed/import.sql` as in its step 5.
6. Start the ported scraper: in the infra repository set `enable_scraper = true` in `live/production/pcb/data.tf`, then plan and apply. Expect one new `cloudflare_workers_cron_trigger` on `gsquared-pcb-scraper` with `0 */4 * * *`.
7. After the next tick, check the first scheduled write: the Worker's Cron Events show success, its logs show `Flag status: … detected at …`, and the viewer's `/api/freshness` shows that tick as the latest reading. If the run fails, delete the Worker's cron trigger in the Cloudflare dashboard (the `gsquared-pcb-scraper` Worker, then Settings > Trigger events). Terraform cannot delete cron triggers, so setting `enable_scraper` to false alone would leave the schedule running. Start the Azure Function again, then set `enable_scraper` back to false in the infra repository, which only drops the trigger from its state. Repeat steps 4–7 later. A later delta import (`--after-id`) picks up what Azure wrote in the meantime.

The viewer README's step 9 (removing the `pcbflags.gsquared.dev` record) does not involve the scraper. Do it once step 7 has passed.

After any later `npm run deploy:production`, confirm in the dashboard that the Worker still has its cron trigger and `FLAGS` binding.

## Legacy Azure Function

Until cutover, the Azure Function App `pcbscraper` runs `function_app.py` every 4 hours and writes to Azure SQL through an output binding (`SqlConnectionString` in its application settings). Its deploy workflow, `.github/workflows/main_pcbscraper.yml`, now runs only by hand, so merging to `main` no longer redeploys it. `.funcignore` keeps the Worker's files out of a manual deploy.

To run it locally you need Azure Functions Core Tools and a `local.settings.json` with `SqlConnectionString`; then `pip install -r requirements.txt` and `func start`.

When Azure is retired, delete the Function App's resource group `pcbscraper2`, the workflow and its secrets, `function_app.py`, `host.json`, `requirements.txt` and `.funcignore`.
