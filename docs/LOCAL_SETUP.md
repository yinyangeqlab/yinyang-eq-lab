# Local setup and deployment boundaries

## Fresh checkout

Use Node.js 26.12.0, the version pinned in `.nvmrc`, and the npm version pinned in `package.json`. Node 22.13 is the oldest version `package.json` accepts, but the checks run on the pinned one. The release check also needs Python 3. From the repository root:

```sh
npm ci
node scripts/prepare-vote-font.mjs --download
npm run setup:local
npm run dev
```

The dev server and the build both check the Public Sans font and its license on startup. To use previously downloaded inputs, replace the download step with `node scripts/prepare-vote-font.mjs --inputs /path/to/font-folder`. The directory must contain `public-sans-700-latin.woff2` and `public-sans-OFL.txt` matching [the pinned hashes](../scripts/vote-font-assets.mjs).

Open the URL printed by the server, normally `http://localhost:5173`. On subsequent starts, use `npm run dev` alone.

The database setup command uses Wrangler's local D1 emulator with the same placeholder database ID and `.wrangler/state` directory as the Vite preview. It reads every checked-in SQL file in filename order, including both historical `0012` migrations, then installs `site/db/service-status.sql`. For an existing local database that lacks the service status table, apply that SQL file with the same local Wrangler configuration shown below. It creates ignored `.dev.vars` values for `ABUSE_RATE_SECRET` and `OWNER_ANALYTICS_TOKEN` using local random bytes. It does not contact or seed a production database. An existing `.dev.vars` is preserved; both values must be at least 32 characters long.

Setup refuses a database that already contains application tables. It is an initializer, not a migration-history detector. If initialization fails partway through, inspect the local schema before retrying; preserve any data you need. The SQL files in `site/drizzle/` are the source of the schema. Newer ones are written by hand, and the Drizzle journal stops at `0037`, so `npm run db:generate` would write a wrong migration. Neither says which migrations a database you already use has received.

During `npm run dev`, the portable preview supplies a mock sign-in. Open `/signin-with-chatgpt?return_to=%2Fmusic-library` to start the local mock session before saving account music votes. For loopback requests only, development Worker code supplies a fixed local client IP and the configured owner token to owner-research API requests. This development behavior is removed from production builds. Keep the preview on loopback. `npm run start` runs the production build and does not supply this development edge emulation.

## What a fresh clone includes

The welcome, tuning and music-library interfaces are present. Library metadata and audio manifests describe current live recordings and external source URLs, but actual protected audio bytes are excluded. Audio maps can reference missing hosted files; clone playback is not guaranteed equivalent. Network availability and source browser-access policy affect playback. Without restored hosted audio, supported Shantae entries may use Bandcamp fallback players; the application's EQ cannot process those embeds. Waveform availability depends on available summaries and recording sources.

No approved target records or numerical target seeds are included. Listening comparisons and reference-based EQ need target records that you are authorized to use. A private local target does not automatically become an approved database target. No production votes, accounts, measurement archives or access invitations are supplied.

Ordinary measurement saves and My results use browser storage. Optional original-file contributions use D1. Research attachments are CSV/TXT response files, each up to 4,000,000 bytes, stored in chunks to respect D1's [row and query limits](https://developers.cloudflare.com/d1/platform/limits/). Private owner downloads verify each reconstructed file's SHA-256.

## Existing local database

Back up existing state first and determine which migrations have already been applied from your own deployment records/schema. Never rerun all migrations against a populated database: several historical files contain non-idempotent `ALTER TABLE` statements. The two `0012` files are distinct and must both have been applied.

Apply each missing file by itself, in filename order:

```sh
npx wrangler d1 execute DB --local --config scripts/recovery/wrangler.local.json --persist-to .wrangler/state --file site/drizzle/NAME_OF_THE_MISSING_FILE.sql
```

If you already initialized a local DB outside the new setup command, create an ignored `.dev.vars` with separate random development values for `ABUSE_RATE_SECRET` and `OWNER_ANALYTICS_TOKEN`. For example, generate each value with `node -p "require('node:crypto').randomBytes(32).toString('hex')"`. Keep those values local; use your production host's secret manager for production secrets.

## Production configuration

The repository supplies application source, local configuration and audited credential-free gate/deployment code under infra/pulumi. Account-specific stack configuration/state and secret values remain excluded. See REBUILD.md for the restoration inventory. A production replacement needs:

- A real D1 binding named `DB`, the required SQL migrations, and appropriately licensed target records.
- A server-side `ABUSE_RATE_SECRET` of at least 32 characters and a trusted edge-supplied `CF-Connecting-IP` header. Protected writes fail closed when these are absent.
- A server-side `OWNER_ANALYTICS_TOKEN` of at least 32 characters. Owner research and original-file downloads require its bearer token. The live site's separate gate injects it only for an authenticated owner; browser clients must never receive the secret.
- A trusted identity layer for account music votes. The application reads `oai-authenticated-user-*` identity headers; the edge must remove caller-supplied values and supply verified ones.
- Access controls appropriate to the deployment, with upload authorization, retention/deletion policy and backups. A pseudonymous contributor ID is not proof of identity or rights.

The application's public write gate rate-limits and bounds measurement contributions; the production invitation gate provides participant access. The standalone development preview does not install that invitation system; the tracked production gate wraps the built app. Do not expose an unprotected replacement while assuming these local development conveniences provide production authentication.

Build with `npm run build` and package public-clone assets with `node scripts/package-static-assets.mjs --public-only`. This marks output as nondeployable until authorized protected media is restored and full packaging succeeds. Publishing code to GitHub does not deploy a Worker, install recordings or apply a migration. Existing production databases need their own reviewed migration operation before using new attachment storage.

## PEQdB AutoEQ source package

The AutoEQ worker uses a separately prepared LGPL engine package, with the original TypeScript fitter retained as fallback. Follow [PEQDB_AUTOEQ.md](PEQDB_AUTOEQ.md) to build the pinned WASM and its corresponding source/notices outside Git. Development previews can use fallback when the package is absent; packaging a PEQdB-enabled build requires the complete verified binary/source/license package. No deployment is implied.


### Security header rollout

The separate production gate supports optional Pulumi settings for staged header verification. Enable `cspReportOnly` in a review environment and inspect browser policy notices while exercising hydration, inline scripts, worklets, WASM, local audio and iframe playback. The candidate policy only reports in the browser and has no reporting endpoint configured. Review observed violations before deciding on enforcement. Verify canonical HTTPS and edge redirects before enabling `hstsCanonical`. The initial HSTS header lasts one day and applies only to the canonical HTTPS origin.
