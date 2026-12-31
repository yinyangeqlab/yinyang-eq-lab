# Recovery

<!-- release-state:start -->
Recorded deployment: **update296**, source `8362198ad135e032552ffc30d776b0c74093a391`.
Current maintenance, publication and recovery status: [LIVE_STATE.md](deployment/LIVE_STATE.md).
<!-- release-state:end -->

Earlier releases are listed on the [version page](https://yinyangeq.com/version). Receipts for recent ones are in the [release records](releases/).

Read [ENCRYPTED_BACKUP.md](ENCRYPTED_BACKUP.md) before backup/recovery work. Current registration status comes from the generated state. A successful metadata handover is not a fresh data snapshot. Never infer current coverage from a prior update's successful receipt.

Local edits, commits, previews and this foundation verification do not trigger production exports. Routine data coverage is daily; manual hosted runs default to validation. For an authorized ordinary code-only deployment, the owner workspace’s reviewed `scripts/recovery/release_handover.py` procedure (private owner tooling, intentionally absent from a public clone) registers exact source/build metadata using the deployment receipt without exporting data. Preserve migration/schema, recovery-code, media, deployment/provenance verification, shared-media reuse, retention and failure notifications. Changed schema/media/recovery or risky imports require an explicit backup decision. Explain actual additional quota before requesting that decision.

If an export is declined, preserve previous recovery points, state the precise coverage gap and report any scheduled baseline-mismatch refusal. Resume only an inspected failed handover with its existing resume option; preserve unrelated pauses. Never relabel incompatible source/schema as a valid baseline. No handover or export is implicitly authorized by a documentation or test task.

Storage service/account, destination, private receipt and recovery key stay outside Git and public handoffs. Public descriptions say only encrypted off-device backup. Never upload the recovery key beside its archive or assert password-manager custody without owner confirmation. Never restore erased user records; review current deletion state before any restore.

Use the pinned environment (`npm run recovery:environment`), locked dependencies, and `npm run test:recovery` for the existing synthetic recovery safety tests when recovery tooling changes. An owner restore uses an authorized current sanitized bundle in a fresh isolated checkout, fresh local credentials and ignored state. Follow the command interface in `scripts/recovery/recovery.mjs`; inspect its plan before execution. Do not run `setup:local` over a restored database. `scripts/recovery/prepare-local-worker.mjs` and `scripts/recovery/check-local.mjs` support a loopback-only full Worker rehearsal with disposable local fixtures, distinct from a renderer preview.

For a newly authorized environment, `scripts/recovery/prepare-environment.mjs` produces an offline plan from an external private profile. Provisioning requires separate approval. Compare `cpuMs` in `app-profile.json` with the [verified website Worker limit](deployment/PULUMI_DEPLOYMENT.md#website-worker-cpu-and-maintenance). The cost guard has its own limit in `guard-wrangler.json`. Check the owner-only lock and feature freeze independently. Review adoption of existing resources, access and media controls, abuse limits, edge protection, the cost guard and secrets separately. Exact rollback uses the release's original immutable source/build/configuration evidence, with data compatibility checked explicitly.

Before registering a release built from this layout, configure the external owner recovery runner to fingerprint the migration chain under `site/drizzle/`. Historical recovery points use their original source checkout and migration path.

The owner retains the historical recovery procedures and exact snapshots. Use the current release record when preparing a restore.
