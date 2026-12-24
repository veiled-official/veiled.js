# Contributing

You need Node.js 22.12 or newer.

## The library

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run smoke
```

`npm run smoke` needs a build. `npm run docs` writes the API reference to `docs/api`.

## The guide

The guide is in `guide/content/docs`. Each page is one MDX file, and `meta.json` sets the order.

```sh
cd guide
npm ci
npm run dev
```

Open `http://localhost:3000/veiled.js`. Before you send a change, run `npm run check`. It checks every code sample against the library and looks for broken links. It needs the packages of the root folder too.

Each change on `main` publishes the guide.

## The connection test

`npm run soak` runs for 24 hours. It needs a build, a bot token and a test lane. Every 5 minutes it sends, edits and deletes one message, and it checks that each event arrives once.

```sh
VEILED_TEST_LANE=<LANE_ID> node --env-file=.env test/live/soak.mjs
```

The bot needs permission to view the lane and send messages. The last line of the output has `"passed":true` when the test passed. A probe that a connection drop interrupts counts as `interruptedProbes`. The test fails when more than 5% of the probes are interrupted.
