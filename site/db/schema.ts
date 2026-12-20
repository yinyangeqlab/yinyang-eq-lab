import { sql } from "drizzle-orm";
import { check, foreignKey, uniqueIndex, index, integer, primaryKey, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const targets = sqliteTable("targets", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  creator: text("creator").notNull(),
  description: text("description").notNull().default(""),
  curveKind: text("curve_kind").notNull().default("original"),
  parentTargetId: text("parent_target_id"),
  points: text("points").notNull(),
  rating: real("rating").notNull().default(1500),
  wins: integer("wins").notNull().default(0),
  losses: integer("losses").notNull().default(0),
  createdAt: integer("created_at").notNull(),
  status: text("status").notNull().default("pending"),
  reviewReason: text("review_reason").notNull().default(""),
  measurement: text("measurement"),
  headphoneType: text("headphone_type"),
  referenceSystem: text("reference_system").notNull().default("Unknown"),
  submissionKind: text("submission_kind").notNull().default("target"),
});

export const researchMeasurements = sqliteTable("research_measurements", {
  id: text("id").primaryKey(),
  contributorId: text("contributor_id").notNull(),
  localId: text("local_id").notNull(),
  name: text("name").notNull(),
  device: text("device").notNull(),
  type: text("type").notNull(),
  rig: text("rig").notNull(),
  fit: text("fit").notNull().default(""),
  notes: text("notes").notNull().default(""),
  source: text("source").notNull().default(""),
  driverType: text("driver_type"),
  nozzleDiameterMm: real("nozzle_diameter_mm"),
  files: text("files").notNull(),
  createdAt: integer("created_at").notNull(),
}, table => [index("research_measurements_contributor_idx").on(table.contributorId)]);

// Original bytes are split so each row remains below D1's 2 MB row limit.
export const researchMeasurementChunks = sqliteTable("research_measurement_chunks", {
  measurementId: text("measurement_id").notNull().references(() => researchMeasurements.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  chunkIndex: integer("chunk_index").notNull(),
  base64: text("base64").notNull(),
}, table => [primaryKey({ columns: [table.measurementId, table.kind, table.chunkIndex] })]);

export const preferenceExports = sqliteTable("preference_exports", {
  id: text("id").primaryKey(),
  targetId: text("target_id").notNull(),
  targetName: text("target_name").notNull(),
  targetCreator: text("target_creator").notNull(),
  measurementName: text("measurement_name"),
  exportKind: text("export_kind").notNull(),
  format: text("format").notNull(),
  filename: text("filename").notNull(),
  contents: text("contents").notNull(),
  settings: text("settings").notNull(),
  curve: text("curve").notNull(),
  bands: integer("bands"),
  method: text("method"),
  priority: text("priority"),
  preamp: real("preamp"),
  rms: real("rms"),
  filters: text("filters"),
  createdAt: integer("created_at").notNull(),
}, table => [index("preference_exports_created_idx").on(table.createdAt)]);

export const listeningRuns = sqliteTable("listening_runs", {
  id: text("id").primaryKey(),
  voterId: text("voter_id").notNull(),
  testMode: text("test_mode").notNull(),
  headphoneType: text("headphone_type").notNull(),
  targetAId: text("target_a_id").notNull(),
  targetBId: text("target_b_id").notNull(),
  targetAName: text("target_a_name").notNull(),
  targetBName: text("target_b_name").notNull(),
  measurementId: text("measurement_id"),
  trialId: text("trial_id"),
  protocolVersion: text("protocol_version").notNull().default("legacy-v1"),
  researchContext: text("research_context"),
  result: text("result").notNull(),
  intervals: text("intervals").notNull(),
  heardA: real("heard_a").notNull(),
  heardB: real("heard_b").notNull(),
  overlapSeconds: real("overlap_seconds").notNull(),
  songTitle: text("song_title"),
  songArtist: text("song_artist"),
  songAlbum: text("song_album"),
  recordingId: text("recording_id"),
  createdAt: integer("created_at").notNull(),
}, table => [index("listening_runs_voter_created_idx").on(table.voterId, table.createdAt), uniqueIndex("listening_runs_trial_idx").on(table.trialId)]);

export const votes = sqliteTable("votes", {
  id: text("id").primaryKey(),
  winnerId: text("winner_id").notNull(),
  loserId: text("loser_id").notNull(),
  voterId: text("voter_id").notNull(),
  createdAt: integer("created_at").notNull(),
  songTitle: text("song_title"),
  songArtist: text("song_artist"),
  songAlbum: text("song_album"),
  recordingId: text("recording_id"),
  sha256: text("sha256"),
  intervals: text("intervals"),
  heardA: real("heard_a"),
  heardB: real("heard_b"),
  overlapSeconds: real("overlap_seconds"),
  audioFormat: text("audio_format"),
  sampleRate: integer("sample_rate"),
  bitrate: integer("bitrate"),
  duration: real("duration"),
  protocolVersion: text("protocol_version").notNull().default("legacy-v1"),
  reliabilityWeight: real("reliability_weight").notNull().default(0.5),
  eligible: integer("eligible").notNull().default(0),
  testMode: text("test_mode").notNull().default("open"),
  headphoneType: text("headphone_type"),
  reasonSide: text("reason_side"),
  reasonTags: text("reason_tags"),
  otherReason: text("other_reason"),
}, table => [index("votes_voter_id_idx").on(table.voterId),index("votes_winner_idx").on(table.winnerId),index("votes_loser_idx").on(table.loserId)]);

export const rankedTrials = sqliteTable("ranked_trials", {
  targetVersions: text("target_versions"),
  headphoneType: text("headphone_type"),
  protocolVersion: text("protocol_version").notNull().default("legacy-v1"),
  id: text("id").primaryKey(),
  voterId: text("voter_id").notNull(),
  testMode: text("test_mode").notNull(),
  sideA: text("side_a").notNull(),
  sideB: text("side_b").notNull(),
  issuedAt: integer("issued_at").notNull(),
}, table => [index("ranked_trials_voter_issued_idx").on(table.voterId, table.issuedAt)]);

export const rankedPairClaims = sqliteTable("ranked_pair_claims", {
  voterId: text("voter_id").notNull(),
  testMode: text("test_mode").notNull(),
  firstId: text("first_id").notNull(),
  secondId: text("second_id").notNull(),
  trialId: text("trial_id").notNull(),
}, table => [primaryKey({ columns: [table.voterId, table.testMode, table.firstId, table.secondId] })]);

export const feedbackSubmissions = sqliteTable("feedback_submissions", {
  id: text("id").primaryKey(),
  participantId: text("participant_id").notNull(),
  comparisonId: text("comparison_id").notNull(),
  testMode: text("test_mode").notNull(),
  headphoneType: text("headphone_type").notNull(),
  side: text("side").notNull(),
  targetAId: text("target_a_id").notNull(),
  targetBId: text("target_b_id").notNull(),
  reasonTags: text("reason_tags").notNull(),
  otherReason: text("other_reason"),
  songTitle: text("song_title"),
  songArtist: text("song_artist"),
  songAlbum: text("song_album"),
  createdAt: integer("created_at").notNull(),
  reviewStatus: text("review_status").notNull().default("pending"),
}, table => [
  index("feedback_participant_created_idx").on(table.participantId, table.createdAt),
  index("feedback_comparison_idx").on(table.comparisonId),
]);

export const comparisonChoices = sqliteTable("comparison_choices", {
  protocolVersion:text("protocol_version").notNull().default("legacy-v1"),
  id: text("id").primaryKey(),
  participantId: text("participant_id").notNull(),
  testMode: text("test_mode").notNull(),
  headphoneType: text("headphone_type").notNull(),
  targetAId: text("target_a_id").notNull(),
  targetBId: text("target_b_id").notNull(),
  result: text("result").notNull(),
  songTitle: text("song_title"),
  songArtist: text("song_artist"),
  songAlbum: text("song_album"),
  createdAt: integer("created_at").notNull(),
}, table => [index("comparison_choices_participant_idx").on(table.participantId, table.createdAt)]);

export const suggestions = sqliteTable("suggestions", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  artist: text("artist").notNull(),
  album: text("album").notNull().default(""),
  recordingId: text("recording_id").notNull().default(""),
  note: text("note").notNull().default(""),
  createdAt: integer("created_at").notNull(),
});

