import { fitterCohort } from "@/lib/fitter-settings";
import { communityEstimate, type CommunityBlock } from "@/lib/community-estimator";
import { COMMUNITY_NOTICE_VERSION } from "@/lib/community-notice";
import { targetContextVersion } from "@/lib/target-context-version";
import { listeningPool } from "@/lib/music-catalog";
import { targetHeadphoneType } from "@/lib/target-type";
import { referenceRig, UNKNOWN_RIG } from "@/lib/reference-rig";
import { COMMUNITY_METHOD } from "@/lib/community-method";
import { parsePeriod, v2Report, type OmittedCatalog, type V2Catalog } from "@/lib/community-v2-analyses";
import { blockRecordingProblem, RECORDING_PROBLEMS, type FrozenRecording, type RecordingProblem } from "@/lib/community-eligibility";
type CatalogTargetRow = {
    id: string;
    name?: string;
    points: string;
    status: string;
    headphoneType?: string;
    measurement?: string;
    referenceSystem?: string;
    submissionKind?: string;
};
export type EligibleBlock = {
  subject: string;
  id: string;
  createdAt: number;
  trials: (CommunityBlock['trials'][number] & { ordinal: number; answeredAt: number | null; answeredAfterCutoff: boolean })[]
};
export type WithheldCounts = Record<RecordingProblem, number>;
/**
 * The Community reference evidence one frozen catalog can use. Shared by the primary analysis and the registered
 * v2 secondaries so they score exactly the same blocks. Existing checks are preserved: target/context versions,
 * separate permission and notice, active participation, moderation, deletion (rows are gone), test accounts and
 * query limits. Added: every assignment's recording must match the frozen catalog and the current Listening Pool,
 * or the whole block is withheld. Unaffected blocks stay eligible.
 *
 * With a cutoff (the private v2 report), only blocks created by the cutoff are read, and answers recorded after it
 * read as unanswered (marked answeredAfterCutoff), before any limit, recording check or count. Consent, moderation
 * and target checks still use today's state, so evidence withdrawn or erased since the cutoff is never read.
 *
 * Common policy for every report, with or without a cutoff: a block with an answer that has no recorded time is
 * withheld and counted (undatedBlocks). The scheduler always records the time, so such a row is a data anomaly, and
 * its block cannot be placed before or after any cutoff.
 */
