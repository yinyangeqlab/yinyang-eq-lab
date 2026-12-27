"use client";
import { ShootoutBallot, ShootoutVote } from "@/components/shootout-ballot";
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useConsentPrompt } from '@/components/use-consent-prompt';
import CommunitySharing from '@/components/community-sharing';
import CommunityMethod from '@/components/community-method';
import MusicPanel, { type MusicPanelHandle } from '@/components/music-panel';
import BeforeYouListen from '@/components/before-you-listen';
import { useListeningReminder } from '@/components/use-listening-reminder';
import type { PersonalSharingState } from '@/lib/personal-contribution-status';
import type { HeadphoneMeasurement } from '@/lib/measurement';
import type { Point } from '@/lib/curves';
import { listeningPool } from '@/lib/music-catalog';
import { matchedListeningProgress } from '@/lib/matched-listening';
import { communityEstimate } from '@/lib/community-estimator';
import { COMMUNITY_NOTICE, COMMUNITY_NOTICE_VERSION } from '@/lib/community-notice';
import { notifySharingChoicesChanged } from '@/lib/browser-data';
import { loadError, saveError } from '@/lib/request-error';
import { referenceRig, UNKNOWN_RIG } from '@/lib/reference-rig';
import ResearchHeader from '@/components/research-header';
import { DATA_CHOICES } from '@/lib/data-choices';
import './community.css';
/** The choice has one name everywhere. */
const SHARING = DATA_CHOICES.personalResults.name;
type Assignment = {
    id: string;
    ordinal: number;
    recordingId: string;
    pair: [
        string,
        string
    ];
    targets: {
        id: string;
        points: Point[];
    }[];
};
type Pick = {
    ordinal: number;
    a: string | null;
    b: string | null;
    result: 'a' | 'b' | 'tie' | 'skip';
};
type Reference = {
    block: string | null;
    setupFingerprint?: string;
    assignment?: Assignment;
    complete?: boolean;
    answered?: number;
    rounds?: number;
    /** Only for a finished block: the ten pairs, named, with the listener's answers. */
    picks?: Pick[];
};
type Progress = { key: string; value?: Reference; error?: string };
const ACTIVE_MEASUREMENT = 'target-lab-active-measurement';
/** A block belongs to one UTC calendar month. This is when the current month closes, in the listener's own time. */
function monthCloses() {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toLocaleString(
    undefined,
    { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }
  );
}
const rigText = (rig: string | undefined) => referenceRig(rig) === UNKNOWN_RIG ? 'rig unknown' : rig;
const curveName = (name: string | null) => name ?? 'A curve no longer listed';
const pickText = (pick: Pick) => pick.result === 'skip'
  ? 'Skipped'
  : pick.result === 'tie' ? 'Unsure / Tie' : `You picked ${curveName(pick.result === 'a' ? pick.a : pick.b)}`;