export const musicVotes = sqliteTable("music_votes", {
  userId: text("user_id").notNull(),
  trackUrl: text("track_url").notNull(),
  choice: text("choice").notNull(),
  userEmail: text("user_email").notNull(),
  userName: text("user_name").notNull(),
  updatedAt: integer("updated_at").notNull(),
}, table => [primaryKey({ columns: [table.userId, table.trackUrl] }), index("music_votes_track_idx").on(table.trackUrl)]);

// These tables are also used by raw SQL in the edge and write gate. Keep them
// in the schema so future generated migrations do not propose dropping them.
export const publicWriteLimits = sqliteTable("public_write_limits", {
  key: text("key").primaryKey().notNull(),
  windowStart: integer("window_start").notNull(),
  count: integer("count").notNull(),
  expiresAt: integer("expires_at").notNull(),
}, table => [index("public_write_limits_expiry_idx").on(table.expiresAt)]);

export const publicWritePenalties = sqliteTable("public_write_penalties", {
  key: text("key").primaryKey().notNull(),
  level: integer("level").notNull(),
  hits: integer("hits").notNull(),
  blockedUntil: integer("blocked_until").notNull(),
  lastEscalatedAt: integer("last_escalated_at").notNull(),
  expiresAt: integer("expires_at").notNull(),
});

export const privateTesterInvites = sqliteTable("private_tester_invites", {
  id: text("id").primaryKey().notNull(),
  label: text("label").notNull(),
  codeHash: text("code_hash").notNull().unique(),
  createdAt: integer("created_at").notNull(),
  codeExpiresAt: integer("code_expires_at").notNull(),
  redeemedAt: integer("redeemed_at"),
  sessionHash: text("session_hash").unique(),
  sessionExpiresAt: integer("session_expires_at"),
  revokedAt: integer("revoked_at"),
}, table => [index("private_tester_invites_session_idx").on(table.sessionHash)]);

// Append-only review history. Original submissions and one-use trial IDs remain intact.
export const moderationEvents = sqliteTable("moderation_events", {
  sequence: integer("sequence").primaryKey({ autoIncrement: true }),
  recordKind: text("record_kind").notNull(),
  recordId: text("record_id").notNull(),
  action: text("action").notNull(),
  reason: text("reason").notNull(),
  actor: text("actor").notNull(),
  createdAt: integer("created_at").notNull(),
}, table => [index("moderation_record_idx").on(table.recordKind, table.recordId, table.sequence)]);

