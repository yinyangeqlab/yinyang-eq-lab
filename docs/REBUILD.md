# Rebuild and source verification

<!-- release-state:start -->
Recorded deployment: **update296**, source `8362198ad135e032552ffc30d776b0c74093a391`.
Current maintenance, publication and recovery status: [LIVE_STATE.md](deployment/LIVE_STATE.md).
<!-- release-state:end -->

Earlier releases are listed on the [version page](https://yinyangeq.com/version). Receipts for recent ones are in the [release records](releases/).

Use the exact `.nvmrc` and package manager in `package.json`. Validate with `npm run recovery:environment`. Install the committed lock with `npm ci`; retain optional/native dependencies. Do not share a mutable dependency directory with a sealed release.

```sh
npm run recovery:environment
npm ci
node scripts/check-live-source.mjs --source-only
npm run verify
node node_modules/typescript/bin/tsc --project site/tsconfig.json --noEmit
npm run lint
```

The source-only command checks candidate inputs in `docs/rebuild-manifest.json`, not deployment parity. After an intentional reviewed source edit, run `npm run source:refresh` and review that manifest diff, then verify. New untracked inputs require explicit per-path approval; see [manifest approval](ENGINEERING.md#manifest-approval-and-snapshot-drift). A Git checkout is required; source inventory checks do not support ZIP exports. The generated release view is separately checked with `npm run release:check`. Never change historical deployment hashes to make a candidate pass.

A clone contains application code, schema/migrations, locked dependencies, reviewed credential-free infra source and permitted static assets. It excludes recordings, numerical target seeds, participant records, credentials, stack state and generated artifacts. It can run public synthetic checks without production access. Python suites require Python 3 and NumPy. Native Worker checks use `npm run verify -- --profile worker` and need local process/socket capability.

Packaging a build requires the PEQdB engine, sources and licenses described in [PEQDB_AUTOEQ.md](PEQDB_AUTOEQ.md). New untracked source must be reviewed under that package's existing source allowlist before preparation; verification does not silently approve or stage it. Before running the dev server or building, run `node scripts/prepare-vote-font.mjs --download` or use [verified local font inputs](LOCAL_SETUP.md). Full private-media builds need the original verified media and `scripts/prepare-waveform-peaks.py` (Python/NumPy and FFmpeg/FFprobe). Copy the approved music cover thumbnails to `artifacts/recording-thumbnails` **before** `npm run build`. A build without them shows blank covers, and full packaging refuses it. Keep external inputs and generated output ignored and outside publication.

For the optional on-device help matcher, save `model.safetensors` and `tokenizer.json` from [Potion 2M at the pinned revision](https://huggingface.co/minishlab/potion-base-2M/tree/389b9f64be5aa4ae7a6bc6fe95ef20ce485ae5da) to an external folder. Run `python3 scripts/prepare-site-help-model.py --inputs /path/to/folder` with NumPy installed. This checks both source hashes and prepares a static model and MIT notice under ignored `public/vendor/site-help/`. Package that asset alongside the site to enable semantic matching. Run `node scripts/train-site-help.mjs` to rebuild the small classifier from the synthetic questions in `scripts/site-help-training.json` and the approved guide. The text guide works when the model is unavailable.

Once inputs are prepared, `npm run build` followed by `node scripts/package-static-assets.mjs --public-only` makes a **nondeployable public preview**. A full owner package omits that flag and must verify the complete inputs against its exact manifest. Build alone is not a complete package. Do not use fixed counts from older handoffs to approve today's assets.

For a fresh disposable local database only, follow [LOCAL_SETUP.md](LOCAL_SETUP.md) and `npm run setup:local`; never initialize over a restored or existing database. Synthetic browser review follows [ADMIN_TEST_ISOLATION.md](ADMIN_TEST_ISOLATION.md). A renderer preview does not prove the production gate or Worker behavior.

Owner snapshot verification: run `node scripts/check-live-source.mjs --snapshot` in the owner root with its current release record and private immutable paths (`--assets` adds asset coverage). Exit 2 reports working-documentation drift alone and is not a full pass; exit 1 includes runtime/infra/build/configuration errors. Expected foundation documentation differences and immutable owner evidence are explained in [ENGINEERING.md](ENGINEERING.md#manifest-approval-and-snapshot-drift). Do not copy private inputs into Git or edit sealed snapshots/deployment hashes to make this check pass. Exact rollback uses recorded immutable output; a fresh build is not assumed byte-identical.

For a separately authorized release, use the existing infra backend/stack, its own lock and `npm run check`, explicit `DEPLOY_BUILD_ROOT`, and the reviewed resource plan. Check the [website Worker CPU limit and maintenance settings](deployment/PULUMI_DEPLOYMENT.md#website-worker-cpu-and-maintenance) against the current owner record. Apply through the [guarded rollout command](deployment/HOSTING_HANDOFF.md) after the current live release's handoff and source-only recovery pass verification. Preserve access and media controls, abuse limits, edge protection and the cost guard. Never initialize a replacement production stack, replay migrations blindly or deploy a public-only package. See [RECOVERY.md](RECOVERY.md). The [historical source inventory](history/foundation-20261031/README.md) records earlier source inputs.
