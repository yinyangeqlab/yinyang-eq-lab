#!/usr/bin/env node
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { posix, resolve } from 'node:path';
import { releaseRecordPath, releaseRecordRelativePath } from './project-paths.mjs';
import { update197Source } from './recovery/update197-time-travel.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const sharedHandoffs = ['docs/HANDOFF.md', 'docs/REBUILD.md', 'docs/RECOVERY.md'];
export const stateViewPath = 'docs/deployment/LIVE_STATE.md';
export const handoffs = ['docs/deployment/HOSTING_HANDOFF.md', ...sharedHandoffs];
const legacyStateViewPath = 'LIVE_STATE.md';
const legacyHandoffs = ['HANDOFF.md', 'HOSTING_HANDOFF.md', ...sharedHandoffs];
const start = '<!-- release-state:start -->', end = '<!-- release-state:end -->';
const check = (condition, message) => assert.ok(condition, `Release state: ${message}`);
const boolean = (value, name) => check(typeof value === 'boolean', `${name} must be boolean`);
const hash = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
const relativeLink = (from, to) => posix.relative(posix.dirname(from), to);

// Interpret explicit public recovery records without rewriting historical shapes
// or inferring completion from an older release's successful flags.
export function recoveryState(state) {
  const recovery = state.recoveryProcess;
  check(recovery && typeof recovery === 'object', 'recoveryProcess is required');
  const handover = recovery[`update${state.update}SourceOnlyHandover`];
  if (recovery.schemaRecoveryDeferred === true) {
    check(recovery.matchingCurrentReleaseBaseline === false && recovery.sourceOnlyHandoverPending === false && !handover && !recovery.releaseMetadataHandover, 'deferred schema recovery conflicts with registered recovery evidence');
    const carriedForward = recovery.timeTravelRolloutFrom === 197 && state.update === 198 &&
      state.baselineCommit === update197Source && recovery.previousSchemaUpdate === 196;
    const initialGap = recovery.timeTravelRolloutFrom === undefined && recovery.previousSchemaUpdate === state.update - 1;
    check((initialGap || carriedForward) && recovery.newDataExport === false &&
      recovery.nextScheduledRunMayRefuseBaselineMismatch === true, 'schema recovery gap lacks prior coverage');
    return { kind: 'schema-deferred', pending: true };
  }
  const exported = recovery.releaseMetadataHandover;
  if (exported?.update === state.update && exported.dataExportPerformed === true) {
    check(!handover, 'conflicting current source-only and data-export recovery records');
    check(exported.matchingPreparedSourceCommit === state.sourceCommit, 'data-export recovery source differs');
    check(Number.isSafeInteger(exported.newDataSnapshots) && exported.newDataSnapshots > 0, 'data-export recovery needs a recorded snapshot count');
    boolean(exported.registered, 'data-export recovery registered');
    boolean(exported.hostedValidationPassed, 'data-export hostedValidationPassed');
    if (exported.registered) {
      check(recovery.sourceOnlyHandoverPending !== true, 'completed data-export recovery conflicts with pending source-only recovery');
      check(exported.hostedValidationPassed === true && exported.independentDownloadDecryptionVerified === true && exported.fullReconstructionVerified === true, 'completed data-export recovery lacks verification');
    }
    return { kind: 'data-export', pending: !exported.registered };
  }
  boolean(recovery.sourceOnlyHandoverPending, 'sourceOnlyHandoverPending');
  check(handover && typeof handover === 'object', 'current source-only recovery record is missing');
  // Observed records use databaseExport (130/131), dataExport (129), or
  // newDataExport (127). Every supplied alias must agree; none may imply export.
  const exports = ['databaseExport', 'dataExport', 'newDataExport'].filter(key => key in handover);
  check(exports.length > 0 && exports.every(key => handover[key] === false), 'source-only handover has missing/conflicting export evidence');
  if ('metadataOnly' in handover) check(handover.metadataOnly === true, 'source-only handover must be metadata only');
  if ('newDataSnapshots' in handover) check(handover.newDataSnapshots === 0, 'source-only handover must not create data snapshots');
  if ('registrationPending' in handover) {
    boolean(handover.registrationPending, 'registrationPending');
    check(handover.registrationPending === recovery.sourceOnlyHandoverPending, 'current recovery handover disagrees with pending flag');
    check(handover.metadataOnly === true, 'explicit handover requires metadataOnly');
  } else {
    // The completed update127 shape does not include registrationPending.
    check(recovery.sourceOnlyHandoverPending === false && handover.verified === true && handover.independentReconstructionPassed === true && handover.hostedValidationPassed === true && handover.dataSnapshotsAndTimestampsUnchanged === true && handover.newDataExport === false && handover.newDataSnapshots === 0, 'unrecognized legacy recovery record');
  }
  if (!recovery.sourceOnlyHandoverPending) {
    check(recovery.sourceBaselineUpdate === state.update, 'completed recovery baseline differs from this update');
    check(recovery.metadataOnlyHandoverVerified === true && recovery.metadataValidationPassed === true && recovery.hostedValidationPending === false && recovery.hostedValidationPassed === true, 'completed recovery lacks metadata/hosted verification');
  }
  return { kind: 'source-only', pending: recovery.sourceOnlyHandoverPending };
}

