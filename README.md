# Game Shelf

Browser games for friends, hosted on Cloudflare Workers.

- `public/` is the site (landing page, Lantern Lake, Deep Dive, Quintet, Longshot Links).
- `src/worker.js` is the server (friends features, cloud saves) backed by a D1 database.
- `src/quintet.js` and `src/quintet-scoring.js` are the Quintet dice game server: one room (Durable Object) per four-letter code, under `/api/quintet/`.
- `public/longshot-links/` is Longshot Links, a 3D arcade golf game (one page, three.js from a CDN, no server code yet).
- `wrangler.jsonc` is the Cloudflare config.

Cloudflare Workers Builds deploys automatically on every push to `main`.
Deployed Via Cloudflare