const ELIGIBLE_BLOCK = "b.catalog_id=? AND b.notice_version=? AND p.enabled=1 AND p.notice_version=b.notice_version AND p.consent_token=b.consent_token AND a.submissions_enabled=1 AND b.subject_id NOT IN ('owner','invite:layout-test-only')";
const ELIGIBLE_JOIN = "FROM community_reference_blocks b JOIN community_personal_permissions p ON p.subject_id=b.subject_id JOIN privacy_accounts a ON a.subject_id=b.subject_id";
const NOT_MODERATED = "NOT EXISTS(SELECT 1 FROM community_moderation m WHERE m.record_kind='community-reference' AND m.record_id=b.id AND m.excluded=1)";
export async function eligibleCommunityBlocks(db: D1Database, catalogId: string, cutoff?: number) {
    const catalog = await db.prepare(
      'SELECT id,period,headphone_type,catalog_json,music_json,method_version FROM community_catalogs WHERE id=?'
    )
      .bind(
      catalogId
    )
      .first<{
        id: string;
        period: string;
        headphone_type: string;
        catalog_json: string;
        music_json: string;
        method_version: string;
    }>();
    if (!catalog)
        return null;
    const targets = JSON.parse(catalog.catalog_json) as {
        id: string;
        version: string;
    }[];
    const current = await db.prepare(
      "SELECT id,name,points,measurement,headphone_type AS headphoneType,reference_system AS referenceSystem,submission_kind AS submissionKind,status FROM targets WHERE id IN(SELECT value FROM json_each(?))"
    )
      .bind(JSON.stringify(targets.map(t => t.id)))
      .all<CatalogTargetRow>();
    for (const t of targets) {
        const now = current.results.find(r => r.id === t.id);
        if (!now || now.status !== 'approved' || await targetContextVersion(now) !== t.version)
            return {
              ok: false as const,
              result: {
                publicReady: false,
                status: 'catalog-changed',
                message: 'This frozen catalog is no longer comparable. No score was calculated.',
                method: catalog.method_version
              }
            };
    }
    const dated = cutoff === undefined ? "" : " AND b.created_at<=?";
    const scope = cutoff === undefined ? [catalogId, COMMUNITY_NOTICE_VERSION] : [catalogId, COMMUNITY_NOTICE_VERSION, cutoff];
    const blocks = await db.prepare(
      `SELECT b.id,b.subject_id,b.created_at ${ELIGIBLE_JOIN} WHERE ${ELIGIBLE_BLOCK}${dated} AND ${NOT_MODERATED} LIMIT 501`
    )
      .bind(
      ...scope
    )
      .all<{
        id: string;
        subject_id: string;
        created_at: number;
    }>();
    if (blocks.results.length > 500)
        return {
          ok: false as const,
          result: {
            publicReady: false,
            status: 'analysis-limit',
            message: 'Use an offline reviewed analysis for more than 500 blocks.',
            method: catalog.method_version
          }
        };
    const answer = cutoff === undefined
      ? "result,answered_at AS answeredAt,0 AS answeredAfterCutoff"
      : "CASE WHEN answered_at>? THEN NULL ELSE result END AS result,CASE WHEN answered_at>? THEN NULL ELSE answered_at END AS answeredAt,CASE WHEN answered_at>? THEN 1 ELSE 0 END AS answeredAfterCutoff";
    const answerArgs = cutoff === undefined ? [] : [cutoff, cutoff, cutoff];
    const assignments = await db.prepare(
      `SELECT block_id,id,pair_index AS pairIndex,pair_probability AS probability,target_a_id AS a,target_b_id AS b,${answer},ordinal,recording_id AS recordingId,recording_version AS recordingVersion FROM community_reference_assignments WHERE block_id IN(SELECT value FROM json_each(?)) ORDER BY block_id,ordinal LIMIT 5001`
    )
      .bind(
      ...answerArgs,
      JSON.stringify(blocks.results.map(b => b.id))
    )
      .all<CommunityBlock['trials'][number] & {
        block_id: string;
        recordingId: string;
        recordingVersion: string | null;
        ordinal: number;
        answeredAt: number | null;
        answeredAfterCutoff: number;
    }>();
    if (assignments.results.length > 5000)
        return { ok: false as const, result: { publicReady: false, status: 'analysis-limit', method: catalog.method_version } };
    const frozenMusic = JSON.parse(catalog.music_json) as FrozenRecording[];
    const withheld = Object.fromEntries(RECORDING_PROBLEMS.map(p => [p, 0])) as WithheldCounts;
    const eligible: EligibleBlock[] = [];
    let undatedBlocks = 0;
    // Group once: filtering every block's rows from all assignments costs blocks × assignments per catalog.
    const byBlock = new Map<string, typeof assignments.results>();
    for (const a of assignments.results) {
      const list = byBlock.get(a.block_id);
      if (list) list.push(a); else byBlock.set(a.block_id, [a]);
    }
    for (const block of blocks.results) {
        const rows = byBlock.get(block.id) ?? [];
        // Each withheld block is counted once: recording problems first, then answers with no recorded time.
        const problem = blockRecordingProblem(rows, frozenMusic, listeningPool);
        if (problem) {
            withheld[problem]++;
            continue;
        }
        if (rows.some(r => r.result !== null && r.answeredAt == null)) {
            undatedBlocks++;
            continue;
        }
        eligible.push({
          id: block.id,
          subject: block.subject_id,
          createdAt: block.created_at,
          trials: rows.map(({
            id,
            pairIndex,
            probability,
            a,
            b,
            result,
            ordinal,
            answeredAt,
            answeredAfterCutoff
          }) => ({ id, pairIndex, probability, a, b, result, ordinal, answeredAt, answeredAfterCutoff: answeredAfterCutoff === 1 }))
        });
    }
    return {
      ok: true as const,
      catalog,
      targets,
      current: current.results,
      blocks: eligible,
      retrievedBlocks: blocks.results.length,
      withheld,
      undatedBlocks
    };
}
/** Blocks the owner excluded, among blocks that are otherwise eligible today and existed at the cutoff. */
async function moderatedBlocks(db: D1Database, catalogId: string, cutoff: number) {
    const row = await db.prepare(
      `SELECT COUNT(*) AS n ${ELIGIBLE_JOIN} WHERE ${ELIGIBLE_BLOCK} AND b.created_at<=? AND NOT ${NOT_MODERATED}`
    )
      .bind(
      catalogId,
      COMMUNITY_NOTICE_VERSION,
      cutoff
    )
      .first<{ n: number }>();
    return row?.n ?? 0;
}
export async function communityPilot(db: D1Database, catalogId: string) {
    const evidence = await eligibleCommunityBlocks(db, catalogId);
    if (!evidence)
        return null;
    if (!evidence.ok)
        return evidence.result;
    const unverifiable = evidence.withheld['recording-unverifiable'];
    return {
      ...communityEstimate(evidence.targets.map(t => t.id), evidence.blocks),
      method: evidence.catalog.method_version,
      recordingChecks: {
        retrievedBlocks: evidence.retrievedBlocks,
        eligibleBlocks: evidence.blocks.length,
        withheld: evidence.withheld,
        undatedAnswerBlocks: evidence.undatedBlocks,
        ownerReview: unverifiable > 0
          ? 'Some blocks have no recorded song fingerprint. They are withheld until the owner reviews them; no fingerprint is inferred from current files.'
          : null
      }
    };
}
/** A curve's frozen rig label as a rig-table name; unusable labels keep their normalized text and count as Other. */
function curveRig(value: unknown) {
    const rig = referenceRig(value);
    return rig ?? String(value).trim().replace(/\s+/g, ' ').toLowerCase();
}
/**
 * Private registered v2 report across every v2 catalog, at a stated cutoff. Bounded: at most 24 catalogs, and each
 * catalog keeps its own 500-block and 5000-assignment limits, all applied after the cutoff.
 *
 * Discovery: a catalog is in scope at the cutoff only if it has a block created by then that is still eligible today
 * under current permission, notice and test-account rules (moderation is reported separately, so a catalog whose
 * evidence is all moderated still appears with its moderated count). Catalogs whose evidence was all withdrawn or
 * erased therefore never consume the catalog limit.
 *
 * Three kinds of exclusion are kept apart: an operational omission (a catalog over a limit, or missing) withholds
 * every pooled output it could change (see v2Report); a protocol exclusion (a catalog whose targets changed) follows
 * the registered rule and is only listed, so decisions for the remaining evidence stand; recording and undated-answer
 * exclusions are block-level, inside analysed catalogs.
 *
 * Totals and their scope: recording and undated-answer counts need a catalog's blocks to be read, so whenever any
 * catalog was skipped (for either reason) they are marked unavailable as totals and kept as analysed-catalogs-only
 * figures with an explicit scope. Moderation does not depend on targets, so it is counted in every in-scope catalog,
 * protocol exclusions included, and always split by catalog kind; it is unavailable as a total only when a catalog
 * was not examined (operational), and then each known subtotal is named by the population it covers.
 */