export const privacyAccounts = sqliteTable("privacy_accounts", {
  subjectId: text("subject_id").primaryKey(),
  submissionsEnabled: integer("submissions_enabled").notNull().default(0),
  shareMusic: integer("share_music").notNull().default(0),
  agreementVersion: text("agreement_version"),
  agreedAt: integer("agreed_at"),
  withdrawnAt: integer("withdrawn_at"),
  activityMonitoringEnabled: integer("activity_monitoring_enabled").notNull().default(0),
  activityMonitoringVersion: text("activity_monitoring_version"),
  activityMonitoringAgreedAt: integer("activity_monitoring_agreed_at"),
  activityMonitoringWithdrawnAt: integer("activity_monitoring_withdrawn_at"),
});
// Identifiable, user-opted-in first-party activity only. No raw URL query,
// typed content, IP address, device fingerprint, audio, or general clickstream.
export const activityEvents = sqliteTable("activity_events", {
  id: text("id").primaryKey(),
  subjectId: text("subject_id").notNull(),
  sessionId: text("session_id").notNull(),
  eventType: text("event_type").notNull(),
  route: text("route").notNull(),
  shootoutTab: text("shootout_tab"),
  testMode: text("test_mode"),
  testActive: integer("test_active").notNull().default(0),
  createdAt: integer("created_at").notNull(),
}, table => [
  index("activity_events_subject_created_idx").on(table.subjectId, table.createdAt),
  index("activity_events_session_created_idx").on(table.sessionId, table.createdAt),
]);
export const privacySessions = sqliteTable("privacy_sessions", {
  tokenHash: text("token_hash").primaryKey(),
  subjectId: text("subject_id").notNull(),
  expiresAt: integer("expires_at").notNull(),
}, table => [index("privacy_sessions_expires_at_idx").on(table.expiresAt)]);
export const browserOwnershipCodes = sqliteTable("browser_ownership_codes", {
  sessionHash: text("session_hash").primaryKey().notNull().references(() => privacySessions.tokenHash, { onDelete: "cascade" }),
  codeHash: text("code_hash").notNull().unique(),
  expiresAt: integer("expires_at").notNull(),
}, table => [index("browser_ownership_codes_expiry_idx").on(table.expiresAt)]);
export const submissionOwners = sqliteTable("submission_owners", {
  recordKind: text("record_kind").notNull(), recordId: text("record_id").notNull(),
  subjectId: text("subject_id").notNull(), sessionHash: text("session_hash").notNull(),
}, table => [primaryKey({ columns: [table.recordKind, table.recordId] }), index("submission_owner_subject_idx").on(table.subjectId)]);
export const privacyErasureScope = sqliteTable("privacy_erasure_scope", {
  recordKind: text("record_kind").notNull(), recordId: text("record_id").notNull(),
}, table => [primaryKey({ columns: [table.recordKind, table.recordId] })]);

// Admin-only date/category totals; never store identity or erased-record linkage.
export const deletionDailyTotals = sqliteTable("deletion_daily_totals", {
  day: text("day").notNull(), recordKind: text("record_kind").notNull(),
  deletedCount: integer("deleted_count").notNull(),
}, table => [primaryKey({ columns: [table.day, table.recordKind] }),
  check("deletion_totals_positive", sql`${table.deletedCount} > 0`),
  check("deletion_totals_kind", sql`${table.recordKind} IN ('vote','open','run','feedback','measurement','export','target','suggestion','trial','music','measurement_file_chunk','admin_note')`),
]);

// No participant IDs, vote IDs, fingerprints, per-user hashes or source membership lists.
export const statisticsArchive = sqliteTable("statistics_archive", {
  year: integer("year").primaryKey().notNull(), methodology: text("methodology").notNull(), payload: text("payload").notNull(),
}, table=>[
  check("archive_supported_year",sql`${table.year} IN (2026,2027,2028)`),
  check("archive_method",sql`${table.methodology}='bounded-geometric-v1'`),
  check("archive_payload_json",sql`json_valid(${table.payload})`),
]);
export const archiveSourceRevision = sqliteTable("archive_source_revision", {
  id: integer("id").primaryKey().notNull(), revision: integer("revision").notNull(),
}, table=>[check("archive_revision_singleton",sql`${table.id}=1`)]);

export const archiveStudies = sqliteTable("archive_studies", {
 id:text("id").primaryKey().notNull(), targetA:text("target_a").notNull(), targetB:text("target_b").notNull(),
 mode:text("mode").notNull(), headphoneType:text("headphone_type").notNull(), startAt:integer("start_at").notNull(), endAt:integer("end_at").notNull(),
 noticeVersion:text("notice_version").notNull(),methodology:text("methodology").notNull(),
 sourceMode:text("source_mode").notNull().default("prospective"),sealAfter:integer("seal_after"),
},table=>[uniqueIndex("archive_studies_query_unique").on(table.targetA,table.targetB,table.mode,table.headphoneType,table.startAt,table.endAt),
check("archive_study_mode",sql`${table.mode} IN ('blind','bring')`),check("archive_study_headphone",sql`${table.headphoneType} IN ('ie','oe')`),check("archive_study_window",sql`${table.endAt}>${table.startAt}`)]);
export const archiveReleases = sqliteTable("archive_releases", {
 sequence:integer("sequence").primaryKey().notNull(), studyId:text("study_id").notNull().unique("archive_releases_study_id_unique").references(()=>archiveStudies.id),payload:text("payload").notNull(),
},table=>[check("archive_release_nonnegative",sql`${table.sequence}>=0`),check("archive_release_json",sql`json_valid(${table.payload})`)]);

