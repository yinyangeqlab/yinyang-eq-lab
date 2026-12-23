import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handoffs, recoveryState, stateViewPath, verifyOrRefresh } from './release-state.mjs';
import { verifyPriorPublishedRelease, verifyProductionBaseline } from './production-release-preflight.mjs';
import { update197Source } from './recovery/update197-time-travel.mjs';

const published = {
  update: 170,
  gitSource: { publicationTag: 'update170', publishedSourceCommit: 'a'.repeat(40) },
};
const publishedEntry = {
  update: 170,
  github: { releaseTag: 'update170', commit: published.gitSource.publishedSourceCommit },
};
verifyPriorPublishedRelease(published, 170, []);
verifyPriorPublishedRelease(published, 171, [publishedEntry]);
verifyPriorPublishedRelease({ ...published, gitSource: {} }, 171, []);
verifyPriorPublishedRelease({
  ...published, gitSource: { ...published.gitSource, publicationTag: 'update170-refresh' },
}, 171, []);
assert.throws(() => verifyPriorPublishedRelease(published, 171, []), /published update170 release/);
assert.throws(() => verifyPriorPublishedRelease(published, 171, [
  { ...publishedEntry, github: { ...publishedEntry.github, releaseTag: 'update171' } },
]), /published update170 release/);
assert.throws(() => verifyPriorPublishedRelease(published, 171, [
  { ...publishedEntry, github: { ...publishedEntry.github, commit: 'b'.repeat(40) } },
]), /verified update170 source commit/);

const root = fileURLToPath(new URL('../', import.meta.url));
const directory = mkdtempSync(join(tmpdir(), 'release-preflight-'));
const workspace = join(directory, 'workspace');
const privateRoot = join(directory, 'private/backup-v2');
const lock = join(privateRoot, 'run.lock');
const state = JSON.parse(readFileSync(join(root, 'docs/deployment/LIVE_RELEASE.json')));
const label = `update${state.update}`;
const snapshot = 'work/fixture';
const artifact = state.deploymentRefresh?.slug ?? label;
const recoveryLabel = state.deploymentRefresh ? `${label}-${artifact}` : label;
const recoveryPath = `docs/releases/${recoveryLabel}-recovery-verification.json`;
const verifiedAt = new Date(Date.parse(state.verifiedAt) + 60_000).toISOString();
const recoveryRecord = {
  update: state.update, sourceCommit: state.sourceCommit, verifiedAt, sourceOnlyHandoverPassed: true,
  hostedValidationPassed: true, hostedValidateOnlyConfirmed: true, independentReconstructionPassed: true,
  priorDataSnapshotsExactlyUnchanged: true, databaseExportPerformed: false, newDataSnapshots: 0,
};
const pointer = { id: 'metadata-20261114T070425123456Z', metadataObject: 'synthetic-object' };
const target = { accountId: 'synthetic-account', scriptName: 'synthetic-worker' };
const deployment = { id: 'deployment-1', versions: [{ version_id: 'worker-1', percentage: 100 }] };
const settings = { provider: { ...target, releaseBaseline: pointer, expectedDeployment: deployment } };
const registration = {
  liveUpdate: state.update, releaseBaseline: pointer, registeredAt: recoveryRecord.verifiedAt,
  dataRecoveryPointUnchanged: true, databaseExportPerformed: false, newSnapshotCount: 0,
};
const metadata = {
  liveUpdate: state.update, implementationCommit: state.sourceCommit, expectedDeployment: deployment, databaseExportPerformed: false,
};
const settingsPath = 'cloud-settings.json';
const metadataPath = `${pointer.id}/release-metadata.json`;
const registrationPath = `${pointer.id}/handover-receipt.json`;

function write(base, path, value) {
  const file = join(base, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value));
}

const verify = (active = deployment, worker = target) =>
  verifyProductionBaseline(workspace, worker, async (account, name, token) => {
    assert.deepEqual({ accountId: account, scriptName: name }, target);
    assert.equal(token, 'synthetic-read-only');
    return [active];
  });