function checkEvidencePath(state) {
  const update = `docs/releases/update${state.update}`;
  const original = `${update}-verification.json`;
  if (state.deploymentRefresh === undefined) {
    check(state.evidence === original, 'evidence path must identify this update');
    return;
  }
  const slug = state.deploymentRefresh.slug;
  check(typeof slug === 'string' && /^[a-z]+(?:-[a-z]+)*$/.test(slug), 'invalid deployment refresh name');
  check(state.evidence === `${update}-${slug}-verification.json`, 'evidence path must identify this deployment refresh');
  const prior = state.deploymentRefresh.previousEvidence;
  const priorSlug = typeof prior === 'string' && prior.startsWith(`${update}-`) && prior.endsWith('-verification.json')
    && prior.slice(update.length + 1, -'-verification.json'.length);
  check(prior !== state.evidence && (prior === original || (typeof priorSlug === 'string' && /^[a-z]+(?:-[a-z]+)*$/.test(priorSlug))),
    'refresh must preserve the previous deployment receipt');
}

// Validate the selected current contract. Historical nested records remain intact.
export function validateRelease(state, receipt) {
  check(Number.isSafeInteger(state.update) && state.update > 0, 'update must be a positive integer');
  check(hash(state.sourceCommit), 'sourceCommit must be a full Git SHA');
  checkEvidencePath(state);
  check(typeof state.verifiedAt === 'string' && Number.isFinite(Date.parse(state.verifiedAt)), 'verifiedAt must be a date');
  check(state.gitSource?.implementationCommit === state.sourceCommit, 'gitSource revision differs');
  check(state.gitSource?.branch === state.sourceBranch, 'gitSource branch differs');
  check(state.gitSource?.githubLogin === 'yinyangeqlab' && state.gitSource?.authorAndCommitterVerified === true, 'lab identity evidence is missing');
  for (const field of ['pushed', 'publicationAuthorized']) boolean(state.gitSource[field], `gitSource.${field}`);
  check(!state.gitSource.pushed || state.gitSource.publicationAuthorized, 'published source lacks publication authorization');
  if (state.gitSource.publishedSourceCommit !== undefined) {
    check(state.gitSource.pushed && hash(state.gitSource.publishedSourceCommit), 'published source counterpart is invalid');
  }
  const deployment = receipt.deploymentVerification;
  check(receipt.update === state.update && deployment?.update === state.update, 'receipt update differs');
  check(receipt.sourceCommit === state.sourceCommit && deployment?.revision === state.sourceCommit, 'receipt source differs');
  check(receipt.candidateVerification?.sourceRevision === state.sourceCommit, 'candidate source differs');
  for (const field of ['regressionSuitesPassed', 'regressionSuitesFailed']) check(Number.isSafeInteger(receipt.candidateVerification[field]) && receipt.candidateVerification[field] >= 0, `candidate ${field} must be a non-negative integer`);
  for (const field of ['physicalAudioQualityVerified', 'expandedNativeMenuPixelsCertified']) if (receipt.browserVerification && field in receipt.browserVerification) boolean(receipt.browserVerification[field], `browserVerification.${field}`);
  check(deployment?.deploymentVerified === true, 'deployment is not verified');
  check(deployment.at === state.verifiedAt, 'verification timestamp differs');
  const expectedCpuMs = state.update >= 282 ? 2500 : 5000;
  check(state.cpuLimitMs === expectedCpuMs && deployment.cpuMs === expectedCpuMs && deployment.abuseBindings === 6 && deployment.publicWorkerUrls === false, 'required deployment protections differ');
  boolean(state.maintenanceFreeze?.active, 'maintenanceFreeze.active');
  boolean(state.ownerOnlyMaintenance?.enabled, 'ownerOnlyMaintenance.enabled');
  boolean(deployment.maintenanceDisabled, 'receipt maintenanceDisabled');
  boolean(deployment.ownerOnlyMaintenance, 'receipt ownerOnlyMaintenance');
  check(state.maintenanceFreeze.active === !deployment.maintenanceDisabled && state.ownerOnlyMaintenance.enabled === deployment.ownerOnlyMaintenance, 'maintenance state differs from receipt');
  const recovery = recoveryState(state);
  if (state.recoveryProcess.timeTravelRolloutFrom === 197) {
    check(recovery.kind === 'schema-deferred' && deployment.timeTravelRecoveryUsed === true &&
      Array.isArray(deployment.migrations) && deployment.migrations.length === 0,
    'Time Travel rollout evidence must record the continuing schema gap and an unchanged schema');
  }
  // Never rewrite a receipt to reconcile it with a later recovery closeout.
  // Current recovery state comes from the matching public recovery record.
  boolean(receipt.sourceOnlyRecoveryRegistrationPending ?? receipt.recoveryRegistrationPending, 'receipt recovery pending');
  return state;
}