// Private verification/permission records: erased with their linked source/account.
export const legacyReviewRequests = sqliteTable("legacy_review_requests", {
 id:text("id").primaryKey().notNull(),subjectId:text("subject_id").notNull(),recordKind:text("record_kind").notNull(),recordId:text("record_id").notNull(),
 message:text("message").notNull(),status:text("status").notNull().default("pending"),adminReason:text("admin_reason"),createdAt:integer("created_at").notNull(),reviewedAt:integer("reviewed_at"),
},t=>[index("legacy_requests_subject_idx").on(t.subjectId),check("legacy_request_status",sql`${t.status} IN ('pending','approved','rejected')`),check("legacy_request_kind",sql`${t.recordKind} IN ('vote','open','run')`)]);
export const legacyRecordVerifications = sqliteTable("legacy_record_verifications", {
 recordKind:text("record_kind").notNull(),recordId:text("record_id").notNull(),subjectId:text("subject_id").notNull(),requestId:text("request_id").notNull().references(()=>legacyReviewRequests.id,{onDelete:"cascade"}),
},t=>[primaryKey({columns:[t.recordKind,t.recordId]}),index("legacy_verified_subject_idx").on(t.subjectId)]);
export const retrospectivePermissions = sqliteTable("retrospective_permissions", {
 studyId:text("study_id").notNull().references(()=>archiveStudies.id),subjectId:text("subject_id").notNull(),enabled:integer("enabled").notNull().default(0),noticeVersion:text("notice_version").notNull(),agreedAt:integer("agreed_at").notNull(),withdrawnAt:integer("withdrawn_at"),
},t=>[primaryKey({columns:[t.studyId,t.subjectId]}),check("retrospective_permission_enabled",sql`${t.enabled} IN (0,1)`)]);

export const comparisonRecords = sqliteTable("comparison_records", {
 recordKind: text("record_kind").notNull(), recordId: text("record_id").notNull(), comparisonId: text("comparison_id").notNull(),
}, table => [primaryKey({columns:[table.recordKind,table.recordId]}),index("comparison_records_group_idx").on(table.comparisonId)]);

export const rankingRevision = sqliteTable("ranking_revision", { id:integer("id").primaryKey(), revision:integer("revision").notNull() });

// Explicit browser linking; all browsers retain one invitation/account identity.
export const privateTesterDevices = sqliteTable("private_tester_devices", {
  sessionHash: text("session_hash").primaryKey(),
  inviteId: text("invite_id").notNull(),
  dataTokenHash: text("data_token_hash").notNull(),
  createdAt: integer("created_at").notNull(),
  expiresAt: integer("expires_at").notNull(),
}, table => [index("tester_devices_invite_idx").on(table.inviteId)]);
export const browserPairings = sqliteTable("browser_pairings", {
  codeHash: text("code_hash").primaryKey(),
  inviteId: text("invite_id").notNull(),
  sourceHash: text("source_hash").notNull(),
  claimHash: text("claim_hash").unique(),
  confirmation: text("confirmation"),
  state: text("state").notNull().default("waiting"),
  transferPayload: text("transfer_payload"),
  payloadHash: text("payload_hash"),
  replacementAccepted: integer("replacement_accepted").notNull().default(0),
  syncMode: text("sync_mode").notNull().default("legacy"),
  deviceLabel: text("device_label"),
  browserName: text("browser_name"),
  approvalVersion: text("approval_version"),
  createdAt: integer("created_at").notNull(),
  expiresAt: integer("expires_at").notNull(),
}, table => [index("browser_pairings_invite_idx").on(table.inviteId)]);

// Site-wide admission mode; existing ownership, consent and private media stay intact.
export const siteAccessSettings = sqliteTable("site_access_settings", {
  id: integer("id").primaryKey(),
  invitesEnabled: integer("invites_enabled").notNull().default(0),
});

// Optional account-level nickname; never an authentication credential.
export const listenerNicknames = sqliteTable("listener_nicknames", {
  subjectId: text("subject_id").primaryKey().references(() => privacyAccounts.subjectId, { onDelete: "cascade" }),
  nickname: text("nickname").notNull(),
});

export const eqPresetReactions = sqliteTable("eq_preset_reactions", {
  id: text("id").primaryKey().notNull(),
  subjectId: text("subject_id").notNull().references(() => privacyAccounts.subjectId, { onDelete: "cascade" }),
  modelId: text("model_id").notNull(),
  presetId: text("preset_id").notNull(),
  presetVersion: text("preset_version").notNull(),
  choice: text("choice").notNull(),
  createdAt: integer("created_at").notNull(),
}, table => [
  uniqueIndex("eq_preset_reactions_version_subject_idx").on(table.modelId, table.presetId, table.presetVersion, table.subjectId),
  index("eq_preset_reactions_subject_idx").on(table.subjectId),
  check("eq_preset_reaction_choice", sql`${table.choice} IN ('up', 'down')`),
]);

export const earPracticeProfiles = sqliteTable("ear_practice_profiles", {
  subjectId: text("subject_id").primaryKey().references(() => privacyAccounts.subjectId, { onDelete: "cascade" }),
  username: text("username"),
  publicCredit: integer("public_credit").notNull().default(0),
  clearedAt: integer("cleared_at").notNull().default(0),
}, table => [uniqueIndex("ear_practice_username_idx").on(sql`lower(${table.username})`)]);

export const earPracticeScores = sqliteTable("ear_practice_scores", {
  subjectId: text("subject_id").notNull().references(() => earPracticeProfiles.subjectId, { onDelete: "cascade" }),
  protocol: text("protocol").notNull(),
  furthest: integer("furthest").notNull().default(0),
  correct: integer("correct").notNull(),
  attempts: integer("attempts").notNull(),
  accuracySum: real("accuracy_sum").notNull().default(0),
  consentVersion: text("consent_version").notNull(),
  createdAt: integer("created_at").notNull(),
}, table => [
  primaryKey({ columns: [table.subjectId, table.protocol] }),
  index("ear_practice_rank_idx").on(table.protocol, sql`${table.furthest} DESC`),
  check("ear_practice_furthest", sql`${table.furthest} BETWEEN 0 AND 100`),
  check("ear_practice_correct", sql`${table.correct} >= 0 AND ${table.correct} <= ${table.attempts}`),
  check("ear_practice_attempts", sql`${table.attempts} > 0`),
  check("ear_practice_accuracy", sql`${table.accuracySum} >= 0 AND ${table.accuracySum} <= 100 * ${table.attempts}`),
]);

