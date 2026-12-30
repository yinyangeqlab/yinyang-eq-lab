import type { ReactNode } from "react";
import {env} from "cloudflare:workers";
import {COMMUNITY_NOTICE} from "@/lib/community-notice";
import {DATA_CHOICES} from "@/lib/data-choices";
import {invitesEnabled} from "@/lib/invite-settings.mjs";
import "../my-data/style.css";
import { VOTE_DATA_NOTICE_VERSION } from "@/lib/vote-data-notice";
import { GUIDED_RESEARCH_CURVE_POINTS } from "@/lib/guided-research";
import { SAVED_EQ_AGREEMENT_FROM, SAVED_EQ_NOTICE_VERSION } from "@/lib/saved-eq-notice";
import { GUIDED_AGREEMENT_FROM, GUIDED_RESEARCH_NOTICE_VERSION } from "@/lib/guided-research-notice";

/** Every section after the summary, in page order. The contents list and the headings both come from here. */
const SECTIONS = {
  "privacy-public-username": "Public username",
  "privacy-what-participation-involves": "What participation involves",
  "privacy-listening-test-records": "Listening-test records",
  "privacy-optional-contributions-and-music": "Optional contributions and music",
  "privacy-optional-activity-monitoring": DATA_CHOICES.monitoring.name,
  "privacy-long-term-retention": "Long-term retention",
  "privacy-delete-individual-submissions-or-all-linked-data": "Delete individual submissions or all linked data",
  "privacy-what-remains-after-deletion": "What remains after deletion",
  "privacy-optional-historical-review-and-retrospective-studies": "Optional historical review and retrospective studies",
  "privacy-personal-tournament": "Personal tournament",
  "privacy-personal-research-sharing-optional-community-pilot": `${DATA_CHOICES.personalResults.name} · optional Community pilot`,
  "privacy-guided-tuning": "Guided tuning runs",
  "privacy-saved-eqs": "EQs you save to My Collection",
  "privacy-optional-private-account-sync": DATA_CHOICES.privateSync.name,
  "privacy-participant-device-sync-status": "Participant device sync status",
  "privacy-optional-listener-nickname": "Optional listener nickname",
  "privacy-shareable-shootouts": "Shareable shootouts",
  "privacy-ear-practice": "Optional ranked listening challenge results",
  "privacy-linked-android-apps": "Linked Android apps",
  "privacy-android-reporting": "Optional Android bug reports",
  "privacy-access-storage-and-contact": "Access, storage and contact",
} as const;
function Section({ id, children }: { id: keyof typeof SECTIONS; children: ReactNode }) {
  return <section id={id}><h2>{SECTIONS[id]}</h2>{children}</section>;
}

