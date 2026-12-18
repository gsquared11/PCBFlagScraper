# Panama City Beach Flag Scraper

[Visit Panama City Beach](https://www.visitpanamacitybeach.com/plan-your-trip/stay-pcb-current/) shows the flag flying now. This project checks that page every four hours and saves each reading so you can look back at how conditions changed.

**[Explore the flag history at pcb.gsquared.dev](https://pcb.gsquared.dev)**

## How the history is built

The scraper looks for the first flag image it recognizes. It can record yellow, red, double red, yellow over purple or red over purple. The [Flag Viewer](https://github.com/gsquared11/PCBFlagVisualizer) turns those readings into a calendar and charts.

If the page fails to load or the image is unfamiliar, the scraper leaves a gap. A flag that changes twice between checks can also go unrecorded.

> This is an independent project. For current conditions, follow posted flags and lifeguards at the beach.

## Try it locally

With [Node.js](https://nodejs.org/) 24 and npm installed, run these commands from the project folder.

```sh
npm ci
npm run check
```

The tests use sample pages. To try a single reading from the live site, follow the [local walkthrough](docs/maintaining.md).