export const earPracticeSets = sqliteTable("ear_practice_sets", {
  subjectId: text("subject_id").primaryKey().references(() => earPracticeProfiles.subjectId, { onDelete: "cascade" }),
  id: text("id").notNull(),
  protocol: text("protocol").notNull(),
  stage: integer("stage").notNull(),
  bands: text("bands").notNull(),
  answer: text("answer"),
  createdAt: integer("created_at").notNull(),
}, table => [
  check("ear_practice_set_stage", sql`${table.stage} BETWEEN 1 AND 100`),
]);

// Optional adaptive-discovery research, deliberately separate from ranking inputs.
export const personalResearchPermissions = sqliteTable("personal_research_permissions", {
  subjectId:text("subject_id").primaryKey().references(()=>privacyAccounts.subjectId,{onDelete:"cascade"}),
  enabled:integer("enabled").notNull().default(0), noticeVersion:text("notice_version").notNull(),
  consentToken:text("consent_token").notNull(), updatedAt:integer("updated_at").notNull(),
},table=>[check("personal_permission_enabled",sql`${table.enabled} IN (0,1)`)]);
export const personalResearchChoices = sqliteTable("personal_research_choices", {
  id:text("id").primaryKey(), subjectId:text("subject_id").notNull().references(()=>privacyAccounts.subjectId,{onDelete:"cascade"}),
  consentToken:text("consent_token").notNull(), noticeVersion:text("notice_version").notNull(),
  targetAId:text("target_a_id").notNull(),targetBId:text("target_b_id").notNull(),
  result:text("result").notNull(),headphoneType:text("headphone_type").notNull(),setupFingerprint:text("setup_fingerprint").notNull(),
  recordingId:text("recording_id").notNull(),playbackJson:text("playback_json").notNull(),selectionJson:text("selection_json").notNull(),
  phase:text("phase").notNull(),roundNumber:integer("round_number").notNull(),protocolVersion:text("protocol_version").notNull(),schedulerVersion:text("scheduler_version").notNull(),createdAt:integer("created_at").notNull(),
},table=>[index("personal_research_subject_created").on(table.subjectId,table.createdAt),check("personal_result",sql`${table.result} IN ('a','b','tie')`),check("personal_category",sql`${table.headphoneType} IN ('ie','oe')`),check("personal_phase",sql`${table.phase} IN ('explore','confirm')`),check("personal_pair_distinct",sql`${table.targetAId} != ${table.targetBId}`)]);

export const personalResearchDeletionTotals = sqliteTable("personal_research_deletion_totals", {day:text("day").primaryKey(),deletedCount:integer("deleted_count").notNull()},table=>[check("personal_deletion_positive",sql`${table.deletedCount}>0`)]);
// Optional Guided tuning research: one record per shared session (manual migration 0052).
export const guidedTuningSessions = sqliteTable("guided_tuning_sessions", {
  id:text("id").primaryKey(),protocol:text("protocol").notNull(),noticeVersion:text("notice_version").notNull(),startLabel:text("start_label").notNull(),
  record:text("record").notNull(),createdAt:integer("created_at").notNull(),updatedAt:integer("updated_at").notNull(),
},t=>[check("guided_tuning_record_json",sql`json_valid(${t.record})`)]);
export const guidedTuningDeletionTotals = sqliteTable("guided_tuning_deletion_totals", {day:text("day").primaryKey(),deletedCount:integer("deleted_count").notNull()},table=>[check("guided_tuning_deletion_positive",sql`${table.deletedCount}>0`)]);

