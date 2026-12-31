# Rebuilding and deploying the existing application

This guide began with update81. Asset counts, CPU settings and resource plans from that release are historical. Use the [rebuild guide](../REBUILD.md) for the exact inputs and the [hosting handoff](HOSTING_HANDOFF.md) for the current deployment procedure.

## Public preview

Follow [local setup](../LOCAL_SETUP.md), verify the candidate with `node scripts/check-live-source.mjs --source-only` and prepare the [PEQdB package](../PEQDB_AUTOEQ.md) before packaging. Run `npm run build` and then `node scripts/package-static-assets.mjs --public-only`. This output is for local preview only.

## Website Worker CPU and maintenance

Before a rollout, compare the latest owner release record and deployment receipt with the proposed plan. The [public record](LIVE_RELEASE.json) and [recorded state](LIVE_STATE.md) describe the deployment captured when this checkout was prepared. They can lag production.

| Setting in the owner record | Verified at update297 | What to check |
| --- | --- | --- |
| `cpuLimitMs` | 2,500 ms | Compare the website Worker in the [reviewed Pulumi program](../../infra/pulumi/index.ts) with the deployed version. The failure logger has its own limit. |
| `ownerOnlyMaintenance.enabled` | Off | Check the [site lock](OWNER_ONLY_MAINTENANCE.md) and asset routing. |
| `maintenanceFreeze.active` | Off | Check the feature freeze separately. A feature pause does not close the whole site. |

Preserve all three verified settings unless the owner explicitly approves a change. This includes both closing and reopening the site. The [offline recovery template](../../scripts/recovery/prepare-environment.mjs) sets the website Worker limit to 2,500 ms. Plans generated with older templates may still specify 5,000 ms. Resolve any discrepancy against the latest verified deployment before applying a plan.

## Owner deployment

1. Confirm authorization, the live baseline, existing recovery coverage and the [current handoff](../HANDOFF.md). Run the full snapshot check in the owner workspace. The public release record describes the deployment captured when that checkout was prepared.
2. Use the existing private stack and its locked dependencies under `infra/pulumi`. The stack named staging serves yinyangeq.com. Keep credentials, stack state, recordings, participant data and numerical seeds outside Git.
3. Build the reviewed source and package it with the authorized media. Check the full inventory against that release’s manifest. Set `DEPLOY_BUILD_ROOT` to the absolute build directory. Inspect the plan for unexpected changes, including replacement resources.
4. Check the CPU limit and both maintenance settings above. Preserve all six abuse bindings, private access and media checks, protected D1, disabled public Worker URLs, edge burst protection and the independent cost guard.
5. Use the [guarded release command](HOSTING_HANDOFF.md). Verify the deployed version, assets, affected flows, protections and final infrastructure state. Update the release records together and complete matching [recovery](../RECOVERY.md). Never replay migrations blindly or restore erased data.
