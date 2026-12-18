# Testing the scraper

After [installing dependencies](../README.md#try-it-locally), create the local table and start the development server.

```sh
npx wrangler d1 execute FLAGS --local --file test/schema/0001_create_flag_data.sql
npm run dev
```

In a second terminal in the same folder, trigger a single check. The scraper reads the live flag page and saves the result in your local database.

```sh
curl http://localhost:8787/cdn-cgi/local/scheduled
npx wrangler d1 execute FLAGS --local --command "SELECT * FROM flag_data ORDER BY date_time DESC LIMIT 1"
```

The [scheduled job](../openapi.json) has no public web address. The URL above works only on the local development server.

## Check a missing reading

- Compare the flag image on the source page with the [recognized images](../worker/scraper.ts). A timeout, blocked request or unknown image leaves the entry blank.
- The scraper uses the scheduled time in UTC. Retrying the same check cannot add a duplicate timestamp.
- Run `npm run check` after changing the parser or schema. Tests use migrations from a sibling `PCBFlagVisualizer` checkout if present. To test another [viewer schema](https://github.com/gsquared11/PCBFlagVisualizer/tree/main/migrations), run `VIEWER_MIGRATIONS=/path/to/migrations npm test`. Standalone checkouts and CI use the [local fixture](../test/schema/). Keep that copy current when adding migrations. All tests use local D1.