export function renderState(state, receipt, outputPath = stateViewPath, recordPath = releaseRecordPath) {
  const recovery = recoveryState(state), pending = recovery.pending;
  const recoveryText = recovery.kind === 'schema-deferred'
    ? 'Existing encrypted recovery covers the previous schema. Matching recovery for this schema is pending and the scheduled runner refuses a mismatched baseline.'
    : recovery.kind === 'data-export'
    ? (pending ? 'Data export recorded; matching recovery registration pending' : 'Matching recovery registration recorded as verified, including a separately recorded data export')
    : (pending ? 'Matching source-only handover pending; do not claim this release has a registered recovery baseline' : 'Matching source-only metadata handover recorded as verified');
  const browser = receipt.browserVerification;
  const publication = state.gitSource.publishedSourceCommit
    ? `Reviewed source published as \`${state.gitSource.publishedSourceCommit}\``
    : state.gitSource.pushed ? 'Source recorded as pushed' : 'Source not pushed';
  const snapshotNote = recordPath === releaseRecordPath
    ? 'Owner snapshot checks use the owner\'s release record.'
    : 'Owner snapshot checks use that record in the owner root.';
  return `<!-- Generated by scripts/release-state.mjs; edit authoritative records, then refresh. -->
# Recorded live state

This view describes the recorded production release. It does not assert that this checkout, public main or a new build matches production.

| Field | Recorded value |
| --- | --- |
| Release | update${state.update} |
| Source | \`${state.sourceCommit}\` |
| Verified at | ${state.verifiedAt} |
| Deployment | Verified by the [deployment receipt](${relativeLink(outputPath, state.evidence)}) |
| Maintenance | Feature freeze ${state.maintenanceFreeze.active ? 'active' : 'off'}; owner-only maintenance ${state.ownerOnlyMaintenance.enabled ? 'on' : 'off'} |
| Publication | ${publication}; publication ${state.gitSource.publicationAuthorized ? 'authorized in this record' : 'not authorized in this record'} |
| Recovery | ${recoveryText} |

Source/build metadata registration is separate from a fresh data export. ${recovery.kind === 'data-export' ? 'The recorded export has its own capture time and coverage; registration does not make it a new live-data capture.' : 'Existing encrypted off-device backup data retains its original coverage and timestamp.'} Generating this view performs no recovery operation.

The immutable source/build and infrastructure paths remain in [LIVE_RELEASE.json](${relativeLink(outputPath, recordPath)}). ${snapshotNote} Private inputs are intentionally absent from public clones. Candidate source hashes live separately in [docs/rebuild-manifest.json](${relativeLink(outputPath, 'docs/rebuild-manifest.json')}).

The deployment receipt records ${receipt.candidateVerification.regressionSuitesPassed} regression suites passed and ${receipt.candidateVerification.regressionSuitesFailed} failed for its source; these are historical deployment results, not results for this working tree. Physical audio is ${browser?.physicalAudioQualityVerified === true ? 'recorded as verified' : 'not certified'}; native expanded-menu pixels are ${browser?.expandedNativeMenuPixelsCertified === true ? 'recorded as certified' : 'not certified'}. Read the receipt and review record for browser/device limits.

Start new work at [docs/HANDOFF.md](${relativeLink(outputPath, 'docs/HANDOFF.md')}) and [docs/ENGINEERING.md](${relativeLink(outputPath, 'docs/ENGINEERING.md')}). The [historical source inventory](${relativeLink(outputPath, 'docs/history/foundation-20261031/README.md')}) records earlier source inputs.
`;
}

