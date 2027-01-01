# Flag scraper

## Service record

The [scraper](README.md) checks the beach flag every four hours. The [schedule](openapi.json) uses UTC. A successful check writes one timestamped reading. A failed request or unrecognized image leaves a gap.

## Development checks

Follow [AGENTS.md](AGENTS.md). Run `npm ci` and `npm run check` with Node 24. Use the [local walkthrough](docs/maintaining.md) for a single check. The [viewer](https://github.com/gsquared11/PCBFlagVisualizer/tree/main/migrations) owns the schema. Keep [test fixtures](test/schema/) aligned with its migrations and run both suites after schema changes.

## Release and recovery

Merging to `main` builds and tests a release. The owner then approves it. After it’s live, check the next scheduled observation against [freshness](https://pcb.gsquared.dev/api/freshness). The timestamp shows when a reading was recorded. It cannot confirm conditions between checks. Revert code through a reviewed PR and release that. Keep operational access and recovery details private.
