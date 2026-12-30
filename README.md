# Nhịp Đôi · Classic v4

Vietnamese–English speech translation for up to six participants. This branch contains the original web app with six-digit rooms, a host-controlled waiting room, microphone-only group calls and light background noise and echo reduction.

## Run and verify

Use Node.js 24 and Python 3. From the repository root, run the following commands.

```sh
npm ci
python3 prepare.py
node scripts/mic-test.mjs
node scripts/room-test.mjs
npm run build
```

The preparation, development and build commands automatically restore and verify the bundled Sherpa speech runtime from `vendor/sherpa.wasm.gz`.

The build contains client assets in `dist/client` and a Cloudflare Worker in `dist/server`. Bind a D1 database as `DB` and apply `drizzle/0000_groups.sql` to a new database before using group calls. Use HTTPS or localhost for microphone access. The hosted project's identifier is intentionally excluded.

For local development with the configured D1 binding, run the following after the build.

```sh
npx wrangler d1 execute DB --config dist/server/wrangler.json --local --persist-to .wrangler/state --file drizzle/0000_groups.sql
npm run dev
```

The microphone and file translator use bundled models. Group calls require the room service. See `public/credits.html` for model and runtime attribution.