export function replaceBlock(text, state, path, outputPath = stateViewPath) {
  check(text.split(start).length === 2 && text.split(end).length === 2, `${path}: exactly one generated block required`);
  const first = text.indexOf(start), last = text.indexOf(end);
  check(first < last, `${path}: reversed block markers`);
  const block = `${start}\nRecorded deployment: **update${state.update}**, source \`${state.sourceCommit}\`.\nCurrent maintenance, publication and recovery status: [LIVE_STATE.md](${relativeLink(path, outputPath)}).\n${end}`;
  return text.slice(0, first) + block + text.slice(last + end.length);
}

export function verifyOrRefresh(directory, write = false) {
  const recordPath = releaseRecordRelativePath(directory);
  const state = JSON.parse(readFileSync(resolve(directory, recordPath), 'utf8'));
  checkEvidencePath(state);
  if (state.deploymentRefresh) {
    const previous = JSON.parse(readFileSync(resolve(directory, state.deploymentRefresh.previousEvidence), 'utf8'));
    check(previous.update === state.update && previous.deploymentVerification?.deploymentVerified === true, 'previous deployment receipt is missing or unverified');
    check(previous.sourceCommit === state.baselineCommit, 'refresh baseline differs from the previous deployment');
  }
  const receipt = JSON.parse(readFileSync(resolve(directory, state.evidence), 'utf8'));
  validateRelease(state, receipt);
  // A release candidate can check an owner checkout that still has the previous layout.
  const relocated = existsSync(resolve(directory, stateViewPath)) || existsSync(resolve(directory, handoffs[0]));
  const legacy = existsSync(resolve(directory, legacyStateViewPath)) || legacyHandoffs.slice(0, 2).some(path => existsSync(resolve(directory, path)));
  check(!(relocated && legacy), 'both release-view layouts are present');
  const outputPath = legacy ? legacyStateViewPath : stateViewPath;
  const selectedHandoffs = legacy ? legacyHandoffs : handoffs;
  // Prepare every result before writing, so malformed handoff markers cause no partial refresh.
  const outputs = new Map([[outputPath, renderState(state, receipt, outputPath, recordPath)]]);
  for (const path of selectedHandoffs) {
    const text = readFileSync(resolve(directory, path), 'utf8');
    outputs.set(path, replaceBlock(text, state, path, outputPath));
  }
  const stale = [...outputs].filter(([path, text]) => readFileSync(resolve(directory, path), 'utf8') !== text);
  if (write) for (const [path, text] of stale) writeFileSync(resolve(directory, path), text);
  else check(stale.length === 0, `generated views differ: ${stale.map(([path]) => path).join(', ')}; review records, then run npm run release:refresh`);
  return { update: state.update, changed: stale.map(([path]) => path), viewCount: outputs.size };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    check(process.argv.slice(2).every(arg => arg === '--write') && process.argv.length <= 3, 'usage: node scripts/release-state.mjs [--write]');
    const result = verifyOrRefresh(root, process.argv.includes('--write'));
    console.log(`Release state update${result.update}: ${process.argv.includes('--write') ? `refreshed ${result.changed.length} views` : `receipt and all ${result.viewCount} views agree`}. No deployment/recovery operation.`);
    if (process.argv.includes('--write')) console.log('Next: review the generated diff, run npm run source:refresh (explicitly approve any new source paths), then npm run verify.');
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
