import { env } from "cloudflare:workers";
import { RequestInputError } from "@/lib/request-json";

export const dataTables = {
  vote: "votes",
  open: "comparison_choices",
  run: "listening_runs",
  feedback: "feedback_submissions",
  measurement: "research_measurements",
  export: "preference_exports",
  target: "targets",
  suggestion: "suggestions",
  trial: "ranked_trials",
  personal: "personal_research_choices",
  community:"community_personal_choices",
  "community-reference":"community_reference_blocks",
  guided: "guided_tuning_sessions"
} as const;
export type DataKind = keyof typeof dataTables | "music" | "eq-reaction";
const uuid = /^[a-f0-9-]{36}$/i;
// These statements execute in one D1 transaction, including the temporary audit-erasure authorization.
export async function eraseData(subjectId: string | null, selection?: { kind: string; id: string },includeOwnerAccount=false) {
  const db = env.DB;
  if (!db) throw new Error("Database unavailable");
  if (selection
    && (!(Object.hasOwn(dataTables, selection.kind)) && selection.kind !== "music" && selection.kind !== "eq-reaction"
      || selection.kind !== "music" && !uuid.test(selection.id))) throw new RequestInputError("Invalid submission.", 400);
  if (!subjectId
    && (!selection || selection.kind === "music" || selection.kind === "eq-reaction")) throw new RequestInputError("Choose a submission.", 400);
  const statements: D1PreparedStatement[] = [];
  const browserIds: string[] = [];
  const scopeOwner = subjectId
    || (selection
      ? (await db.prepare("SELECT subject_id FROM submission_owners WHERE record_kind=? AND record_id=?").bind(selection.kind, selection.id)
        .first<{subject_id:string}>())?.subject_id
      : null);
  if(scopeOwner&&!includeOwnerAccount
    &&await db.prepare("SELECT 1 FROM owner_public_profiles WHERE subject_id=?").bind(scopeOwner).first())throw new RequestInputError(
      "YinYangEQ is protected from general deletion. Explicitly include this account and confirm INCLUDE YINYANGEQ ACCOUNT.",
      403
    );
  const add = (sql: string, ...args: (string | number)[]) => statements.push(db.prepare(sql).bind(...args));
  const day = new Date().toISOString().slice(0, 10);
  const tally = (kind: string) => add(`INSERT INTO deletion_daily_totals(day,record_kind,deleted_count)
    SELECT ?,?,changes() WHERE changes()>0
    ON CONFLICT(day,record_kind) DO UPDATE SET deleted_count=deleted_count+excluded.deleted_count`, day, kind);
  if (selection?.kind === "eq-reaction") {
    if (!await db.prepare("SELECT id FROM eq_preset_reactions WHERE id=? AND subject_id=?").bind(selection.id, subjectId).first()) {
      throw new RequestInputError("Preset reaction not found in your account.", 404);
    }
    add("DELETE FROM eq_preset_reactions WHERE id=? AND subject_id=?", selection.id, subjectId!);
    await db.batch(statements);
    return;
  }
  // No submission IDs, subjects, content, actors, request IDs or exact times survive here.
  // Recovery snapshots and captured browser evidence cannot preserve erased source data.
  if(scopeOwner){
    if(!selection)add(
      "DELETE FROM account_device_status WHERE session_hash IN(SELECT d.session_hash FROM private_tester_devices d WHERE d.invite_id=CASE WHEN ? LIKE 'invite:%' THEN substr(?,8) ELSE 'open-'||substr(?,9) END)",
      scopeOwner,
      scopeOwner,
      scopeOwner
    );
    if(!selection)add("DELETE FROM account_sync_versions WHERE subject_id=?",scopeOwner);
    if(!selection)add("DELETE FROM account_browser_sync WHERE subject_id=?",scopeOwner);
    if(!selection)add("DELETE FROM account_sync_permissions WHERE subject_id=?",scopeOwner);
    if(!selection)add(
      "UPDATE owner_account_sync SET payload='{}',initialized=1,epoch=lower(hex(randomblob(16))),revision=revision+1,updated_at=? WHERE profile_slug IN(SELECT slug FROM owner_public_profiles WHERE subject_id=?)",
      Date.now(),
      scopeOwner
    );
    add("DELETE FROM owner_profile_snapshots WHERE profile_slug IN(SELECT slug FROM owner_public_profiles WHERE subject_id=?)",scopeOwner);
    add(
      "DELETE FROM owner_history_claims WHERE source_subject=? OR profile_slug IN(SELECT slug FROM owner_public_profiles WHERE subject_id=?)",
      scopeOwner,
      scopeOwner
    );
  }
  if (selection?.kind === "music") {
    add("DELETE FROM music_votes WHERE user_id=? AND track_url=?", subjectId!, selection.id);
    tally("music");
    add(
      "DELETE FROM owner_profile_events WHERE record_kind='music' AND record_id=? AND profile_slug IN(SELECT slug FROM owner_public_profiles WHERE subject_id=?)",
      selection.id,
      subjectId!
    );
    add(
      "DELETE FROM submission_owners WHERE record_kind='music' AND record_id=? AND subject_id=?",
      JSON.stringify([subjectId, selection.id]),
      subjectId!
    );
    await db.batch(statements); return;
  }
  if (selection && !subjectId) {
    const table = dataTables[selection.kind as keyof typeof dataTables];
    if (!table
      || !await db.prepare(`SELECT 1 AS found FROM ${table} WHERE id=?`).bind(selection.id)
        .first()) throw new RequestInputError("Submission not found.",404);
  }
  if (selection && subjectId) {
    const own = await db.prepare("SELECT 1 AS found FROM submission_owners WHERE record_kind=? AND record_id=? AND subject_id=?").bind(
      selection.kind,
      selection.id,
      subjectId
    )
      .first();
    if (!own) throw new RequestInputError(
      "Submission not found in your verified ownership records. Older submissions need admin assistance.",
      404
    );
  }
  if (selection) {
    add("INSERT OR IGNORE INTO privacy_erasure_scope(record_kind,record_id) VALUES (?,?)", selection.kind, selection.id);
    if (scopeOwner) {
      const related = await db.prepare(
        `SELECT c.record_kind,c.record_id FROM comparison_records c JOIN submission_owners o ON o.record_kind=c.record_kind AND o.record_id=c.record_id WHERE o.subject_id=? AND c.comparison_id IN (SELECT comparison_id FROM comparison_records WHERE record_kind=? AND record_id=?)`
      )
        .bind(
        scopeOwner,
        selection.kind,
        selection.id
      )
        .all<{record_kind:string;record_id:string}>();
      browserIds.push(selection.id,...(related.results||[]).map(row=>row.record_id));
      add(
        `INSERT OR IGNORE INTO privacy_erasure_scope(record_kind,record_id) SELECT c.record_kind,c.record_id FROM comparison_records c JOIN submission_owners o ON o.record_kind=c.record_kind AND o.record_id=c.record_id WHERE o.subject_id=? AND c.comparison_id IN (SELECT comparison_id FROM comparison_records WHERE record_kind=? AND record_id=?)`,
        scopeOwner,
        selection.kind,
        selection.id
      );
    }

    if (subjectId && ["vote", "run", "open", "trial"].includes(selection.kind)) {
      // Expand only through authenticated ownership, never through a supplied browser ID.
      let comparisonId = selection.id;
      if (selection.kind === "run") {
        const run = await db.prepare("SELECT trial_id FROM listening_runs WHERE id=?").bind(selection.id)
          .first<{ trial_id: string | null }>();
        comparisonId = run?.trial_id || selection.id;
      }
      add(`INSERT OR IGNORE INTO privacy_erasure_scope(record_kind,record_id)
        SELECT record_kind,record_id FROM submission_owners WHERE subject_id=? AND (
          (record_kind IN ('vote','trial','open') AND record_id=?) OR
          (record_kind='run' AND record_id IN (SELECT id FROM listening_runs WHERE trial_id=? OR id=?)) OR
          (record_kind='feedback' AND record_id IN (SELECT id FROM feedback_submissions WHERE comparison_id=?)))`,
            subjectId,
            comparisonId,
            comparisonId,
            comparisonId,
            comparisonId
          );
    }
  } else {
    add(
      "INSERT OR IGNORE INTO privacy_erasure_scope(record_kind,record_id) SELECT record_kind,record_id FROM submission_owners WHERE subject_id=?",
      subjectId!
    );
  }
  if(scopeOwner) add(
    `INSERT OR IGNORE INTO privacy_erasure_scope(record_kind,record_id) SELECT 'feedback',f.id FROM feedback_submissions f JOIN submission_owners o ON o.record_kind='feedback' AND o.record_id=f.id WHERE o.subject_id=? AND f.comparison_id IN (SELECT record_id FROM privacy_erasure_scope WHERE record_kind IN ('run','vote','open','trial'))`,
    scopeOwner
  );
  if(scopeOwner&&selection&&selection.kind!=="music"){
    // Keep the account generation before the colon on selective deletions.
    // Full deletion replaces the entire epoch, even if another browser refills the account.
    // Erase only rows tied to the exact reviewed graph. Rotate the epoch so
    // offline devices cannot reintroduce the erased values from an old base.
    add("DELETE FROM account_sync_versions WHERE subject_id=? AND committed_at IS NULL",scopeOwner);
    add(
      "DELETE FROM account_sync_entries WHERE version_id IN(SELECT id FROM account_sync_versions WHERE subject_id=?) AND EXISTS(SELECT 1 FROM json_each(account_sync_entries.source_ids) r JOIN privacy_erasure_scope s ON s.record_id=r.value)",
      scopeOwner
    );
    add(
      "UPDATE owner_account_sync SET payload=json_set(payload,'$.digest',NULL) WHERE profile_slug IN(SELECT slug FROM owner_public_profiles WHERE subject_id=?) AND json_extract(payload,'$.format')=3",
      scopeOwner
    );
    add(
      "UPDATE account_browser_sync SET payload=json_set(payload,'$.digest',NULL) WHERE subject_id=? AND json_extract(payload,'$.format')=3",
      scopeOwner
    );
    for(const key of ["target-lab-trials","target-lab-measurements","target-lab-private-targets","target-lab-personal-shootouts-v1"]){
      const path='$.'+JSON.stringify(key);
      add(
        `UPDATE owner_account_sync SET payload=json_set(payload,?,printf('%s',(SELECT json_group_array(json(j.value)) FROM json_each(json_extract(payload,?)) j WHERE NOT EXISTS(SELECT 1 FROM privacy_erasure_scope s WHERE s.record_id IN(json_extract(j.value,'$.id'),json_extract(j.value,'$.serverTrialId'),json_extract(j.value,'$.researchContributionId'),json_extract(j.value,'$.submissionId')))))) WHERE profile_slug IN(SELECT slug FROM owner_public_profiles WHERE subject_id=?) AND json_type(payload,?) IS NOT NULL`,
        path,
        path,
        scopeOwner,
        path
      );
      add(
        `UPDATE account_browser_sync SET payload=json_set(payload,?,printf('%s',(SELECT json_group_array(json(j.value)) FROM json_each(json_extract(payload,?)) j WHERE NOT EXISTS(SELECT 1 FROM privacy_erasure_scope s WHERE s.record_id IN(json_extract(j.value,'$.id'),json_extract(j.value,'$.serverTrialId'),json_extract(j.value,'$.researchContributionId'),json_extract(j.value,'$.submissionId')))))) WHERE subject_id=? AND json_type(payload,?) IS NOT NULL`,
        path,
        path,
        scopeOwner,
        path
      );
    }
    add(
      "UPDATE owner_account_sync SET initialized=1,epoch=substr(epoch,1,instr(epoch||':',':')-1)||':'||lower(hex(randomblob(16))),revision=revision+1,updated_at=? WHERE profile_slug IN(SELECT slug FROM owner_public_profiles WHERE subject_id=?)",
      Date.now(),
      scopeOwner
    );
    add(
      "UPDATE account_browser_sync SET initialized=1,epoch=substr(epoch,1,instr(epoch||':',':')-1)||':'||lower(hex(randomblob(16))),revision=revision+1,updated_at=? WHERE subject_id=?",
      Date.now(),
      scopeOwner
    );
  }
  // Verification requests and reasons are source-side personal data, never an immutable audit exception.
  add(
    `DELETE FROM legacy_review_requests WHERE EXISTS (SELECT 1 FROM privacy_erasure_scope s WHERE s.record_kind=legacy_review_requests.record_kind AND s.record_id=legacy_review_requests.record_id) OR id IN (SELECT request_id FROM legacy_record_verifications l WHERE EXISTS (SELECT 1 FROM privacy_erasure_scope s WHERE s.record_kind=l.record_kind AND s.record_id=l.record_id))`
  );
  add("DELETE FROM target_removal_requests WHERE target_id IN (SELECT record_id FROM privacy_erasure_scope WHERE record_kind='target')");
  // Explicit cleanup also works with adapters that do not enable FK cascades.
  add("DELETE FROM legacy_record_verifications WHERE request_id NOT IN (SELECT id FROM legacy_review_requests)");
  // Delete original attachment bytes explicitly as well as their metadata.
  add(
    "DELETE FROM research_measurement_chunks WHERE measurement_id IN (SELECT record_id FROM privacy_erasure_scope WHERE record_kind='measurement')"
  );
  tally("measurement_file_chunk");
  add(
    "DELETE FROM moderation_events WHERE (record_kind,record_id) IN (SELECT record_kind,record_id FROM privacy_erasure_scope)"
  );
  tally("admin_note");
  add(
    "DELETE FROM community_reference_assignments WHERE block_id IN(SELECT record_id FROM privacy_erasure_scope WHERE record_kind='community-reference')"
  );
  for (const [kind, table] of Object.entries(dataTables)) {
    add(`DELETE FROM ${table} WHERE id IN (SELECT record_id FROM privacy_erasure_scope WHERE record_kind=?)`, kind);
    if(kind === "community" || kind === "community-reference") add(
      "INSERT INTO community_personal_deletion_totals(day,deleted_count) SELECT ?,changes() WHERE changes()>0 ON CONFLICT(day) DO UPDATE SET deleted_count=deleted_count+excluded.deleted_count",
      day
    );
    else if (kind === "guided") add(
      "INSERT INTO guided_tuning_deletion_totals(day,deleted_count) SELECT ?,changes() WHERE changes()>0 ON CONFLICT(day) DO UPDATE SET deleted_count=deleted_count+excluded.deleted_count",
      day
    );
    else if (kind === "personal") add(
      "INSERT INTO personal_research_deletion_totals(day,deleted_count) SELECT ?,changes() WHERE changes()>0 ON CONFLICT(day) DO UPDATE SET deleted_count=deleted_count+excluded.deleted_count",
      day
    );
    else tally(kind);
  }
  add(
    "DELETE FROM ranked_pair_claims WHERE trial_id IN (SELECT record_id FROM privacy_erasure_scope WHERE record_kind='trial' OR record_kind='vote')"
  );
  add(
    "DELETE FROM comparison_records WHERE (record_kind,record_id) IN (SELECT record_kind,record_id FROM privacy_erasure_scope)"
  );
  add(
    "DELETE FROM submission_owners WHERE (record_kind,record_id) IN (SELECT record_kind,record_id FROM privacy_erasure_scope)"
  );
  add("DELETE FROM privacy_erasure_scope");
  if (!selection) {
    add("DELETE FROM activity_events WHERE subject_id=?", subjectId!);
    add("DELETE FROM music_votes WHERE user_id=?", subjectId!);
    tally("music");
    add("DELETE FROM eq_preset_reactions WHERE subject_id=?", subjectId!);
    add("DELETE FROM legacy_record_verifications WHERE subject_id=?", subjectId!);
    add("DELETE FROM legacy_review_requests WHERE subject_id=?", subjectId!);
    add("DELETE FROM target_removal_requests WHERE subject_id=?", subjectId!);
    add("DELETE FROM retrospective_permissions WHERE subject_id=?", subjectId!);
    add("DELETE FROM privacy_sessions WHERE subject_id=?", subjectId!);
    add("DELETE FROM personal_research_permissions WHERE subject_id=?", subjectId!);
    add(
      "DELETE FROM community_reference_assignments WHERE block_id IN(SELECT id FROM community_reference_blocks WHERE subject_id=?)",
      subjectId!
    );
    add("DELETE FROM community_reference_blocks WHERE subject_id=?",subjectId!);
    add("DELETE FROM community_personal_choices WHERE subject_id=?",subjectId!);
    add("DELETE FROM community_personal_permissions WHERE subject_id=?",subjectId!);
    add("DELETE FROM listener_nicknames WHERE subject_id=?", subjectId!);
    add("DELETE FROM ear_practice_scores WHERE subject_id=?", subjectId!);
    add("DELETE FROM ear_practice_sets WHERE subject_id=?", subjectId!);
    add("DELETE FROM ear_practice_profiles WHERE subject_id=?", subjectId!);
    add("DELETE FROM privacy_accounts WHERE subject_id=?", subjectId!);
    const accessId = subjectId!.startsWith("invite:")
      ? subjectId!.slice(7)
      : subjectId!.startsWith("browser:") ? `open-${subjectId!.slice(8)}` : null;
    if (accessId) {
      add("DELETE FROM browser_pairings WHERE invite_id=?",accessId);
      add("DELETE FROM private_tester_devices WHERE invite_id=?",accessId);
    }
    if (accessId) add("DELETE FROM private_tester_invites WHERE id=?", accessId);
  }
  await db.batch(statements);
  return { browserIds: [...new Set(browserIds)] };
}