try {
  state.applicationSnapshot = snapshot;
  state.recoveryProcess = {
    sourceOnlyHandoverPending: false, hostedValidationPending: false, hostedValidationPassed: true,
    sourceBaselineUpdate: state.update, sourceBaselineVerifiedAt: verifiedAt,
    metadataOnlyHandoverVerified: true, metadataValidationPassed: true,
    [`${label}SourceOnlyHandover`]: {
      registrationPending: false, metadataOnly: true, databaseExport: false, newDataSnapshots: 0, evidence: recoveryPath,
    },
  };
  write(workspace, 'LIVE_RELEASE.json', state);
  write(workspace, state.evidence, readFileSync(join(root, state.evidence), 'utf8'));
  if (state.deploymentRefresh) {
    const previous = state.deploymentRefresh.previousEvidence;
    write(workspace, previous, readFileSync(join(root, previous), 'utf8'));
  }
  write(workspace, recoveryPath, recoveryRecord);
  write(workspace, stateViewPath, 'stale\n');
  for (const path of handoffs) write(workspace, path, '<!-- release-state:start -->\nstale\n<!-- release-state:end -->\n');
  verifyOrRefresh(workspace, true);
  write(workspace, `${snapshot}/artifacts/${artifact}/handover-verification.private.json`, {
    deployment, deploymentVerified: true, revision: state.sourceCommit,
  });
  write(privateRoot, settingsPath, settings);
  write(privateRoot, metadataPath, metadata);
  write(privateRoot, registrationPath, registration);
  write(privateRoot, 'cloudflare-read-token.txt', 'synthetic-read-only');
  write(privateRoot, 'run.lock', '');
  assert.deepEqual(await verify(), { update: state.update });

  const pending = structuredClone(state);
  const recovery = pending.recoveryProcess;
  Object.assign(recovery, { sourceOnlyHandoverPending: true, hostedValidationPending: true, hostedValidationPassed: false });
  recovery[`${label}SourceOnlyHandover`].registrationPending = true;
  write(workspace, 'LIVE_RELEASE.json', pending);
  verifyOrRefresh(workspace, true);
  await assert.rejects(verify(), /needs a verified source-only handoff/);
  write(workspace, 'LIVE_RELEASE.json', state);
  await assert.rejects(verify(), /generated views differ/);
  verifyOrRefresh(workspace, true);

  write(workspace, recoveryPath, { ...recoveryRecord, sourceCommit: 'a'.repeat(40) });
  await assert.rejects(verify(), /does not match the live release/);
  write(workspace, recoveryPath, { ...recoveryRecord, hostedValidateOnlyConfirmed: false });
  await assert.rejects(verify(), /hosted validation must have passed/);
  rmSync(join(workspace, recoveryPath));
  await assert.rejects(verify(), { code: 'ENOENT' });
  write(workspace, recoveryPath, recoveryRecord);
  write(privateRoot, registrationPath, { ...registration, liveUpdate: state.update - 1 });
  await assert.rejects(verify(), /Private recovery registration does not match/);
  write(privateRoot, registrationPath, registration);
  write(privateRoot, metadataPath, { ...metadata, expectedDeployment: { ...deployment, id: 'old' } });
  await assert.rejects(verify(), /different Worker version/);
  write(privateRoot, metadataPath, metadata);
  await assert.rejects(verify({ ...deployment, id: 'new' }), /active Worker changed/);
  await assert.rejects(verify(deployment, { ...target, scriptName: 'different-worker' }), /Pulumi target does not match/);

  const exported = structuredClone(state);
  exported.recoveryProcess = {
    matchingCurrentReleaseBaseline: true, sourceBaselineUpdate: state.update,
    sourceBaselineVerifiedAt: verifiedAt, hostedValidationPassed: true, hostedValidationPending: false,
    releaseMetadataHandover: {
      update: state.update, dataExportPerformed: true, newDataSnapshots: 1,
      matchingPreparedSourceCommit: state.sourceCommit, registered: true, hostedValidationPassed: true,
      independentDownloadDecryptionVerified: true, fullReconstructionVerified: true, evidence: recoveryPath,
    },
  };
  const snapshotReceipt = {
    id: 'schema-release-fixture', snapshotObject: 'synthetic-snapshot',
    liveUpdate: state.update, createdAt: state.verifiedAt, verified: true,
  };
  const exportRecord = {
    update: state.update, sourceCommit: state.sourceCommit, verifiedAt, newDataSnapshots: 1,
    databaseExportPerformed: true, hostedValidationPassed: true, hostedValidateOnlyConfirmed: true,
    independentDownloadDecryptionVerified: true, fullReconstructionVerified: true,
    preMigrationSnapshotPreserved: true, postMigrationSnapshotAt: snapshotReceipt.createdAt,
  };
  const exportSettings = { provider: {
    ...target, expectedDeployment: deployment,
    baseline: { snapshotId: snapshotReceipt.id, snapshotObject: snapshotReceipt.snapshotObject,
      implementationCommit: state.sourceCommit },
  } };
  write(workspace, 'LIVE_RELEASE.json', exported);
  verifyOrRefresh(workspace, true);
  write(workspace, recoveryPath, exportRecord);
  write(workspace, `${snapshot}/artifacts/${artifact}/post-migration-recovery.private.json`, {
    update: state.update, sourceCommit: state.sourceCommit, registeredAt: verifiedAt,
    snapshot: snapshotReceipt, newDataSnapshots: 1, databaseExportPerformed: true,
    preMigrationBackupPreserved: true, sourceBuildVerified: true, fullReconstructionVerified: true,
  });
  write(privateRoot, settingsPath, exportSettings);
  const index = { cloudBaseline: snapshotReceipt, snapshots: [snapshotReceipt] };
  write(privateRoot, 'index.json', index);
  assert.deepEqual(await verify(), { update: state.update });

  if (state.update === 281) {
    const media = { ...exportRecord, migrations: [], preMigrationSnapshotPreserved: undefined,
      postMigrationSnapshotAt: undefined, mediaSnapshotAt: snapshotReceipt.createdAt,
      exportCapturedAt: state.verifiedAt, studioPackVerified: true, exportedBeforeDeployment: true,
      preDeploymentSnapshotPreserved: true, priorDataSnapshotPreserved: true, mediaSnapshotDerivedFromThatExport: true };
    const mediaPath = `${snapshot}/artifacts/${artifact}/media-recovery.private.json`;
    const registration = { ...media, kind: 'update281-media-recovery', registeredAt: verifiedAt,
      preDeploymentBackupPreserved: true, sourceBuildVerified: true, snapshot: snapshotReceipt };
    write(workspace, recoveryPath, media);
    write(workspace, mediaPath, registration);
    await assert.rejects(verify(), /Missing prior media/);
    write(privateRoot, 'index.json', {...index, snapshots:[snapshotReceipt,{...snapshotReceipt,id:'prior'}]});
    assert.deepEqual(await verify(), {update:state.update});
    write(workspace, mediaPath, {...registration, exportCapturedAt:verifiedAt});
    await assert.rejects(verify(), /Private data-export/);
    write(workspace, mediaPath, registration);
    write(workspace, recoveryPath, {...media,studioPackVerified:false});
    await assert.rejects(verify(), /Invalid media recovery/);
    write(privateRoot, 'index.json', index);
    write(workspace, recoveryPath, exportRecord);
  }

  const preparedSnapshot = { ...snapshotReceipt, createdAt: '2026-01-01T00:00:00Z' };
  const preparedRecord = {
    ...exportRecord, postMigrationSnapshotAt: undefined, preMigrationSnapshotPreserved: undefined,
    preparedBeforeDeployment: true, priorRecoveryPointsPreserved: true,
    capturedSourceCommit: state.baselineCommit, preparedSnapshotAt: preparedSnapshot.createdAt,
  };
  const preparedRegistration = {
    update: state.update, sourceCommit: state.sourceCommit, registeredAt: verifiedAt,
    snapshot: preparedSnapshot, newDataSnapshots: 1, databaseExportPerformed: true,
    sourceBuildVerified: true, fullReconstructionVerified: true, preparedBeforeDeployment: true,
    schemaUnchanged: true, priorRecoveryPointsPreserved: true, capturedSourceCommit: state.baselineCommit,
  };
  const preparedPath = `${snapshot}/artifacts/${artifact}/prepared-recovery.private.json`;
  write(workspace, recoveryPath, preparedRecord);
  write(workspace, preparedPath, preparedRegistration);
  write(privateRoot, 'index.json', { cloudBaseline: preparedSnapshot, snapshots: [preparedSnapshot] });
  assert.deepEqual(await verify(), { update: state.update });
  write(workspace, preparedPath, { ...preparedRegistration, schemaUnchanged: false });
  await assert.rejects(verify(), /Private data-export recovery registration does not match/);
  write(workspace, preparedPath, { ...preparedRegistration, capturedSourceCommit: 'a'.repeat(40) });
  await assert.rejects(verify(), /Private data-export recovery registration does not match/);

  const captureSource = 'a'.repeat(40);
  const previousUpdate = state.update - 1;
  const interveningPath = `docs/releases/update${previousUpdate}-version-page-fixes-verification.json`;
  const fingerprints = Object.fromEntries(['databaseSchema', 'migrations', 'media', 'recoveryModule'].map(key => [key, 'a'.repeat(64)]));
  const bridge = { slug: 'version-page-fixes', activatedAt: '2026-01-02T00:00:00Z', captured: fingerprints, current: fingerprints };
  const originalDeployment = { deploymentVerified: true, update: previousUpdate, revision: captureSource, at: '2025-12-31T00:00:00Z' };
  const interveningDeployment = {
    deploymentVerified: true, update: previousUpdate, revision: state.baselineCommit,
    verifiedPreviousSourceCommit: captureSource, migrations: [], existingBindingsUnchanged: true,
    nonAppResourcesUnchanged: true, at: '2026-01-02T00:01:00Z',
  };
  const linkedRegistration = { ...preparedRegistration, capturedSourceCommit: captureSource, interveningSourceRefresh: bridge };
  write(workspace, `docs/releases/update${previousUpdate}-verification.json`, { deploymentVerification: originalDeployment });
  write(workspace, interveningPath, { deploymentVerification: interveningDeployment });
  write(workspace, recoveryPath, { ...preparedRecord, capturedSourceCommit: captureSource, interveningDeploymentEvidence: interveningPath });
  write(workspace, preparedPath, linkedRegistration);
  assert.deepEqual(await verify(), { update: state.update });
  write(workspace, preparedPath, { ...linkedRegistration, interveningSourceRefresh: { ...bridge, current: { ...fingerprints, databaseSchema: 'b'.repeat(64) } } });
  await assert.rejects(verify(), /Private data-export recovery registration does not match/);
  write(workspace, preparedPath, { ...linkedRegistration, interveningSourceRefresh: { ...bridge, activatedAt: '2025-12-31T23:59:59Z' } });
  await assert.rejects(verify(), /Private data-export recovery registration does not match/);
  write(workspace, preparedPath, linkedRegistration);
  write(workspace, interveningPath, { deploymentVerification: { ...interveningDeployment, migrations: ['unchecked.sql'] } });
  await assert.rejects(verify(), /Private data-export recovery registration does not match/);

  const intermediateSource = 'c'.repeat(40);
  const secondPath = `docs/releases/update${previousUpdate}-mobile-compare-help-verification.json`;
  write(workspace, interveningPath, { deploymentVerification: { ...interveningDeployment, revision: intermediateSource } });
  const mobileHelp = { ...interveningDeployment, verifiedPreviousSourceCommit: intermediateSource, at: '2026-01-03T00:01:00Z' };
  write(workspace, secondPath, { deploymentVerification: mobileHelp });
  const secondRefresh = { slug: 'mobile-compare-help', activatedAt: '2026-01-03T00:00:00Z', current: fingerprints };
  const chain = { captured: fingerprints, chain: [bridge, secondRefresh] };
  write(workspace, recoveryPath, { ...preparedRecord, capturedSourceCommit: captureSource, interveningDeploymentEvidence: secondPath });
  write(workspace, preparedPath, { ...linkedRegistration, interveningSourceRefresh: chain });
  assert.deepEqual(await verify(), { update: state.update });
  write(workspace, secondPath, { deploymentVerification: { ...mobileHelp, verifiedPreviousSourceCommit: captureSource } });
  await assert.rejects(verify(), /Private data-export recovery registration does not match/);
  write(workspace, secondPath, { deploymentVerification: mobileHelp });
  write(workspace, preparedPath, { ...linkedRegistration, interveningSourceRefresh: { ...chain, chain: [secondRefresh, bridge] } });
  await assert.rejects(verify(), /Private data-export recovery registration does not match/);

  write(workspace, recoveryPath, exportRecord);

  write(privateRoot, 'index.json', { ...index, snapshots: [] });
  await assert.rejects(verify(), /differs from the recovery index/);
  write(privateRoot, 'index.json', index);
  write(workspace, recoveryPath, { ...exportRecord, hostedValidateOnlyConfirmed: false });
  await assert.rejects(verify(), /hosted validation must have passed/);
  write(workspace, recoveryPath, exportRecord);
  write(privateRoot, settingsPath, { provider: { ...exportSettings.provider, baseline: { ...exportSettings.provider.baseline, snapshotId: 'stale' } } });
  await assert.rejects(verify(), /Private data-export recovery registration does not match/);
  exported.recoveryProcess.releaseMetadataHandover.registered = false;
  write(workspace, 'LIVE_RELEASE.json', exported);
  verifyOrRefresh(workspace, true);
  await assert.rejects(verify(), /needs a verified data-export handoff/);
  write(privateRoot, settingsPath, settings);

  const refreshed = structuredClone(state);
  const slug = artifact === 'version-link-refresh' ? 'subsequent-refresh' : 'version-link-refresh';
  const refreshedRecovery = `docs/releases/${label}-${slug}-recovery-verification.json`;
  const revision = 'f'.repeat(40);
  refreshed.baselineCommit = state.sourceCommit;
  refreshed.sourceCommit = revision;
  refreshed.gitSource = { ...refreshed.gitSource, implementationCommit: revision, pushed: false };
  delete refreshed.gitSource.publishedSourceCommit;
  refreshed.deploymentRefresh = { slug, previousEvidence: state.evidence };
  refreshed.evidence = `docs/releases/${label}-${slug}-verification.json`;
  const deploymentRecord = JSON.parse(readFileSync(join(workspace, state.evidence)));
  deploymentRecord.sourceCommit = deploymentRecord.deploymentVerification.revision =
    deploymentRecord.candidateVerification.sourceRevision = revision;
  write(workspace, refreshed.evidence, deploymentRecord);
  write(workspace, 'LIVE_RELEASE.json', refreshed);
  verifyOrRefresh(workspace, true);
  await assert.rejects(verify(), /must reference the matching recovery receipt/);
  refreshed.recoveryProcess[`${label}SourceOnlyHandover`].evidence = refreshedRecovery;
  write(workspace, 'LIVE_RELEASE.json', refreshed);
  write(workspace, refreshedRecovery, { ...recoveryRecord, sourceCommit: revision });
  write(workspace, `${snapshot}/artifacts/${slug}/handover-verification.private.json`, {
    deployment, deploymentVerified: true, revision,
  });
  write(privateRoot, metadataPath, { ...metadata, implementationCommit: revision });
  assert.deepEqual(await verify(), { update: state.update });

  const bin = join(directory, 'bin');
  const output = join(directory, 'apply.log');
  const plan = join(directory, 'reviewed-plan');
  write(directory, 'reviewed-plan', 'synthetic plan');
  write(bin, 'node', `#!/usr/bin/env bash
if [[ "$1" == "-e" ]]; then exec "${process.execPath}" "$@"; fi
[[ "$1" == */production-release-preflight.mjs && "$2" == "$FIXTURE_WORKSPACE" &&
   "$3" == "synthetic-account" && "$4" == "synthetic-worker" ]] || exit 11
flock -n -x "$FIXTURE_LOCK" true && exit 12
exit "$FIXTURE_PREFLIGHT_EXIT"
`);
  write(bin, 'pulumi', `#!/usr/bin/env bash
case "$1 $2" in
  'config get') echo synthetic-account ;;
  'config --stack') echo '{"project:scriptName":{"value":"synthetic-worker"}}' ;;
  'up --stack')
    [[ "$DEPLOY_OWNER_WORKSPACE" == "$FIXTURE_WORKSPACE" && "$*" == *"$FIXTURE_PLAN"* ]] || exit 13
    flock -n -x "$FIXTURE_LOCK" true && exit 14
    [[ "$DEPLOY_REVIEWED_PLAN" == "$FIXTURE_PLAN" ]] || exit 16
    printf 'applied\n' >> "$FIXTURE_OUTPUT" ;;
  *) exit 15 ;;
esac
`);
  for (const name of ['node', 'pulumi']) chmodSync(join(bin, name), 0o755);
  const wrapper = join(root, 'scripts/deploy-reviewed.sh');
  const env = {
    ...process.env, PATH: `${bin}:${process.env.PATH}`, FIXTURE_LOCK: lock, FIXTURE_WORKSPACE: workspace,
    FIXTURE_PLAN: plan, FIXTURE_OUTPUT: output,
  };
  const run = (command, args, code) =>
    spawnSync(command, args, { env: { ...env, FIXTURE_PREFLIGHT_EXIT: String(code) }, encoding: 'utf8' });
  assert.equal(run('bash', [wrapper, workspace, plan], 1).status, 1);
  assert.throws(() => readFileSync(output), { code: 'ENOENT' });
  const busy = run('flock', ['-x', lock, 'bash', wrapper, workspace, plan], 0);
  assert.equal(busy.status, 1);
  assert.match(busy.stderr, /operation holds the lock/);
  assert.throws(() => readFileSync(output), { code: 'ENOENT' });
  const failedCheck = run('bash', [wrapper, '--check', workspace], 1);
  assert.equal(failedCheck.status, 1, failedCheck.stderr);
  const passedCheck = run('bash', [wrapper, '--check', workspace], 0);
  assert.equal(passedCheck.status, 0, passedCheck.stderr);
  assert.throws(() => readFileSync(output), { code: 'ENOENT' });
  const planCheck = run('bash', [wrapper, '--check', workspace, plan], 0);
  assert.equal(planCheck.status, 0, planCheck.stderr);
  assert.throws(() => readFileSync(output), { code: 'ENOENT' });
  const ready = run('bash', [wrapper, workspace, plan], 0);
  assert.equal(ready.status, 0, ready.stderr);
  assert.equal(readFileSync(output, 'utf8'), 'applied\n');

  const previousCommit = 'edab759cfdea525ff2c9bf51ed87fb3046c30e66';
  const previousAt = '2026-11-20T03:00:00Z';
  const migratedAt = '2026-11-20T04:06:25.479113+00:00';
  const deployedAt = '2026-11-20T04:07:11Z';
  const bookmarkAt = '2026-11-20T04:08:00Z';
  const approvedAt = '2026-11-20T04:10:00Z';
  const expiresAt = '2026-11-21T04:08:00Z';
  const approvedBookmark = '00000003-00000001-00000000-' + 'a'.repeat(32);
  const active197 = { id: 'deployment-197', versions: [{ version_id: 'worker-197', percentage: 100 }] };
  const update197 = {
    ...state, update: 197, sourceCommit: update197Source, baselineCommit: previousCommit,
    verifiedAt: deployedAt, evidence: 'docs/releases/update197-verification.json',
    gitSource: { ...state.gitSource, implementationCommit: update197Source, pushed: false, publicationAuthorized: false },
    recoveryProcess: {
      schemaRecoveryDeferred: true, previousSchemaUpdate: 196, newDataExport: false,
      matchingCurrentReleaseBaseline: false, sourceOnlyHandoverPending: false, nextScheduledRunMayRefuseBaselineMismatch: true,
    },
  };
  // Releases before update282 ran with the 5000 ms CPU limit.
  update197.cpuLimitMs = 5000;
  delete update197.deploymentRefresh;
  delete update197.gitSource.publishedSourceCommit;
  const migration = '0046_companion_library.sql';
  const sql = 'CREATE TABLE companion_library_grants (challenge TEXT PRIMARY KEY)';
  const sha = value => createHash('sha256').update(value).digest('hex');
  const definitions = [{ type: 'table', name: 'companion_library_grants', tbl_name: 'companion_library_grants', sql }];
  const schemaProof = {
    migration, appliedAt: migratedAt, migrationSha256: sha(sql), definitions,
    existingPreMigrationRecoveryVerified: true, newDataExport: false,
  };
  const update197Receipt = {
    ...deploymentRecord, update: 197, sourceCommit: update197Source,
    deploymentVerification: {
      ...deploymentRecord.deploymentVerification, update: 197, at: deployedAt, revision: update197Source, cpuMs: 5000, migrations: [migration],
    },
    candidateVerification: { ...deploymentRecord.candidateVerification, sourceRevision: update197Source },
  };
  write(workspace, 'LIVE_RELEASE.json', update197);
  write(workspace, update197.evidence, update197Receipt);
  write(workspace, 'docs/releases/update196-verification.json', {
    deploymentVerification: { update: 196, revision: previousCommit, at: previousAt, deploymentVerified: true },
  });
  write(workspace, 'docs/releases/update196-recovery-verification.json', {
    ...recoveryRecord, update: 196, sourceCommit: previousCommit, verifiedAt: '2026-11-20T03:30:00Z',
  });
  write(workspace, snapshot + '/site/drizzle/' + migration, sql);
  write(workspace, snapshot + '/artifacts/update197/migrated-schema.private.json', schemaProof);
  write(workspace, snapshot + '/artifacts/update197/handover-verification.private.json', {
    deploymentVerified: true, revision: update197Source, deployment: active197, migrations: [migration],
  });
  write(privateRoot, settingsPath, { provider: { ...settings.provider, databaseId: 'synthetic-db' } });
  write(privateRoot, registrationPath, { ...registration, liveUpdate: 196, registeredAt: '2026-11-20T03:20:00Z' });
  write(privateRoot, metadataPath, { ...metadata, liveUpdate: 196, implementationCommit: previousCommit });
  verifyOrRefresh(workspace, true);
  const preparedPlan = {
    resourcePlans: {
      'urn:pulumi::staging::test::cloudflare:index/workersScript:WorkersScript::target-shootout-worker': {
        steps: ['update'],
        state: { ...target, assets: { config: { runWorkerFirst: ['/*'] } } },
        goal: {
          type: 'cloudflare:index/workersScript:WorkersScript',
          inputDiff: { updates: { files: {}, assets: {
            directory: join(workspace, 'dist/client'), config: { runWorkerFirst: ['/*'] },
          } } },
        },
      },
      database: { steps: ['same'] },
    },
  };
  const planPath = join(directory, 'time-travel-plan');
  const candidateCommit = 'e'.repeat(40);
  const approval = {
    kind: 'update197-d1-time-travel-v1', sourceCommit: update197Source, candidateCommit,
    ...target, databaseId: 'synthetic-db', deploymentId: active197.id,
    planSha256: sha(JSON.stringify(preparedPlan)), schemaReceiptSha256: sha(JSON.stringify(schemaProof)),
    bookmark: approvedBookmark, bookmarkAt, approvedAt, expiresAt,
  };
  write(directory, 'time-travel-plan', preparedPlan);
  chmodSync(planPath, 0o600);
  const approvalPath = 'update197-time-travel-approval.json';
  const setApproval = value => {
    write(privateRoot, approvalPath, value);
    chmodSync(join(privateRoot, approvalPath), 0o600);
  };
  const bookmarks = new Map([
    [previousAt, '00000001-00000001-00000000-' + 'a'.repeat(32)],
    [deployedAt, '00000002-00000001-00000000-' + 'a'.repeat(32)],
    [bookmarkAt, approvedBookmark],
  ]);
  const observedCalls = [];
  const resource = 'https://api.cloudflare.com/client/v4/accounts/synthetic-account';
  const bookmarkUrl = resource + '/d1/database/synthetic-db/time_travel/bookmark';
  let databaseId = 'synthetic-db';
  let currentDefinitions = definitions;
  let checkedGuideAssets = false;
  const options = {
    build: { update: 198, basedOn: 197, preview: 0 }, candidateRoot: workspace, buildRoot: workspace, planPath,
    now: () => Date.parse(approvedAt) + 30_000,
    getCandidate: () => ({ commit: candidateCommit, status: '', changes: ['site/lib/release-history.ts'] }),
    checkGuideAssets(directory) {
      assert.equal(directory, join(workspace, 'dist/client'));
      checkedGuideAssets = true;
    },
    async fetchCloudflare(url, request) {
      observedCalls.push(url);
      assert.equal(request.headers.Authorization, 'Bearer synthetic-read-only');
      let result;
      if (url === resource + '/workers/scripts/synthetic-worker/settings') {
        assert.equal(request.method, undefined);
        result = { bindings: [{ name: 'DB', type: 'd1', database_id: databaseId }] };
      } else if (url === resource + '/d1/database/synthetic-db/query') {
        assert.equal(request.method, 'POST');
        assert.match(JSON.parse(request.body).sql, /^SELECT type,name,tbl_name,sql FROM sqlite_master /);
        result = [{ success: true, meta: { changed_db: false, rows_written: 0 }, results: currentDefinitions }];
      } else {
        assert.equal(url.split('?')[0], bookmarkUrl);
        assert.equal(request.method, undefined);
        result = { bookmark: bookmarks.get(new URL(url).searchParams.get('timestamp')) };
      }
      return { ok: true, json: async () => ({ success: true, result }) };
    },
  };
  const verify197 = (overrides = {}, active = active197) => verifyProductionBaseline(workspace, target,
    async () => [active], { ...options, ...overrides });
  await assert.rejects(verify197({ planPath: '' }), /needs a verified schema-deferred handoff/);
  await assert.rejects(verify197(), { code: 'ENOENT' });
  setApproval(approval);
  await assert.rejects(verify197({ build: { ...options.build, preview: 1 } }), /limited to the update197/);
  await assert.rejects(verify197({ now: () => Date.parse(expiresAt) }), /expired/);
  setApproval({ ...approval, planSha256: 'f'.repeat(64) });
  await assert.rejects(verify197(), /approval does not match/);
  setApproval(approval);
  chmodSync(join(privateRoot, approvalPath), 0o644);
  await assert.rejects(verify197(), /owner-only/);
  setApproval(approval);
  await assert.rejects(verify197({
    getCandidate: () => ({ commit: candidateCommit, status: '', changes: ['site/lib/release-history.ts', 'public/guide.pdf'] }),
  }), /only the reviewed Version links/);
  const dangerousPlan = structuredClone(preparedPlan);
  dangerousPlan.resourcePlans.database.steps = ['update'];
  write(directory, 'time-travel-plan', dangerousPlan);
  setApproval({ ...approval, planSha256: sha(JSON.stringify(dangerousPlan)) });
  await assert.rejects(verify197(), /update only the application Worker/);
  write(directory, 'time-travel-plan', preparedPlan);
  setApproval(approval);
  assert.deepEqual(await verify197(), { update: 197, timeTravel: true });
  assert.equal(observedCalls.length, 5);
  assert.equal(checkedGuideAssets, true);
  databaseId = 'foreign-db';
  await assert.rejects(verify197(), /live Worker database binding changed/);
  databaseId = 'synthetic-db';
  currentDefinitions = [];
  await assert.rejects(verify197(), /live D1 schema differs/);
  currentDefinitions = definitions;
  bookmarks.set(bookmarkAt, undefined);
  await assert.rejects(verify197(), /did not confirm the approved post-migration bookmark/);
  bookmarks.set(bookmarkAt, approvedBookmark);
  await assert.rejects(verify197({}, { ...active197, id: 'deployment-198' }), /active Worker changed/);
  const carried = {
    ...update197, update: 198, baselineCommit: update197Source,
    recoveryProcess: { ...update197.recoveryProcess, timeTravelRolloutFrom: 197 },
  };
  assert.deepEqual(recoveryState(carried), { kind: 'schema-deferred', pending: true });
  assert.throws(() => recoveryState({ ...carried, baselineCommit: previousCommit }), /lacks prior coverage/);
  carried.evidence = 'docs/releases/update198-verification.json';
  const carriedReceipt = {
    ...update197Receipt, update: 198,
    deploymentVerification: { ...update197Receipt.deploymentVerification, update: 198, migrations: [], timeTravelRecoveryUsed: true },
  };
  write(workspace, 'LIVE_RELEASE.json', carried);
  write(workspace, carried.evidence, carriedReceipt);
  verifyOrRefresh(workspace, true);
  await assert.rejects(verify197(), /update198 needs a verified schema-deferred handoff/);

  console.log('Verified matching release evidence, missing or stale proof rejection, and locked rollout ordering.');
} finally {
  rmSync(directory, { recursive: true, force: true });
}