export async function communityV2Report(db: D1Database, cutoff: number) {
    const inCatalog = ELIGIBLE_BLOCK.replace('b.catalog_id=?', 'b.catalog_id=c.id');
    const eligibleAt = `EXISTS(SELECT 1 ${ELIGIBLE_JOIN} WHERE ${inCatalog} AND b.created_at<=?)`, eligibleEver = `EXISTS(SELECT 1 ${ELIGIBLE_JOIN} WHERE ${inCatalog})`;
    const list = await db.prepare(
      `SELECT c.id,c.period,c.headphone_type,c.method_version FROM community_catalogs c WHERE c.method_version=? AND ${eligibleAt} ORDER BY c.period LIMIT 25`
    )
      .bind(
      COMMUNITY_METHOD,
      COMMUNITY_NOTICE_VERSION,
      cutoff
    )
      .all<{
        id: string;
        period: string;
        headphone_type: string;
        method_version: string;
    }>();
    if (list.results.length > 24)
        return { publicReady: false, status: 'analysis-limit', message: 'Use an offline reviewed analysis for more than 24 catalogs.' };
    // Other-method catalogs are only counted, never pooled. Catalogs have no creation time, so one with no eligible
    // block at all has an unknown first use: it is counted separately, never placed before or after the cutoff.
    const other = await db.prepare(
      `SELECT SUM(CASE WHEN ${eligibleAt} THEN 1 ELSE 0 END) AS byCutoff, SUM(CASE WHEN NOT ${eligibleEver} THEN 1 ELSE 0 END) AS unknown FROM community_catalogs c WHERE c.method_version<>?`
    )
      .bind(
      COMMUNITY_NOTICE_VERSION,
      cutoff,
      COMMUNITY_NOTICE_VERSION,
      COMMUNITY_METHOD
    )
      .first<{ byCutoff: number | null; unknown: number | null }>();
    const otherByCutoff = other?.byCutoff ?? 0, otherUnknown = other?.unknown ?? 0;
    const catalogs: V2Catalog[] = [], notScored: {
      id: string;
      listenerType: 'ie' | 'oe';
      status: string;
      kind: OmittedCatalog['kind']
    }[] = [];
    const withheld = Object.fromEntries(RECORDING_PROBLEMS.map(p => [p, 0])) as WithheldCounts;
    // Moderation is kept per population so no figure mixes analysed and protocol-excluded catalogs under one label.
    let moderatedAnalysed = 0, moderatedProtocol = 0, undated = 0;
    for (const row of list.results) {
        const listenerType = row.headphone_type === 'oe' ? 'oe' as const : 'ie' as const;
        const evidence = await eligibleCommunityBlocks(db, row.id, cutoff);
        if (!evidence || !evidence.ok) {
            const status = evidence ? String(evidence.result.status) : 'missing';
            const kind = status === 'catalog-changed' ? 'protocol' as const : 'operational' as const;
            notScored.push({ id: row.id, listenerType, status, kind });
            // Moderation is independent of the targets, so a protocol exclusion still counts its moderated blocks.
            if (kind === 'protocol')
                moderatedProtocol += await moderatedBlocks(db, row.id, cutoff);
            continue;
        }
        for (const p of RECORDING_PROBLEMS) withheld[p] += evidence.withheld[p];
        undated += evidence.undatedBlocks;
        moderatedAnalysed += await moderatedBlocks(db, row.id, cutoff);
        const { month, rig } = parsePeriod(row.period);
        catalogs.push({
          id: row.id,
          method: row.method_version,
          month,
          listenerType,
          listenerRig: rig,
          curves: evidence.targets.map(t => {
            const c = evidence.current.find(r => r.id === t.id)!;
            return { id: t.id, type: targetHeadphoneType(c), rig: c.referenceSystem ? curveRig(c.referenceSystem) : UNKNOWN_RIG };
          }),
          blocks: evidence.blocks
        });
    }
    const operational = notScored.filter(o => o.kind === 'operational').length, protocol = notScored.length - operational;
    const scope = { analysedCatalogs: catalogs.length, protocolExclusions: protocol, operationalOmissions: operational };
    // Recording and undated-answer figures need a catalog's blocks to be read, which happens only in analysed
    // catalogs, so they are exact totals only when no catalog was skipped for either reason.
    const blockSkipped = [
      operational ? `${operational} catalog(s) not examined (operational limit)` : '',
      protocol ? `${protocol} catalog(s) excluded by protocol (targets changed), whose blocks were not read for this figure` : ''
    ].filter(
      Boolean
    )
      .join('; ');
    const analysedOnly = <T,>(value: T) => notScored.length
      ? {
        available: false as const,
        analysedCatalogsOnly: value,
        scope,
        reason: `${blockSkipped}. This figure covers only the ${catalogs.length} analysed catalog(s).`
      }
      : value;
    // Moderation is counted in analysed and protocol-excluded catalogs alike; only an operational omission leaves it unknown.
    const moderatedKnown = moderatedAnalysed + moderatedProtocol;
    const moderatedBlocksTotal = operational ? {
        available: false as const,
        analysedCatalogsOnly: moderatedAnalysed,
        protocolExcludedCatalogsOnly: moderatedProtocol,
        knownSubtotal: moderatedKnown,
        scope,
        reason: `${operational} catalog(s) not examined (operational limit), so their moderated blocks are unknown. analysedCatalogsOnly covers the ${catalogs.length} analysed catalog(s); protocolExcludedCatalogsOnly covers the ${protocol} protocol-excluded catalog(s), whose moderated blocks were counted; knownSubtotal is their sum.`,
    } : moderatedKnown;
    const report = v2Report(catalogs, cutoff, notScored);
    return {
        ...report,
        excludedOtherMethodCatalogs: otherByCutoff + otherUnknown,
        otherMethodCatalogs: {
          firstUsedByCutoff: otherByCutoff,
          firstUseUnknown: otherUnknown,
          note: 'Never pooled. A catalog with no eligible block has no known first use; it is counted here whatever the cutoff, separately from catalogs known to be in use by the cutoff.'
        },
        catalogsNotScored: notScored,
        recordingWithheld: analysedOnly(withheld),
        undatedBlocksWithheld: analysedOnly(undated),
        exclusions: {
            kinds: 'Operational omission: a whole catalog not analysed (limit), which withholds pooled outputs. Protocol exclusion: a whole catalog whose targets changed (registered rule); decisions for the remaining evidence stand. Recording and undated-answer exclusions: single blocks inside analysed catalogs, so their totals are scoped to analysed catalogs whenever any catalog was skipped.',
            recordingWithheld: 'See recordingWithheld: whole blocks withheld because a recording could not be verified.',
            undatedBlocksWithheld: 'See undatedBlocksWithheld: whole blocks withheld because an answer has no recorded time.',
            moderatedBlocks: moderatedBlocksTotal,
            moderatedByCatalogKind: { analysedCatalogs: moderatedAnalysed, protocolExcludedCatalogs: moderatedProtocol },
            moderatedScope: 'Counted in every catalog that was examined, analysed and protocol-excluded alike; moderatedByCatalogKind splits the count between them. A number is the complete total; when a catalog was not examined (operational omission) the total is unavailable and only the known subtotals are given.',
            consentWithdrawn: {
              available: false,
              reason: 'Blocks whose Community permission was withdrawn are not read, even to count them.'
            },
            erased: { available: false, reason: 'Erased blocks are deleted and are never reconstructed.' },
            testAccounts: { available: false, reason: 'Owner and layout test accounts are not participants and are not counted.' },
            catalogsNotScored: 'See catalogsNotScored.',
        },
    };
}
export async function adaptiveCommunitySummary(db: D1Database) {
  const rows = await db.prepare(
    "SELECT c.subject_id,c.target_a_id,c.target_b_id,c.result,c.headphone_type,c.protocol_version,c.scheduler_version,c.setup_fingerprint,c.selection_json,c.created_at FROM community_personal_choices c JOIN community_personal_permissions p ON p.subject_id=c.subject_id JOIN privacy_accounts a ON a.subject_id=c.subject_id WHERE p.enabled=1 AND p.consent_token=c.consent_token AND p.notice_version=c.notice_version AND a.submissions_enabled=1 AND c.subject_id NOT IN ('owner','invite:layout-test-only') AND NOT EXISTS(SELECT 1 FROM community_moderation m WHERE m.record_kind='community' AND m.record_id=c.id AND m.excluded=1) AND EXISTS(SELECT 1 FROM targets t WHERE t.id=c.target_a_id AND t.status='approved') AND EXISTS(SELECT 1 FROM targets t WHERE t.id=c.target_b_id AND t.status='approved') LIMIT 201"
  )
    .all<{
    subject_id: string;
    target_a_id: string;
    target_b_id: string;
    result: string;
    headphone_type: string;
    protocol_version: string;
    scheduler_version: string;
    setup_fingerprint: string;
    selection_json: string;
    created_at: number;
}>(); if (rows.results.length > 200)
    return {
      status: 'analysis-limit',
      publicReady: false,
      message:'Adaptive diagnostics are bounded to 200 rows to protect Worker cost. Use a reviewed offline analysis for larger datasets.'
    };
      const current = await db.prepare(
        "SELECT id,name,points,measurement,headphone_type AS headphoneType,reference_system AS referenceSystem,submission_kind AS submissionKind FROM targets WHERE status='approved' AND id IN(SELECT value FROM json_each(?))"
      )
        .bind(JSON.stringify([...new Set(rows.results.flatMap(r => [r.target_a_id, r.target_b_id]))]))
        .all<{
    id: string;
    points: string;
    headphoneType?: string;
    measurement?: string;
    referenceSystem?: string;
    submissionKind?: string;
}>();
  const versions = new Map(await Promise.all(current.results.map(async (t) => [t.id, await targetContextVersion(t)] as const)));
  const cells = new Map<string, Map<string, number[]>>();
  let ties = 0;
  for (const r of rows.results) {
    const saved = JSON.parse(r.selection_json);
    if (saved.targetVersions?.[0] !== versions.get(r.target_a_id) || saved.targetVersions?.[1] !== versions.get(r.target_b_id))
        continue;
    const pair = [r.target_a_id, r.target_b_id].sort(), context = JSON.parse(r.selection_json);
    const key = JSON.stringify({
      fitter: fitterCohort(r.selection_json).key,
      pair,
      headphones: r.headphone_type,
      protocol: r.protocol_version,
      scheduler: r.scheduler_version,
      period: new Date(r.created_at).toISOString().slice(0, 7),
      loudness: context.loudnessTarget,
      channel: context.channelMode,
      music: context.musicMode
    });
    const cell = cells.get(key) || new Map<string, number[]>(), scores = cell.get(r.subject_id) || [];
    const score = r.result === 'tie' ? .5 : r.result === 'a' ? 1 : 0;
    scores.push(r.target_a_id === pair[0] ? score : 1 - score);
    if (r.result === 'tie')
        ties++;
    cell.set(r.subject_id, scores);
    cells.set(key, cell);
}
  return {
    publicReady: false,
    kind: 'adaptive supporting evidence only',
    selectionCorrection: 'Unknown selection probabilities; no population or global ranking estimate.',
    ties,
    pairs: [...cells].map(([context, accounts]) => {
      const means = [...accounts.values()].map(v => v.reduce((a, b) => a + b, 0) / v.length);
      return { context: JSON.parse(context), accounts: means.length, accountMean: means.reduce((a, b) => a + b, 0) / means.length };
    })
  };
}
