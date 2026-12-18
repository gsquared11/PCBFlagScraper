# Maintaining the scraper

The Worker is `gsquared-pcb-scraper`. Terraform runs it at 00, 04, 08, 12, 16 and 20 UTC. Keep `triggers` and `routes` out of [Wrangler](../wrangler.jsonc). An empty trigger list can clear the live schedule.

## Deploy and verify

[CI](../.github/workflows/ci.yml) runs `npm run check` on PRs and deploys the latest passing main commit. The main-only `cloudflare-production` environment supplies `CLOUDFLARE_ACCOUNT_ID` and the `CLOUDFLARE_API_TOKEN` deployment secret. Retry CI on main or revert code through a PR.

Deploying does not collect a reading. Check the next invocation in Worker logs against [viewer freshness](https://pcb.gsquared.dev/api/freshness). For a missing reading, check the trigger, the 30-second fetch timeout, HTTP errors and image URLs. `BLOCKED` means HTTP 401, 403 or 429. Leave gaps empty.

## Change the schedule or schema

- Keep the cron in [openapi.json](../openapi.json) and the Wrangler comment in sync with Terraform and the documented times. Run `npm test`.
- To pause collection with approval, remove the cron under **Settings → Trigger events**, verify the list is empty and reconcile Terraform. Removing state alone can leave the trigger running. Verify the `FLAGS` binding before restoring the schedule.
- The [viewer migrations](https://github.com/gsquared11/PCBFlagVisualizer/tree/main/migrations) own `flag_data`. Keep the [test schema](../test/schema/) and insert compatible.