async function digest(value: unknown) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(value)));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}
/** What a block remembers of the headphones it was started with. The measurement itself stays on this device. */
const setupFingerprint = (measurement: HeadphoneMeasurement) => digest({
  measurement: measurement.points,
  type: measurement.type,
  rig: measurement.rig,
  loudness: '-16',
  channel: 'off'
});
/** One of the ten checks done without sharing: a random pair and song, never sent. */
function unsharedCheck(rows: { id: string; name: string; points: Point[] }[], ordinal: number): Reference {
    const first = Math.floor(Math.random() * rows.length), second = (first + 1 + Math.floor(Math.random() * (rows.length - 1))) % rows.length;
    const pair = [rows[first], rows[second]];
    return {
      block: 'unshared',
      answered: ordinal,
      rounds: 10,
      assignment: {
        id: `unshared-${ordinal}`,
        ordinal,
        recordingId: listeningPool[Math.floor(Math.random() * listeningPool.length)].url,
        pair: [pair[0].id, pair[1].id],
        targets: pair.map(row => ({ id: row.id, points: row.points }))
      }
    };
}
export default function CommunityPreferences() {
    const consent = useConsentPrompt(
      `${SHARING} adds your answers to our research, so it needs your agreement.`,
      { required: true }
    );
    // The same ten checks without sharing: pairs, answers and results stay on this page.
    const [unshared, setUnshared] = useState<{ rows: { id: string; name: string; points: Point[] }[]; picks: Pick[] } | null>(null);
    const [permission, setPermission] = useState<PersonalSharingState>({ enabled: false, token: null, state: 'checking' }), [measurements, setMeasurements] = useState<HeadphoneMeasurement[]>([]), [measurementId, setMeasurementId] = useState(''), [reference, setReference] = useState<Reference | null>(null), [preview, setPreview] = useState(false), [example, setExample] = useState(false), [exampleMode, setExampleMode] = useState('empty'), [busy, setBusy] = useState(false), [error, setError] = useState(''), [matched, setMatched] = useState(() => matchedListeningProgress([])), [side, setSide] = useState<0 | 1>(0), [progress, setProgress] = useState<Progress | null>(null);
    // Set when the open block was started with other headphones: the matching measurement, if it is still saved here.
    const [otherSetup, setOtherSetup] = useState<{ measurement?: HeadphoneMeasurement } | null>(null);
    const player = useRef<MusicPanelHandle>(null), unsharedRunning = useRef(false), setupKey = useRef(''), requestVersion = useRef(0), picksHeading = useRef<HTMLHeadingElement>(null);
    const reminder = useListeningReminder();
    useEffect(() => { unsharedRunning.current = !!unshared; }, [unshared]);
    const measurement = measurements.find(m => m.id === measurementId);
    const referenceMeasurement = useMemo(
      () => measurement
        ? { ...measurement, channelMatchMode: undefined, channelMatchPreset: undefined, leftPoints: undefined, rightPoints: undefined }
        : undefined,
      [measurement]
    );
    // The status box re-checks on every window focus; keep the last known answer meanwhile so the controls don't flicker away mid-click.
    const permissionChanged = useCallback(
      (p: PersonalSharingState) => {
        setPermission(current => p.state === 'checking' && current.state === 'ready' ? current : p);
        if (p.state === 'ready' && !p.enabled && !p.testOnly && !unsharedRunning.current)
        player.current?.pause(); }, []);
    useEffect(() => { try {
        const parsed = JSON.parse(localStorage.getItem('target-lab-measurements') || '[]'), rows: HeadphoneMeasurement[] = Array.isArray(parsed) ? parsed : [], active = localStorage.getItem(ACTIVE_MEASUREMENT) || '';
        // eslint-disable-next-line react-hooks/set-state-in-effect -- Bootstrap external browser/server state and expose loading or reset feedback before asynchronous completion.
        setMeasurements(rows);
        // The headphones last used here or on other pages, so a returning listener can resume at once.
        if (rows.some(row => row?.id === active)) setMeasurementId(active);
    }
    catch { } }, []);
    const progressKey = measurement && permission.enabled && !permission.testOnly
      ? `${measurement.type}|${referenceRig(measurement.rig)}`
      : '';
    useEffect(() => { if (!progressKey || !measurement || reference)
        return; let stopped = false; const query = new URLSearchParams({ type: measurement.type, rig: measurement.rig || '' });
        void fetch(`/api/community-preferences/reference?${query}`, { cache: 'no-store' })
          .then(async response => {
            const body = await response.json().catch(() => ({})) as Reference & { error?: string };
            if (!stopped) setProgress(
              response.ok
                ? { key: progressKey, value: body }
                : { key: progressKey, error: body.error || 'Your saved checks could not be loaded.' }
            );
          })
          .catch(() => { if (!stopped) setProgress({ key: progressKey, error: 'Your saved checks could not be loaded.' }); });
        return () => { stopped = true; }; }, [progressKey, measurement, reference]);
    const saved = progress?.key === progressKey ? progress : null;
    const finished = reference?.complete ? reference : !reference && saved?.value?.complete ? saved.value : null;
    const resumable = !reference && saved?.value?.block && !saved.value.complete ? saved.value : null;
    useEffect(() => { if (reference?.complete) picksHeading.current?.focus(); }, [reference?.complete]);
    // Each answer replaces the check and the button that was pressed, so the next one starts at its first line.
    const checkLine = useRef<HTMLParagraphElement>(null), startButtons = useRef<HTMLDivElement>(null), openCheck = reference?.assignment?.id;
    useEffect(() => { if (openCheck) checkLine.current?.focus(); }, [openCheck]);
    function leaveChecks() {
      requestVersion.current++; setBusy(false); player.current?.pause();
      setReference(null); setMatched(matchedListeningProgress([])); setPreview(false); setUnshared(null);
      requestAnimationFrame(() => startButtons.current?.querySelector<HTMLElement>('button:not([hidden], :disabled)')?.focus());
    }
    async function turnOn() { await consent.ask(() => void enableSharing()); }
    async function enableSharing() { setBusy(true); setError(''); try {
        // Turning sharing on starts a new consent record, so send it only when sharing is really off.
        const current = await fetch('/api/community-preferences/personal', { cache: 'no-store' }).then(r => r.ok ? r.json() as Promise<PersonalSharingState> : null)
          .catch(() => null);
        if (!current?.enabled) {
            const response = await fetch('/api/community-preferences/personal', { method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ enabled: true, acknowledged: true, noticeVersion: COMMUNITY_NOTICE_VERSION })
            }
            );
            if (!response.ok) throw Error(((await response.json().catch(() => ({}))) as { error?: string }).error
              || `${SHARING} was not turned on.`);
        }
    }
    catch (e) { setError(saveError(e, `${SHARING} was not turned on.`)); return; }
    finally { setBusy(false); }
    // Sharing is on from here. Telling other tabs must not make it look as if it failed.
    notifySharingChoicesChanged(); }
    async function call(body: unknown) { const version = ++requestVersion.current; setBusy(true); setError(''); setOtherSetup(null); try {
        const r = await fetch('/api/community-preferences/reference',
          { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
        ), b = await r.json() as Reference & {
            error?: string;
        };
        if (version !== requestVersion.current) return;
        // 410: these checks are closed for the month, so the open one can never be answered.
        if (r.status === 410) { setReference(null); setProgress(null); }
        if (!r.ok)
            throw Error(b.error || 'Could not save this check.');
        if (b.assignment && b.setupFingerprint !== setupKey.current) {
            const fingerprints = await Promise.all(measurements.map(setupFingerprint));
            if (version !== requestVersion.current) return;
            setOtherSetup({ measurement: measurements[fingerprints.indexOf(b.setupFingerprint ?? '')] });
            setReference(null);
            return;
        }
        setReference(b);
        setMatched(matchedListeningProgress([]));
    }
    catch (e) {
        if (version !== requestVersion.current) return;
        // Sending the same answer again is safe: the first one that was saved counts.
        setError(loadError(e, 'Could not save this check.'));
    }
    finally {
        if (version === requestVersion.current) setBusy(false);
    } }
    async function start(chosen = measurement) { await consent.ask(() => void runStart(chosen)); }
    async function runStart(measurement?: HeadphoneMeasurement) { if (!measurement)
        return;
          setUnshared(null);
          setReference(null);
          setMeasurementId(measurement.id);
          setupKey.current = await setupFingerprint(measurement);
          setPreview(false);
          try { localStorage.setItem(ACTIVE_MEASUREMENT, measurement.id); } catch { /* Preselection only. */ }
          await call({ action: 'start', headphoneType: measurement.type, rig:measurement.rig, setupFingerprint: setupKey.current });
        }
    function chooseSetup(id: string) {
        setMeasurementId(id);
        setError(''); setOtherSetup(null);
        // A finished shared block belongs to the headphones chosen before. Unshared picks exist only here, so they stay.
        if (reference?.complete && !unshared) { setReference(null); setProgress(null); }
    }
    async function startUnshared() {
        setError(''); setOtherSetup(null); setBusy(true);
        try {
            const response = await fetch('/api/targets?view=list');
            const rows = response.ok ? await response.json() as { id: string; name: string; points: Point[] }[] : [];
            if (!Array.isArray(rows) || rows.length < 2) throw Error('The curves could not be loaded. Try again.');
            setPreview(false);
              setMatched(matchedListeningProgress([]));
              setUnshared({ rows, picks: [] });
              setReference(unsharedCheck(rows, 0));
        } catch (cause) { setError(loadError(cause, 'The checks could not start.')); }
        finally { setBusy(false); }
    }
    async function answer(result: 'a' | 'b' | 'tie' | 'skip') {
      const snapshot = player.current?.snapshot();
      if (result !== 'skip'
        && (!snapshot || snapshot.heardA < 5 || snapshot.heardB < 5 || !matchedListeningProgress(snapshot.intervals).complete)) {
        setError('Listen to the same five seconds on A and B first.');
        return;
    } player.current?.pause(); if (preview) {
        setReference(null);
        setError('Preview finished. No answer was saved or sent.');
        return;
    } if (!reference?.assignment || !measurement)
        return; if (unshared) {
        const { ordinal, pair } = reference.assignment, name = (id: string) => unshared.rows.find(row => row.id === id)?.name ?? null;
        const picks = [...unshared.picks, { ordinal, a: name(pair[0]), b: name(pair[1]), result }];
        setError(''); setUnshared({ ...unshared, picks }); setMatched(matchedListeningProgress([]));
        setReference(
          picks.length < 10
            ? unsharedCheck(unshared.rows, ordinal + 1)
            : { block: 'unshared', complete: true, answered: 10, rounds: 10, picks }
        );
        return;
    }
      await call({
        action: 'answer',
        id: reference.assignment.id,
        headphoneType: measurement.type,
        rig:measurement.rig,
        setupFingerprint: setupKey.current,
        result,
        recordingId: snapshot?.recordingId,
        intervals: snapshot?.intervals || []
      });
    }
    async function previewCheck() {
        setError(''); setBusy(true);
        try {
            const response = await fetch('/api/targets?view=list');
            if (!response.ok) throw Error('Sample curves could not be loaded. Try again.');
            const rows = await response.json() as {id:string;points:Point[]}[];
            if (!Array.isArray(rows) || rows.length < 2) throw Error('Two sample curves are needed for this preview.');
            setPreview(true); setMatched(matchedListeningProgress([]));
            setReference({
              block:'preview-only',
              answered:0,
              rounds:10,
              assignment:{
                id:'preview-only',
                ordinal:0,
                recordingId:listeningPool[0].url,
                pair:[rows[0].id,rows[1].id],
                targets:rows.slice(0,2).map(row=>({id:row.id,points:row.points}))
              }
            });
        } catch (cause) { setError(loadError(cause, 'Preview unavailable.')); }
        finally { setBusy(false); }
    }
    const assignment = reference?.assignment;
    const refreshHeard = useCallback(() => { setMatched(matchedListeningProgress(player.current?.snapshot()?.intervals || [])); }, []);
    const referenceSongs = useMemo(() => assignment ? [assignment.recordingId] : [], [assignment]);
    const ready = !!assignment && matched.complete;
    const exampleRows = useMemo(() => { const ids = ['Example A', 'Example B', 'Example C']; if (exampleMode === 'empty')
        return communityEstimate(ids, []);
          const pairs = [[ids[0], ids[1]], [ids[0], ids[2]], [ids[1], ids[2]]];
          return communityEstimate(
            ids,
            Array.from(
              { length: 120 },
              (_, a) => ({
                subject: 'synthetic-' + a,
                trials: Array.from(
                  { length: 10 },
                  (_, i) => {
                    const p = (a + i) % 3, [left, right] = pairs[p];
                    return {
                      id: a + '-' + i,
                      pairIndex: p,
                      probability: 1 / 3,
                      a: left,
                      b: right,
                      result: exampleMode === 'ties' ? 'tie' as const : p === 1 ? 'b' as const : 'a' as const
                    };
                  }
                )
              })
            )
          );
        },
          [exampleMode]
        );
    return <main className="shell community-page">
      <div className="site-contents" inert={reminder.open}>
        <div className="content shootout-content community-content">
          <ResearchHeader section="community"/>
          <header>
            <h2 className="research-section-title">10 Blind Comparisons</h2>
            <p>
              Pick A, B or a tie for each pair. See the curves and your choices at the end. Your answers help us study
              preferences. Your measurement stays on this device.
            </p>
          </header>
          <p className="community-pilot-notice">
            <strong>Validation pilot</strong> · Group results stay hidden until independent listener validation and privacy review are done.
          </p>
          <CommunitySharing onChange={permissionChanged} returnTo="/community-preferences"/>
          <section className="community-panel">
            <h2>Your Checks</h2>
            {permission.state === 'ready' && !permission.enabled && !permission.testOnly && <div className="community-permission">
              <p>
                <strong>Turn on {SHARING} to add your answers to the study.</strong> You can also do ten checks
                without sharing. Those answers disappear when you leave this page.
              </p>
              <details><summary>What is shared</summary><p>{COMMUNITY_NOTICE}</p></details>
              <button disabled={busy} onClick={() => void turnOn()}>Turn on {SHARING}</button>
            </div>}
            <label>
              Headphone setup
              <select disabled={!!assignment || busy} value={measurementId} onChange={e => chooseSetup(e.target.value)}>
                <option value="">Choose a saved measurement</option>
                {measurements.map(m => <option key={m.id} value={m.id}>{m.name} · {rigText(m.rig)}</option>)}
              </select>
            </label>
            <div className="beginner-note" role="status">
              {!measurement
                &&<p>Choose your headphones first. <a href="/shootout?tab=measurements">Find a model or add a measurement</a>.</p>}
              {measurement && referenceRig(measurement.rig) === UNKNOWN_RIG
                && <p>This measurement doesn’t name its rig, so your checks join the “unknown rig” group.</p>}
              {permission.testOnly&&<p>This test account can preview a check but cannot contribute research answers.</p>}
            </div>
            {resumable
              && <p className="community-progress">
                {resumable.answered} of {resumable.rounds} done. Your progress is saved until {monthCloses()}
                .
              </p>}
            {!reference && saved?.error && saved.error !== error && <p role="status">{saved.error}</p>}
            {(!finished || unshared) && !assignment
              && <div className="community-actions" ref={startButtons}>
                {!permission.enabled && !permission.testOnly && permission.state !== 'checking'
                  && <button disabled={busy || !measurement} onClick={() => void startUnshared()}>Do ten checks without sharing</button>}
                <button hidden={!permission.enabled && !permission.testOnly} disabled={busy || !measurement || !permission.enabled || permission.testOnly} onClick={() => void start()}>{resumable ? `Resume · ${resumable.answered} of ${resumable.rounds} done` : 'Start ten checks'}</button>
                {permission.testOnly
                  && <button disabled={busy} onClick={() => void previewCheck()}>Preview a check · no contribution</button>}
              </div>}
            {otherSetup && <p role="status">
              {otherSetup.measurement
                ? `You started these checks with ${otherSetup.measurement.name}. Use the same headphones to continue.`
                : <>
                  These checks need the measurement they were started with, unchanged. It is not saved in this browser.
                  You can <a href="/my-data">delete this block in My Data</a> and start again.
                </>}
            </p>}
            {otherSetup?.measurement && <div className="community-actions">
              <button disabled={busy} onClick={() => void start(otherSetup.measurement)}>Continue with {otherSetup.measurement.name}</button>
            </div>}
            {finished && <section className="community-picks" aria-labelledby="community-picks-title">
              <h3 id="community-picks-title" ref={picksHeading} tabIndex={-1}>Your Picks</h3>
              <p>These are the pairs you compared, in order. Group results stay hidden until validation is done.</p>
              {finished.picks?.length
                ? <ol className="community-pick-list">
                  {finished.picks.map(pick => <li key={pick.ordinal}>
                    <strong>{curveName(pick.a)} vs {curveName(pick.b)}</strong>
                    <span>{pickText(pick)}</span>
                  </li>)}
                </ol>
                : <p>Your picks could not be loaded.</p>}
              {unshared
                ? <p>These answers were not saved or sent.</p>
                : <>
                  <p>New checks for this headphone setup open {monthCloses()}.</p>
                  <p className="community-after-picks">
                    <a className="community-action" href="/curve-credits">About these curves</a>
                    <a className="community-action" href="/my-data">Delete this block in My Data</a>
                  </p>
                </>}
            </section>}
            {assignment
              && <>
                <p ref={checkLine} tabIndex={-1}>
                  {preview
                    ? 'Test preview · no answer is sent'
                    : `${unshared ? 'Not shared · ' : ''}Check ${assignment.ordinal + 1} of ${reference?.rounds}`} · listen before choosing.
                </p>
                <div className="community-listen">
                  <button aria-pressed={side === 0} onClick={() => void player.current?.listen(0)}>Listen A <small>{matched.displaySeconds.toFixed(1)} / 5 s matched</small></button>
                  <button aria-pressed={side === 1} onClick={() => void player.current?.listen(1)}>Listen B <small>{matched.displaySeconds.toFixed(1)} / 5 s matched</small></button>
                </div>
                <div className={`community-match-status ${ready ? 'complete' : ''}`} role="status" aria-live="off">
                  <strong>Shared audio compared · {matched.displaySeconds.toFixed(1)} / 5 s</strong>
                  <progress aria-label="Source audio heard on both A and B" max={5} value={Math.min(5, matched.seconds)}/>
                  <span>
                    Only audio heard on both A and B counts. Different shared passages add together; replaying the same
                    passage does not add extra time.
                  </span>
                  <small>
                    A listened: {matched.heardA.toFixed(1)} s · B listened: {matched.heardB.toFixed(1)} s · {matched.segments.length} shared {matched.segments.length === 1 ? 'passage' : 'passages'}
                  </small>
                </div>
                <div className="music-panel-host">
                  <MusicPanel fixedReferenceProtocol
                    key={assignment.id}
                    ref={player}
                    beforePlayback={reminder.request}
                    pair={assignment.pair}
                    testMode="blind"
                    loudnessTarget="-16"
                    targets={assignment.targets}
                    suggestions={[]}
                    measurement={referenceMeasurement}
                    includedRecordingIds={referenceSongs}
                    consent={false}
                    onSideChange={setSide}
                    onHeard={refreshHeard}
                    onPassagePlay={() => void player.current?.playPassage()}
                  />
                </div>
                <ShootoutBallot>
          {(["a", "tie", "b"] as const).map(choice =>
            <ShootoutVote
              key={choice}
              choice={choice}
              locked={!ready || (!preview && !unshared && !permission.enabled)}
              disabled={busy}
              onClick={() => void answer(choice)}
            />
          )}
        </ShootoutBallot>
          <div className="community-actions">
            <button disabled={busy || !preview && !unshared && !permission.enabled} onClick={() => void answer('skip')}>Skip this check</button>
            <button onClick={leaveChecks}>{unshared || preview ? 'Stop' : 'Pause · progress is saved'}</button>
          </div>
        </>}
          {error && <p role="status">{error}</p>}
          <details className="community-reference-help">
            <summary>How the checks work</summary><p>Ten assignments are fixed before your answers. Compare at least
            five seconds of source audio on both sides. Shared passages can be separate sections of the song. Pause and
            resume in this account; keep the same setup. Skipping is allowed, but a block with skipped or missing
            answers is excluded from the primary complete-block estimate. We record that missingness for validation.
            </p>
            <p>
              Reference checks keep your selected headphone setup fixed for the block. Targets are not restricted to a
              headphone type or a source measurement. They use Listening Pool music, −16 LUFS source matching and
              channel correction off. Your measurement stays on this device. <a href="/shootout?tab=measurements">Add an
              upload or catalog measurement</a> first.
            </p>
            <p>
              Measurements that don’t name their rig are checked together in an “unknown rig” group. A block stays open
              until the end of the calendar month (UTC); after that, a new block starts with new pairs. When every pair
              has an answer, you see the curve names and your answers. Answers can’t be changed after that.
            </p>
          </details>
        </section>
          <section className="community-panel">
            <h2>Results Are Still Being Validated</h2>
            <p>
              Public numeric results are withheld while independent listener validation and privacy review are pending.
              We will show uncertainty and inconclusive results rather than promise a universal winner. Older
              private-only contributions stay private.
            </p>
            <button onClick={() => setExample(v => !v)}>{example ? 'Hide' : 'View'} simulated results layout</button>
            {example
              && <div className="community-example">
                <strong>Simulated example · no participant data</strong>
                <label>
                  Example scenario
                  <select value={exampleMode} onChange={e => setExampleMode(e.target.value)}>
                    <option value="empty">No evidence</option>
                    <option value="ties">All ties</option>
                    <option value="cycle">Preference cycle</option>
                  </select>
                </label>
                {exampleRows.rows.map(r => <p key={r.id}>
                  {r.id} · {r.state.replaceAll("-", " ")} · {r.score === null
                    ? "no estimate"
                    : `approximate band ${Math.floor(r.displayLower * 10) * 10}–${Math.ceil(r.displayUpper * 10) * 10}%`} · no rank assigned
                </p>)}
                {exampleRows.cycle && <p>Preferences form a cycle. No universal winner is claimed.</p>}
              </div>}
            <CommunityMethod />
          </section>
        </div>
        </div>
          {reminder.open && <BeforeYouListen skip={reminder.skip} onSkipChange={reminder.setSkip} onReady={reminder.ready} onCancel={reminder.dismiss}/>}
          {consent.dialog}
        </main>;
}