// One owner-controlled ordinary participant identity. Public projection is opt-in per entry.
export const ownerPublicProfiles = sqliteTable("owner_public_profiles", {
  slug:text("slug").primaryKey(),subjectId:text("subject_id").notNull().unique().references(()=>privacyAccounts.subjectId,{onDelete:"cascade"}),
  inviteId:text("invite_id").notNull().unique(),policyAt:integer("policy_at").notNull(),createdAt:integer("created_at").notNull(),
},t=>[check("owner_profile_reserved_slug",sql`${t.slug}='yinyangeq'`)]);
export const ownerProfileSnapshots = sqliteTable("owner_profile_snapshots", {
  id:text("id").primaryKey(),profileSlug:text("profile_slug").notNull().references(()=>ownerPublicProfiles.slug,{onDelete:"cascade"}),
  label:text("label").notNull(),payload:text("payload").notNull(),createdAt:integer("created_at").notNull(),
},t=>[check("owner_snapshot_json",sql`json_valid(${t.payload})`)]);
export const ownerProfileGrants = sqliteTable("owner_profile_grants", {
  id:text("id").primaryKey(),profileSlug:text("profile_slug").notNull().references(()=>ownerPublicProfiles.slug,{onDelete:"cascade"}),
  tokenHash:text("token_hash").notNull().unique(),label:text("label").notNull(),snapshotId:text("snapshot_id").references(()=>ownerProfileSnapshots.id,{onDelete:"cascade"}),
  claimHash:text("claim_hash").unique(),deviceId:text("device_id"),completedAt:integer("completed_at"),activationNonce:text("activation_nonce"),
  createdAt:integer("created_at").notNull(),expiresAt:integer("expires_at").notNull(),usedAt:integer("used_at"),cancelledAt:integer("cancelled_at"),
});
export const ownerProfileDevices = sqliteTable("owner_profile_devices", {
  id:text("id").primaryKey(),profileSlug:text("profile_slug").notNull().references(()=>ownerPublicProfiles.slug,{onDelete:"cascade"}),
  sessionHash:text("session_hash").unique(),label:text("label").notNull(),createdAt:integer("created_at").notNull(),revokedAt:integer("revoked_at"),
});
export const ownerProfileEntries = sqliteTable("owner_profile_entries", {
  id:text("id").primaryKey(),profileSlug:text("profile_slug").notNull().references(()=>ownerPublicProfiles.slug,{onDelete:"cascade"}),
  recordKind:text("record_kind").notNull(),recordId:text("record_id").notNull(),state:text("state").notNull().default("draft"),
  payload:text("payload").notNull(),sourceHash:text("source_hash").notNull(),createdAt:integer("created_at").notNull(),publishedAt:integer("published_at"),
},t=>[uniqueIndex("owner_profile_record_unique").on(t.profileSlug,t.recordKind,t.recordId),check("owner_entry_state",sql`${t.state} IN ('draft','published','hidden')`),check("owner_entry_json",sql`json_valid(${t.payload})`)]);
export const ownerHistoryClaims = sqliteTable("owner_history_claims", {
  id:text("id").primaryKey(),profileSlug:text("profile_slug").notNull().references(()=>ownerPublicProfiles.slug,{onDelete:"cascade"}),
  codeHash:text("code_hash").notNull().unique(),sourceSubject:text("source_subject").notNull(),sourceSession:text("source_session").notNull(),
  evidence:text("evidence").notNull(),createdAt:integer("created_at").notNull(),expiresAt:integer("expires_at").notNull(),completedAt:integer("completed_at"),
},t=>[check("owner_history_evidence_json",sql`json_valid(${t.evidence})`)]);
export const ownerHistoryTransferScope = sqliteTable("owner_history_transfer_scope", {
  batchId:text("batch_id").notNull(),recordKind:text("record_kind").notNull(),recordId:text("record_id").notNull(),
  newRecordId:text("new_record_id").notNull(),fromSubject:text("from_subject").notNull(),toSubject:text("to_subject").notNull(),
},t=>[primaryKey({columns:[t.batchId,t.recordKind,t.recordId]})]);
export const ownerProfileEvents = sqliteTable("owner_profile_events", {
  id:text("id").primaryKey(),profileSlug:text("profile_slug").notNull().references(()=>ownerPublicProfiles.slug,{onDelete:"cascade"}),
  recordKind:text("record_kind").notNull(),recordId:text("record_id").notNull(),action:text("action").notNull(),payload:text("payload").notNull().default("{}"),createdAt:integer("created_at").notNull(),
},t=>[index("owner_events_source_idx").on(t.profileSlug,t.recordKind,t.recordId),index("owner_events_time_idx").on(t.profileSlug,t.createdAt),check("owner_event_json",sql`json_valid(${t.payload})`)]);

export const rankingChangeDays = sqliteTable("ranking_change_days", {day:text("day").notNull(),reason:text("reason").notNull(),methodVersion:text("method_version").notNull()},table=>[primaryKey({columns:[table.day,table.reason,table.methodVersion]})]);

// Prospective community permission is separate from private-only Personal consent.
export const communityPersonalPermissions = sqliteTable("community_personal_permissions", {
  subjectId:text("subject_id").primaryKey().references(()=>privacyAccounts.subjectId,{onDelete:"cascade"}),
  enabled:integer("enabled").notNull().default(0), noticeVersion:text("notice_version").notNull(),
  consentToken:text("consent_token").notNull(), updatedAt:integer("updated_at").notNull(),
},table=>[check("community_permission_enabled",sql`${table.enabled} IN (0,1)`)]);
export const communityPersonalChoices = sqliteTable("community_personal_choices", {
  id:text("id").primaryKey(), subjectId:text("subject_id").notNull().references(()=>privacyAccounts.subjectId,{onDelete:"cascade"}),
  consentToken:text("consent_token").notNull(), noticeVersion:text("notice_version").notNull(),
  targetAId:text("target_a_id").notNull(),targetBId:text("target_b_id").notNull(),
  result:text("result").notNull(),headphoneType:text("headphone_type").notNull(),setupFingerprint:text("setup_fingerprint").notNull(),
  recordingId:text("recording_id").notNull(),playbackJson:text("playback_json").notNull(),selectionJson:text("selection_json").notNull(),
  phase:text("phase").notNull(),roundNumber:integer("round_number").notNull(),protocolVersion:text("protocol_version").notNull(),schedulerVersion:text("scheduler_version").notNull(),createdAt:integer("created_at").notNull(),
},table=>[index("community_personal_subject_created").on(table.subjectId,table.createdAt),check("community_result",sql`${table.result} IN ('a','b','tie')`),check("community_category",sql`${table.headphoneType} IN ('ie','oe')`),check("community_phase",sql`${table.phase} IN ('explore','confirm')`),check("community_pair_distinct",sql`${table.targetAId} != ${table.targetBId}`)]);

export const communityPersonalDeletionTotals = sqliteTable("community_personal_deletion_totals", {day:text("day").primaryKey(),deletedCount:integer("deleted_count").notNull()},table=>[check("community_deletion_positive",sql`${table.deletedCount}>0`)]);