export default async function PrivacyPage() {
  const invites = env.DB ? await invitesEnabled(env.DB).catch(() => null) : null;
  return <main className="my-data">
    {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- Use full-document navigation so access checks and unsaved-listening beforeunload guards run. */}
    <nav className="data-links"><a href="/">Home</a><a href="/listen">Compare</a><a href="/my-data">My Data</a></nav>
    <header>
      <h1>Privacy Notice</h1>
      <p>
        YinYang EQ is a personal, open source listening project operated from California, United States. Notice
        version: {VOTE_DATA_NOTICE_VERSION}
        .
      </p>
    </header>
    <nav className="privacy-contents" aria-label="Privacy Notice contents">
      {Object.entries(SECTIONS).map(([id, title]) => <a key={id} href={`#${id}`}>{title}</a>)}
    </nav>
    <section className="sound-guide">
      <h2>Your choices, at a glance</h2>
      <p>
        Sharing your listening results is optional. We ask once in each browser, and every listening and EQ tool works
        either way. {DATA_CHOICES.monitoring.name}, {DATA_CHOICES.songDetails.name}, {DATA_CHOICES.personalResults.name} and {DATA_CHOICES.privateSync.name} have
        separate controls. Every choice, {DATA_CHOICES.participation.name} included, starts off. “Enable all” switches on every
        option in the agreement, “Disable all” switches them off, and nothing is saved until you press “Confirm”. Individual research submissions are available to the site administrator;
        eligible comparisons can affect public rankings.
      </p>
      <p>
        Audio selected from your device stays there. Deliberately contributed measurement files and tuning downloads
        have their own disclosures. <a href="/my-data">My Data</a> lets you review choices and delete specified records.
        Stopping participation does not automatically delete earlier submissions. Finalized protected group statistics,
        backups and copies already exported have the limits explained below.
      </p>
    </section>
    <Section id="privacy-public-username">
      <p>
        Entering a public username links your approved target submissions and ranked ear training results, including
        earlier ones. It replaces your challenge alias. You can change or remove it in My Data across linked browsers.
        Removal unlinks target credits and gives existing scores an anonymous name. Your private nickname stays
        separate. Anonymous shootouts and private EQ exports stay private to their existing audiences.
      </p>
    </Section>
    <Section id="privacy-what-participation-involves">
      <p>
        Comparisons are collected only if you agree. If you choose not to share, the listening tools still work and your
        results stay in your browser, or in your own private Sync if you turn it on. Shared comparisons help build
        target-preference rankings and assess listening consistency. You can change your choice in My Data at any time.
        Withdrawal stops future collection and keeps the listening tools available; it does not automatically erase past
        submissions. Data-management controls remain available.
      </p>
      <p>
        We store submitted choices, compared targets, headphone type, playback segments and times, browser identifiers
        and verified sign-in ownership. Blind votes can affect public rankings. Qualifying blind ties also affect
        public rankings as half a preference for each target. Open Comparison results using site-approved targets,
        diagnostic listening checks and submitted descriptions are saved on the site for admin-only research. The admin
        can view individual records and moderate unreliable data with a recorded reason. Open Comparison results and
        checks where A and B use identical EQ are not shown publicly and do not affect public rankings. Comparison
        results involving targets not approved for shared tests stay in your browser and are not sent to the site for
        research. Song details from the Listening Pool accompany submitted comparisons. Finished <a href="#privacy-guided-tuning">Guided
        tuning runs</a> are saved for admin-only research and do not affect public rankings.
      </p>
    </Section>
    <Section id="privacy-listening-test-records">
      <p>
        Completed comparisons include their test-protocol version, playback intervals, headphone category,
        the selected measurement’s local ID, name, device and rig label, EQ-fit summaries and normalization status.
        When your own song downvotes take Listening Pool songs out of your song list, the comparison records how many were taken out, not which ones.
        It also records whether you picked the song or it was chosen at random, and whether left and right were swapped
        or a side’s polarity was inverted under Headphone Sides. Target-curve fingerprints record which
        versions were compared. These records are linked for deletion. The five-second requirement can be switched off
        without disabling comparison-data collection. We retain actual playback intervals and whether matching was
        required and completed. Eligible new Rapid Blind comparisons count toward the separate Free Listening ranking,
        even if five matched seconds were heard. Earlier free-listening records retain the use disclosed when they were
        collected. Personal Tournament choices are shared under {DATA_CHOICES.personalResults.name}. “Enable all” includes
        it. You can leave it out or turn it off later. Existing comparisons retain their earlier-protocol
        classification. Music files and original headphone-response files are not uploaded through ordinary listening
        comparisons.
      </p>
    </Section>
      <Section id="privacy-optional-contributions-and-music">
        <p>
          {DATA_CHOICES.songDetails.name} shares song tags and a file fingerprint from your own music. It is optional and off by default. Audio files used
          for listening stay on your device. Turning optional sharing off stops future sharing; use deletion controls to
          remove earlier submissions.
        </p>
        <p>
          Target uploads, music-library votes, suggestions, recorded tuning exports and measurement contributions are
          stored when you choose those actions. Exports are recorded only for public targets and the flat reference, and
          include the downloaded file, curve and tuning settings. Nothing is stored about an export for a private or
          imported target, or for one still in review.
          Original measurement files are uploaded only when you explicitly contribute them. Music-library choices and
          sign-in information may identify you to the admin. Free-text descriptions and contributed filenames may also
          contain personal information; avoid including sensitive details.
        </p>
        <p>
          When you react to a published EQ preset, we save your choice and the preset version with your account so you
          can change it or remove it in My Data. The public sees totals. Level-matched A/B results determine model
          rankings.
        </p>
      </Section>
    <Section id="privacy-optional-activity-monitoring">
      <p>
        Activity monitoring is optional. It stays off until you switch it on, by itself or with “Enable all”, and press
        “Confirm”. If you enable it, the project admin can link an account label or optional nickname to first-party
        page visits, the Tournament tab, test mode, whether a test is active, and event times. The site records a
        page-visit event and sends an active-page heartbeat about every 30 seconds. Entries are kept for 30 days, then
        removed the next time the monitoring service runs; opting out deletes them immediately. This does not record
        typed text, form contents, keystrokes, audio, activity outside this site, raw IP addresses, or device
        fingerprints. The one exception is the owner’s own YinYangEQ account: its activity and synced data are kept
        indefinitely, also after its monitoring is turned off, stay privately viewable to that account and the admin,
        are left out of permanent archives, and are erased only after a separate confirmation. Monitoring is not
        backfilled for activity before you opt in. You can change this choice in <a href="/my-data">My Data</a>
        .
      </p>
    </Section>
    <Section id="privacy-long-term-retention">
      <p>
        We keep all valid comparisons long term, including repeated answers, for the stated ranking, validation and
        project research purposes. Repeated answers can help assess consistency and changes over time. A new calendar
        year, a period of inactivity or a small number of users does not itself trigger deletion or restart the study.
        There is no automatic deletion solely because a submission reaches a particular age. We review whether retention
        is still needed annually. This review is not an automatic expiry: continued study, validation and comparison
        between study periods can justify continued retention. Data no longer needed is deleted or anonymised. This is
        not a promise to retain every record forever.
      </p>
      <p>
        Access cookies and data-management sessions have separate expiry dates. Expiry or inactivity does not itself
        erase submissions. We do not sell participant data or use it for advertising.
      </p>
    </Section>
    <Section id="privacy-delete-individual-submissions-or-all-linked-data">
      <p>
        Use <a href="/my-data">My Data</a> to delete an individual submission or all data linked to your verified
        sign-in. No reason is required. Individual comparison deletion also removes its linked owned comparison records,
        associated admin notes and applicable uploaded file bytes. Current rankings recalculate after deletion. Deleting
        a submission does not withdraw your participation agreement or create an access penalty.
      </p>
      <p>
        Deleting all linked data removes linked submissions, associated admin notes, contributed measurement bytes,
        privacy settings, data sessions and your {invites === null ? "access to this site" : invites ? "tester invitation" : "browser access"}
        . Your synced account copy, phone app preset backups, public username, ranked scores and recovery code are erased
        too, and every linked browser and phone is signed out. It also clears this browser’s saved site data. Sharing again requires valid access and the
        current participation agreement. It does not create a deletion-based blacklist.
      </p>
      <p>
        Older submissions without verified ownership may require admin assistance. We do not assign ownership based only
        on a supplied browser identifier. Contact the admin if your data is missing, you lose access, or you need help
        exercising privacy rights. Do not send passwords or access credentials.
      </p>
    </Section>
    <Section id="privacy-what-remains-after-deletion">
      <p>
        A separate admin-only operational history records coarse UTC dates, broad site-wide ranking-change causes and
        scoring-method versions. It contains no participant or record identifiers, affected targets, counts, exact event
        times, erased choices or before-and-after scores. It cannot reconstruct a deleted submission or attribute a
        target’s movement to a particular person.
      </p>
      <p>
        The admin retains private daily UTC totals of deleted database records by category, such as votes, descriptions,
        uploaded file chunks and admin notes. These totals do not contain account, browser, submission or request
        identifiers; deleted choices or content; deletion reasons; actor identities; or exact timestamps. Counts are
        combined for each date and category rather than saved as individual deletion events. They count records, not
        people, and cannot restore deleted records. We do not publish these totals, because small counts and outside
        information can still reveal activity.
      </p>
      <p>
        The full private research dataset is separate from any permanent statistical archive. Private analyses can use
        all valid repeat observations while accounting for repeated participation. Exact summaries, small-group tables
        and browser-linked records are not assumed anonymous. They are recalculated from retained data after deletion
        and moderation, rather than saved as hidden permanent copies.
      </p>
      <p>
        We create protected statistical results for public target-pair studies planned before their collection window.
        All valid repeated decisive comparisons in the planned window contribute to each eligible account’s average,
        with equal account weight. Open choices, ties, checks, shared-admin and unverified legacy records are excluded
        from this archive mechanism, while remaining in the private research dataset unless erased. Only post-notice
        submissions from accounts still participating at sealing are eligible. No original comparison is discarded from
        private retention because of this calculation.
      </p>
      <p>
        The saved result contains only a public study identifier, method and privacy settings, a rounded approximate
        preference and a conservative uncertainty range, or an inconclusive result. It contains no
        account/browser/record identifiers, membership lists, exact participant or comparison counts, individual
        timestamps, music metadata, uploaded files, free text or participant-level hashes. The range has at least 95%
        coverage for privacy noise and rounding about the observed account mean; it is not a population confidence
        interval. Even an empty source can yield a noisy estimate, so an output is not proof that anyone participated.
        Tiny studies can be uninformative.
      </p>
      <p>
        Saved results survive later source deletion and are never regenerated. Records deleted or withdrawn before
        sealing are excluded; sealing is not triggered by deletion. An immutable global ledger records public
        study/release information and privacy allocations, not participants. Its decreasing allocation schedule bounds
        this archive program’s cumulative add/remove-account privacy parameter by ε ≤ 25/16, δ=0, across future
        releases; previously saved v1 costs are additional. Multiple accounts for one person weaken account-level
        protection. Growth, account deletion and new years do not reset this ledger. Later releases have more noise and
        need more data for useful precision. These safeguards are not an independent legal certification of anonymity or
        a guarantee of zero inference risk, and do not cover the site’s separate live rankings or private admin views.
      </p>
      <p>
        The source records remain private to authorised admins and hosting providers for operating this project. Hosting
        the site does not make participant records public or grant unrestricted sharing rights. The shareable download
        contains only the saved protected result and its public study plan. Sharing raw participant records with other
        people is outside this notice and requires a separately established purpose and lawful basis. Assess the release
        context before external publication; do not share live small-group summaries as if they were anonymous.
        Identifying data is not exempt from deletion merely because it was copied into a report.
      </p>
      <p>
        Deletion applies to the active database and the browser performing it. Copies downloaded or saved elsewhere
        cannot be remotely erased. Hosting backups have separate retention and recovery arrangements; we do not promise
        immediate backup erasure. Contact us for current backup details. Restoring a backup must not return erased
        personal data to ordinary use.
      </p>
    </Section>
    <Section id="privacy-optional-historical-review-and-retrospective-studies">
      <p>
        Additional optional notice: retrospective-2026-10-18-v1. Older submissions are not automatically assigned to
        whoever supplies a browser or record ID. You can request independent admin review of specific old comparisons,
        including when you want to recover them for deletion. Requests, verification context, decisions and ownership
        links remain private and are erased with associated source records or your linked account data.
      </p>
      <p>
        Approval establishes ownership for data management; it does not grant archive permission. You can explicitly opt
        into an individual historical study in the shared data choices form after reviewing its question and
        permanent-result notice. My Data links to that same form. Declining or withdrawing this optional permission does
        not restrict listening access. Only independently verified historical comparisons from eligible accounts with
        active participation and current optional study permission qualify. Public browser accounts and invitation
        accounts can qualify under the same consent and ownership rules; shared admin histories are excluded. All
        genuine eligible repeats contribute to each account’s average; explicitly linked copies of the same answer count
        once. Historical timestamps and acknowledgements are never backdated.
      </p>
      <p>
        Retrospective studies use a fixed historical cutoff and at least seven days for participant review, then share
        the same immutable privacy ledger, uncertainty mechanism and no-reroll rules as prospective studies. Erasure,
        moderation and withdrawal before sealing exclude affected originals. After sealing, protected results can remain
        while originals, associated verification notes and account permission records remain subject to erasure. No
        source dataset or membership list is saved as part of the permanent result.
      </p>
    </Section>
    <Section id="privacy-personal-tournament">
      <p>
        The personal tournament saves target choices, recording references and progress in this browser. Choices stay in
        this browser until you agree to share your listening results. “Enable all” includes {DATA_CHOICES.personalResults.name}, which
        covers private admin research and reviewed Community group summaries. You can turn it off in your data choices
        and keep using the listening tools. If you agreed before this choice was part of the agreement, your saved
        choice stays as it is and you are asked once. Validation checks still govern Community results. Shared records
        contain target IDs, preference or tie, headphone category, setup fingerprint, site recording ID or a random
        reference for uploaded music, playback intervals, tournament phase, round number and candidate-pool context,
        linked to verified sign-in ownership. No raw measurement, uploaded audio, uploaded-song filename or
        uploaded-file fingerprint is sent through this personal research option. Personal playback also saves loudness,
        channel-matching and Headphone Sides settings. Uploaded files must be reselected after reloading; content fingerprints
        distinguish files and stay in browser storage unless you separately opt into private account sync, and cannot
        establish that different versions are different songs. This adaptive dataset is analyzed separately from ranked
        comparisons and excluded from permanent statistical releases. Turning sharing off stops future submissions
        without restricting Personal Tournament; earlier contributions remain until erased in My Data. Past browser
        choices are never backfilled. Explicit browser Sync includes saved personal runs in its temporary transfer
        payload; local JSON exports stay under your control. Clear saved browser data in My Data removes local personal
        progress. Protected audio retains the existing participation and access requirements.
      </p>
    </Section>
    <Section id="privacy-personal-research-sharing-optional-community-pilot">
      <p>{COMMUNITY_NOTICE}</p>
      <p>
        Review {DATA_CHOICES.personalResults.name} alongside comparison sharing, monitoring, music details, historical
        studies and file-specific contribution approvals on the <a href="/participation?review=1&return_to=/my-data">data choices page</a>
        . Private-only historical choices are never backfilled. Reference assignment IDs are for your own saved checks,
        not public account identifiers. Internal completion and coverage diagnostics remain admin-only.
      </p>
    </Section>
      <Section id="privacy-guided-tuning">
        <p>
          Notice: {GUIDED_RESEARCH_NOTICE_VERSION}
          . The session you are working on stays in this browser.
          Device Sync does not copy it. EQs you choose to save to My Collection are part of your saved EQs and can sync
          to devices you have approved, if Sync is on.
        </p>
        <p>
          If you agreed to take part on or after {new Date(GUIDED_AGREEMENT_FROM).toLocaleDateString(
            "en-US",
            { dateStyle: "long", timeZone: "UTC" }
          )}
          , when the agreement began to name Guided runs, each result you finish is saved as one record for private
          project research, where the admin can see it.
          If you agreed earlier, Guided tuning asks you once in each browser, and nothing is sent unless you agree there. If you do not take part, nothing is sent.
          Tuning, saving and downloading work the same either way. The record holds the record version; your starting
          point (a public target’s ID and name, “headphones as they are”, or only the fact that you used a target kept
          in your browser); your headphone model if you chose it from our catalog, or only the fact that you used your
          own measurement; whether your headphones are in-ear or over-ear, taken from the measurement you chose, or that
          this is not known; whether left and right were swapped or a side’s polarity was inverted; whether you tuned with pink noise, which Listening Pool recording you used, or only the
          fact that it was your own audio, and whether you changed the song partway; the frequency and gain of
          every band after each setting you confirmed, in order, including steps you repeated;
          both of your tries at each band, which try you kept, and whether you chose it blind or the two agreed; which
          sound you kept; the curve your bands make, as {GUIDED_RESEARCH_CURVE_POINTS} points;
          the EQ on your result screen, with its filters and preamp; and each blind round’s hidden letter and choice
          (your tuning, the starting sound or no preference) with the loudness-matching difference.
          It does not include your audio, audio fingerprints, file names, song tags, your headphone measurement or
          private target curves. If you started from a target kept in your browser,
          the EQ is left out too, because its filters follow that target. The record is linked to your verified sign-in.
          Keeping a different sound for the same result replaces its record. Tuning again, or changing the song after a
          result, adds another. Runs made before this notice, unfinished runs, and admin and test accounts are not
          included.
        </p>
        <p>
          Delete a run in <a href="/my-data">My Data</a>
          , where it is listed as a Guided tuning session. A deleted result is not saved again. Withdrawing from
          participation stops new records. Deleting all linked data removes it too. Deletions are counted in private
          daily totals, as described above.
        </p>
      </Section>
      <Section id="privacy-saved-eqs">
        <p>
          Notice: {SAVED_EQ_NOTICE_VERSION}
          . Saving an EQ always keeps it in this browser, and in your synced devices if Sync is on. If you agreed to
          take part on or after {new Date(SAVED_EQ_AGREEMENT_FROM).toLocaleDateString(
            "en-US",
            { dateStyle: "long", timeZone: "UTC" }
          )}
          , when the agreement began to name saved EQs, each EQ you save from Quick AutoEQ or Advanced tuning is also
          copied for private project research, where the admin can see it. If you agreed earlier, you are asked once in
          each browser after you save one, and nothing is sent unless you agree there. If you do not take part,
          nothing is sent.
        </p>
        <p>
          The copy holds the filters and preamp; the public target’s ID, name and creator, or that you started from your
          headphones as they are; your adjustments and the curve they make; the fitter, its version and the sample rate;
          your headphone model if you chose it from our catalog; whether left and right were swapped or a side’s
          polarity was inverted; and whether you saved it in Quick AutoEQ or Advanced tuning. It does not include the EQ’s name, your headphone measurement, Channel Match or music. EQs made for a
          target kept in your browser or a local AutoEq curve are not copied, and neither are edits of a saved EQ whose
          public target we don’t know, uploaded EQs, or saves from admin and test accounts.
        </p>
        <p>
          The copy is linked to your verified sign-in. Each save adds one. Deleting or changing the EQ in My Collection
          does not change the copy. Delete copies in <a href="/my-data">My Data</a>
          . Withdrawing from participation stops new ones, and deleting all linked data removes them too.
        </p>
      </Section>
      <Section id="privacy-optional-private-account-sync">
        <p>
          Account sync is optional, off by default, and managed in the shared <a href="/participation?review=1&return_to=/account-sync">
            data
          choices form</a>
          . Comparison/research participation does not by itself authorize sync.
        </p>
        <p>
          When enabled, the server and explicitly approved browsers keep private copies of saved results,
          measurements/curves, custom targets, saved EQs, Personal progress, tuning/display preferences and song
          preferences. Account consent choices and device names are shared account settings. Already-saved music
          fingerprints, metadata and segment/comparison records are included. Music/audio bytes, browser file handles,
          credentials, active playback and admin tests are excluded. You must select uploaded music again on each
          browser; Sync never accepts audio uploads. Source server submissions stay private and ownership/erasure checks
          apply. Sync does not grant public publication or research permissions.
        </p>
        <p>
          Use <a href="/account-sync">Sync settings &amp; devices</a> to name browsers, add private notes, check last
          confirmed data/consent matches, pause/resume particular devices or disconnect them. Linking uses a ten-minute,
          one-use code and confirmation numbers on an already approved browser. The receiving browser explicitly
          approves account access and shared data/deletion controls. Compatible existing data merges; conflicting values
          wait for review.
        </p>
        <p>
          Turning sync off stops new uploads/downloads and retains existing copies. Disconnecting stops future account
          access but cannot remotely erase copies already saved on that device. Fresh approval is required to reconnect.
          Offline changes remain local and merge after reconnecting; deletions and account reset epochs prevent stale
          approved copies from silently restoring erased owned submissions. Private account copies remain until
          explicitly deleted in My Data.
        </p>
        <p>
          Saved results and measurements sync in verified pieces, without a 512 KB total-history cap or a requirement
          that one measurement fit in one database row. Transfers can resume after interruption. The account switches to
          the new copy only after every piece is checked; unchanged sections can be reused. The merge cache uses browser
          IndexedDB rather than doubling history inside localStorage. Browser storage capacity, connectivity and service
          protections still apply. If the same thing was changed in both copies, that kind of data waits for your choice
          and the rest still syncs. Entries that an earlier account submitted stay in the browser that holds them.
          Malformed or unsavable data pauses sync with a visible error and leaves existing copies intact. There is no
          silent truncation. Original audio is never uploaded by these controls. Clearing this browser’s site data pauses
          its sync and retains the account copy unless you separately delete it.
        </p>
      </Section>
    <Section id="privacy-participant-device-sync-status">
      <p>
        Approved account devices can confirm that their saved site data and account consent match the current account
        copy. We store their last confirmation time, sync revision, content/consent digests and paused or conflict
        state. Optional device names and notes are private to the account and admin; no browser fingerprint or wider
        browsing history is collected. A recent confirmation does not certify an offline device’s current local state.
        This operational metadata is separate from optional activity monitoring and is removed with explicit account
        erasure.
      </p>
    </Section>
      <Section id="privacy-optional-listener-nickname">
        <p>
          You may choose a nickname in My Data; a real name or email address is not requested. The nickname is stored
          with your browser account and is shared across browsers you explicitly link through Sync browsers. Only you
          and authorised admins can see it. Admins can associate it with your owned submissions and, if separately
          enabled, your activity records. It does not verify identity or listening, enable monitoring, or change ranking
          weight. You can edit or remove it in My Data. Deleting all linked data also deletes the nickname. Clearing
          browser storage alone does not remove it.
        </p>
      </Section>
    <Section id="privacy-shareable-shootouts">
      <p>
        Anyone can create a <a href="/share-shootout">shareable shootout</a> without signing in, and anyone with its
        link can take part without agreeing to the research notice above, because these runs are anonymous and separate
        from rankings and comparison data. A run stores only the A/B picks, the hour it finished, an optional
        listening-setup answer, whether the listener showed the curves, and which test sound played. It stores no IP
        address, cookie, account, device information or exact time, and it never enters Research Rankings or
        Community Preferences. The site’s general abuse protection briefly counts hashed requests to limit spam, as it
        does everywhere. Audio files a listener chooses to play are processed in their browser and are not uploaded.
      </p>
      <p>
        Whoever holds the private results link sees the combined results and the anonymous runs, and can delete the
        shootout at any time. Results are not shared with the project owner unless that person turns on sharing on their
        results page; they can turn it off again, and the owner then stops seeing it (anything already exported cannot
        be recalled). A shootout stops being available 180 days after it was created or its results page was last
        opened. It and its runs are then removed the next time anyone creates a shareable shootout or opens an expired
        one. Because
        nothing identifies a listener, a single listener’s run cannot be located or deleted individually.
      </p>
    </Section>
    <Section id="privacy-ear-practice">
      <p>
        Beginner, Intermediate and free Advanced practice use local scores. Joining the Peak and Dip Ranked Listening
        Challenge publishes your chosen username or a generated anonymous listener label, highest level cleared, wins,
        losses, win rate and frequency accuracy. Your level also contributes to the player distribution. Every started
        ranked challenge counts; an unfinished or discarded round counts as a loss with zero accuracy until an answer is
        submitted. We retain the current challenge and its latest answer for resuming and review, and accumulated scores
        for the rankings.
      </p>
      <p>
        Ranked records stay linked to your existing private participant ID, visible to the site admin, including when
        you use an anonymous label or change your name. Audio and headphone measurements are not collected by the
        rankings. Change your public username or withdraw all ranked scores in <a href="/my-data">My Data</a>. Deleting all linked data also removes ranked challenge records.
      </p>
    </Section>
    <Section id="privacy-linked-android-apps">
      <p>
        If Sync is on, you can link YYEQ 5K or YYEQ PhoneEQ by comparing a code and approving it in your browser. Each
        app is approved separately. A linked app keeps a copy of what it reads on the phone, so it works offline.
      </p>
      <p>
        PhoneEQ can read the names and settings of your saved EQs, with their channel matches. It cannot change your
        library or read your measurements, votes or listening history. YYEQ 5K can read your saved EQs, measurements and
        channel matches, read target ranks from synced Personal Tournaments if you approve that, and save the presets
        and measurements you choose.
      </p>
      <p>
        We store which account and browser approved each link, when, the name you give the phone if you choose one, and
        a hash of the app’s private key. The app does not send the phone’s model. Cloudflare processes network
        information, including IP addresses, when an app connects. Disconnect in the app, for each phone under <a href="/companion-link">Linked
        phones</a>
        , or by removing the browser that approved it. Disconnecting ends the app’s access at once and deletes the
        phone’s name and link date. If the link was recent or its date was not recorded, a
        used-up marker with the account, browser and key hash stays so that the same code cannot be approved again. It
        stops working after 12 minutes and is deleted the next time anyone links or disconnects a phone. EQs already
        saved on the phone stay there until you delete them in the app.
      </p>
    </Section>
    <Section id="privacy-android-reporting">
      <p>
        Companion and PhoneEQ send a support report only when you tap <strong>Send report</strong>
        . Review the diagnostics first and leave sensitive information out of the optional description. The report
        includes the app and build, phone model, Android version, and relevant EQ, device connection, or playback
        diagnostics. A random installation identifier helps prevent repeat submissions and verify deletion. The
        reporting service stores a hash of that identifier. Cloudflare processes network information, including IP
        addresses, to operate the service and limit abuse.
      </p>
      <p>
        Yin Yang EQ Lab uses reports to investigate problems and follow up in <strong>My reports</strong>
        . The Lab keeps diagnostics and your description private. A maintainer can open a public GitHub issue with the
        app name, build number, and prepared status updates. Anyone can see that summary.
      </p>
      <p>
        Private reports expire 90 days after the first submission. To delete yours earlier, open <strong>Report a bug</strong>
        , then <strong>My reports</strong> and <strong>Delete a report</strong>
        . This removes your private submission and access to its updates. When multiple installations share a case,
        other reporters keep their submissions. Public GitHub summaries remain visible. Cloudflare recovery copies may
        retain earlier data for up to 30 additional days.
      </p>
      <p>
        For help with Android report access, correction, or deletion, email <a href="mailto:yinyangeqlab@gmail.com">yinyangeqlab@gmail.com</a>
        . Include the report number if available and keep your private report credential on your phone.
      </p>
    </Section>
    <Section id="privacy-access-storage-and-contact">
      <p>
        Authentication and data-management cookies support access and verified ownership. A data-management cookie lets
        this browser manage linked data for up to one year after ordinary listening access expires. Browser storage also
        holds local results, measurements, targets, EQ settings and acknowledgement choices. Clearing browser storage
        alone does not delete server submissions.
      </p>
      <p>
        The site runs on Cloudflare infrastructure. Hosting providers process requests and may handle operational
        metadata such as IP addresses under their own service arrangements. Individual records are available to
        authorised admins; the public research display uses aggregate rankings. Making source code public does not make
        the submission database public.
      </p>
      <p>
        For deletion assistance, access or correction requests, questions about retention, or other privacy concerns,
        email <a href="mailto:yinyangeqlab@gmail.com">yinyangeqlab@gmail.com</a>
        . Use email rather than a public GitHub issue for personal data. Applicable legal rights are not limited by this notice.
      </p>
    </Section>
  </main>;
}