export const communityCatalogs = sqliteTable("community_catalogs", {id:text("id").primaryKey(),period:text("period").notNull(),headphoneType:text("headphone_type").notNull(),catalogJson:text("catalog_json").notNull(),musicJson:text("music_json").notNull(),methodVersion:text("method_version").notNull()},t=>[uniqueIndex("community_catalog_period_type").on(t.period,t.headphoneType)]);
export const communityReferenceBlocks = sqliteTable("community_reference_blocks",{id:text("id").primaryKey(),subjectId:text("subject_id").notNull().references(()=>privacyAccounts.subjectId,{onDelete:"cascade"}),catalogId:text("catalog_id").notNull().references(()=>communityCatalogs.id),consentToken:text("consent_token").notNull(),noticeVersion:text("notice_version").notNull(),setupFingerprint:text("setup_fingerprint").notNull(),createdAt:integer("created_at").notNull()},t=>[uniqueIndex("community_one_block_account_catalog").on(t.subjectId,t.catalogId)]);
export const communityReferenceAssignments = sqliteTable("community_reference_assignments",{id:text("id").primaryKey(),blockId:text("block_id").notNull().references(()=>communityReferenceBlocks.id,{onDelete:"cascade"}),ordinal:integer("ordinal").notNull(),pairIndex:integer("pair_index").notNull(),pairProbability:real("pair_probability").notNull(),sideProbability:real("side_probability").notNull(),targetAId:text("target_a_id").notNull(),targetBId:text("target_b_id").notNull(),recordingId:text("recording_id").notNull(),recordingProbability:real("recording_probability").notNull(),recordingVersion:text("recording_version"),result:text("result"),playbackJson:text("playback_json"),answeredAt:integer("answered_at")},t=>[uniqueIndex("community_assignment_ordinal").on(t.blockId,t.ordinal)]);
export const communityModeration=sqliteTable("community_moderation",{recordKind:text("record_kind").notNull(),recordId:text("record_id").notNull(),excluded:integer("excluded").notNull(),note:text("note").notNull()},t=>[primaryKey({columns:[t.recordKind,t.recordId]})]);

export const ownerAccountSync = sqliteTable("owner_account_sync", {
 profileSlug:text("profile_slug").primaryKey().references(()=>ownerPublicProfiles.slug,{onDelete:"cascade"}),epoch:text("epoch").notNull(),revision:integer("revision").notNull().default(0),initialized:integer("initialized").notNull().default(0),payload:text("payload").notNull().default("{}"),updatedAt:integer("updated_at").notNull(),
},t=>[check("owner_sync_revision",sql`${t.revision}>=0`),check("owner_sync_initialized",sql`${t.initialized} IN(0,1)`),check("owner_sync_json",sql`json_valid(${t.payload})`)]);

export const accountSyncPermissions = sqliteTable("account_sync_permissions", {subjectId:text("subject_id").primaryKey().references(()=>privacyAccounts.subjectId,{onDelete:"cascade"}),enabled:integer("enabled").notNull().default(0),noticeVersion:text("notice_version").notNull(),consentSource:text("consent_source").notNull(),agreedAt:integer("agreed_at"),updatedAt:integer("updated_at").notNull()});
export const accountBrowserSync=sqliteTable("account_browser_sync",{subjectId:text("subject_id").primaryKey().references(()=>privacyAccounts.subjectId,{onDelete:"cascade"}),epoch:text("epoch").notNull(),revision:integer("revision").notNull().default(0),initialized:integer("initialized").notNull().default(0),payload:text("payload").notNull().default("{}"),updatedAt:integer("updated_at").notNull()});
export const accountDeviceStatus=sqliteTable("account_device_status",{id:text("id").primaryKey(),sessionHash:text("session_hash").notNull().unique().references(()=>privateTesterDevices.sessionHash,{onDelete:"cascade"}),label:text("label").notNull().default("Unnamed device"),browserName:text("browser_name").notNull().default(""),notes:text("notes").notNull().default(""),syncEnabled:integer("sync_enabled").notNull().default(1),epoch:text("epoch"),revision:integer("revision"),dataDigest:text("data_digest"),consentStamp:text("consent_stamp"),state:text("state"),checkedAt:integer("checked_at")});

// Segmented private saved data; current committed versions have no age-based expiry.
export const accountSyncVersions=sqliteTable("account_sync_versions",{id:text("id").primaryKey(),subjectId:text("subject_id").notNull().references(()=>privacyAccounts.subjectId,{onDelete:"cascade"}),deviceId:text("device_id").notNull(),epoch:text("epoch").notNull(),baseRevision:integer("base_revision").notNull(),manifest:text("manifest").notNull(),createdAt:integer("created_at").notNull(),committedAt:integer("committed_at")},t=>[index("account_sync_versions_subject").on(t.subjectId)]);
export const accountSyncEntries=sqliteTable("account_sync_entries",{versionId:text("version_id").notNull().references(()=>accountSyncVersions.id,{onDelete:"cascade"}),storageKey:text("storage_key").notNull(),entryIndex:integer("entry_index").notNull(),partCount:integer("part_count").notNull(),contentHash:text("content_hash"),sourceIds:text("source_ids").notNull().default("[]"),ownerKind:text("owner_kind"),ownerId:text("owner_id")},t=>[primaryKey({columns:[t.versionId,t.storageKey,t.entryIndex]})]);
export const accountSyncParts=sqliteTable("account_sync_parts",{versionId:text("version_id").notNull(),storageKey:text("storage_key").notNull(),entryIndex:integer("entry_index").notNull(),partIndex:integer("part_index").notNull(),payload:text("payload").notNull()},t=>[primaryKey({columns:[t.versionId,t.storageKey,t.entryIndex,t.partIndex]}),foreignKey({columns:[t.versionId,t.storageKey,t.entryIndex],foreignColumns:[accountSyncEntries.versionId,accountSyncEntries.storageKey,accountSyncEntries.entryIndex]}).onDelete("cascade")]);

/** A participant's request to take their approved target out of public rankings; the owner decides. */
export const targetRemovalRequests = sqliteTable("target_removal_requests", {
  id: text("id").primaryKey().notNull(),
  targetId: text("target_id").notNull(),
  subjectId: text("subject_id").notNull(),
  message: text("message").notNull().default(""),
  status: text("status").notNull().default("pending"),
  adminNote: text("admin_note"),
  createdAt: integer("created_at").notNull(),
  resolvedAt: integer("resolved_at"),
}, table => [
  uniqueIndex("target_removal_open_idx").on(table.targetId).where(sql`${table.status} = 'pending'`),
  index("target_removal_subject_idx").on(table.subjectId),
  check("target_removal_status", sql`${table.status} IN ('pending','done','declined')`),
]);

// Anonymous shareable shootouts (migration 0041). Runs carry no identifiers.
export const embedShootouts = sqliteTable("embed_shootouts", {
  id: text("id").primaryKey(), manageHash: text("manage_hash").notNull(), title: text("title").notNull(), targetIds: text("target_ids").notNull(),
  createdAt: integer("created_at").notNull(), expiresAt: integer("expires_at").notNull(),
  ownerShare: integer("owner_share").notNull().default(0), ownerShareAt: integer("owner_share_at"), ownerShareNotice: text("owner_share_notice"),
}, table => [index("embed_shootouts_expires").on(table.expiresAt), check("embed_owner_share", sql`${table.ownerShare} IN (0,1)`), check("embed_target_ids_json", sql`json_valid(${table.targetIds})`)]);
export const embedShootoutRuns = sqliteTable("embed_shootout_runs", {
  id: text("id").primaryKey(), shootoutId: text("shootout_id").notNull().references(() => embedShootouts.id, { onDelete: "cascade" }),
  hour: integer("hour").notNull(), listenerKind: text("listener_kind").notNull(), sighted: integer("sighted").notNull().default(0), picks: text("picks").notNull(),
}, table => [index("embed_shootout_runs_shootout").on(table.shootoutId, table.hour), check("embed_run_kind", sql`${table.listenerKind} IN ('headphones','iem','speakers','other','unknown')`), check("embed_run_sighted", sql`${table.sighted} IN (0,1)`), check("embed_run_picks_json", sql`json_valid(${table.picks})`)]);

export const companionLibraryGrants = sqliteTable("companion_library_grants", {
  challenge: text("challenge").primaryKey(),
  subjectId: text("subject_id").notNull(),
  accessHash: text("access_hash").notNull(),
  sessionHash: text("session_hash").notNull(),
  deviceId: text("device_id").notNull().references(()=>accountDeviceStatus.id,{onDelete:"cascade"}),
  expiresAt: integer("expires_at").notNull(),
  personalRanks: integer("personal_ranks").notNull().default(0),
  name: text("name").notNull().default(""),
  linkedAt: integer("linked_at").notNull().default(0),
}, table => [index("companion_grants_subject").on(table.subjectId, table.expiresAt),
  check("companion_personal_ranks_scope",sql`${table.personalRanks} IN (0, 1)`)]);

export const companionPresetHistory = sqliteTable("companion_preset_history", {
  id:text("id").primaryKey(),subjectId:text("subject_id").notNull().references(()=>privacyAccounts.subjectId,{onDelete:"cascade"}),
  model:text("model").notNull(),name:text("name").notNull(),kind:text("kind").notNull(),
  mainName:text("main_name").notNull(),matchName:text("match_name").notNull(),
  mainEq:text("main_eq").notNull(),channelMatch:text("channel_match").notNull(),savedAt:integer("saved_at").notNull()
},table=>[index("companion_history_account").on(table.subjectId,table.savedAt,table.id)]);

export const syncRecoveryAccounts = sqliteTable("sync_recovery_accounts", {
  syncId: text("sync_id").primaryKey().notNull(),
  subjectId: text("subject_id").notNull().unique().references(() => privacyAccounts.subjectId, { onDelete: "cascade" }),
  inviteId: text("invite_id").notNull().unique().references(() => privateTesterInvites.id, { onDelete: "cascade" }),
});

export const syncRecoveryPasskeys = sqliteTable("sync_recovery_passkeys", {
  credentialId: text("credential_id").primaryKey().notNull(),
  syncId: text("sync_id").notNull().references(() => syncRecoveryAccounts.syncId, { onDelete: "cascade" }),
  publicKey: text("public_key").notNull(),
  counter: integer("counter").notNull(),
  label: text("label").notNull(),
  createdAt: integer("created_at").notNull(),
}, table => [
  index("sync_recovery_passkeys_account").on(table.syncId),
  check("sync_recovery_passkeys_counter", sql`${table.counter} >= 0`),
]);

export const syncRecoveryCodes = sqliteTable("sync_recovery_codes", {
  syncId: text("sync_id").primaryKey().notNull().references(() => syncRecoveryAccounts.syncId, { onDelete: "cascade" }),
  codeHash: text("code_hash").notNull(),
});

export const syncRecoveryChallenges = sqliteTable("sync_recovery_challenges", {
  challenge: text("challenge").primaryKey().notNull(),
  purpose: text("purpose", { enum: ["register", "recover"] }).notNull(),
  syncId: text("sync_id").notNull(),
  browserHash: text("browser_hash"),
  expiresAt: integer("expires_at").notNull(),
}, table => [
  index("sync_recovery_challenges_expiry").on(table.expiresAt),
  check("sync_recovery_challenges_purpose", sql`${table.purpose} IN ('register', 'recover')`),
]);
