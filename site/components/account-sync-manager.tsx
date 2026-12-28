"use client";

import { useCallback, useEffect, useRef, useState } from 'react';
import AccountDeviceStatus from '@/components/account-device-status';
import { setAccountSyncActivity } from '@/lib/account-sync-activity';
import { moveMissingRowsLocked, readSyncBase, writeSyncBase } from '@/lib/account-sync-cache.mjs';
import { readAccountState, withoutErasedRows, writeAccountState } from '@/lib/account-sync-transfer.mjs';
import { ACCOUNT_ARRAY_KEYS, applyAccountValues, captureAccountValues, markOtherAccountRows, removedEntries, sectionChoices, syncBaseline } from '@/lib/account-sync.mjs';
import { loadError, saveError } from '@/lib/request-error';
import { savedSectionName, savedSectionSummary } from '@/lib/saved-section-summary';

type Cursor = { before: number; beforeId: string };
type Activity = { id: string; created_at: number; route: string; event_type: string };
type State = {
  enabled?: boolean; devicePaused?: boolean; protectedAccount?: boolean; accountKey?: string;
  epoch: string; revision: number; initialized: boolean; values: Record<string, string>;
  activity?: Activity[]; next?: Cursor | null;
};
type Values = Record<string, string>;
type Copies = { base: Values; local: Values; remote: Values };
type Choice = 'account' | 'browser' | 'merged';
type Entry = Record<string, unknown>;

/** The last synced copy, this browser's copy and the account copy, without submissions that were deleted since. */
async function currentCopies(data: State, local: Values, prior: State | null, fetcher: typeof fetch) {
  const { base, reset, deletion } = syncBaseline(prior, data);
  return { ...await withoutErasedRows({ base: base?.values ?? {}, local, remote: data.values, reset, deletion, everything: true }, fetcher), reset };
}

const time = (value: unknown) => typeof value === 'number' && value > 0 ? new Date(value).toLocaleString() : '';
function entryName(entry: unknown): string {
  if (!entry || typeof entry !== 'object') return String(entry).slice(0, 160);
  const row = entry as Entry;
  if (typeof row.entry === 'string') return row.entry || String(row.value);
  const pair = Array.isArray(row.pairNames) ? row.pairNames.join(' or ') : '';
  const words = [pair, row.name, row.title, row.label, row.targetName, row.device, row.reason].filter((word): word is string => typeof word === 'string' && !!word.trim());
  const id = row.id ?? row.context ?? row.recordId ?? row.sequence;
  return [...new Set([words.join(', ').slice(0, 160) || `Saved entry${id === undefined ? '' : ' ' + String(id).slice(0, 80)}`, time(row.createdAt)])].filter(Boolean).join(', ');
}
/** One version of an entry that was changed on both sides: only what the other version says differently. */
function versionText(version: unknown, other: unknown): string {
  if (version === undefined) return 'Removed.';
  if (other === undefined) return 'Still saved, and changed since the last sync.';
  if (!version || !other || typeof version !== 'object' || typeof other !== 'object') return JSON.stringify(version);
  const mine = version as Entry, theirs = other as Entry;
  return [...new Set([...Object.keys(mine), ...Object.keys(theirs)])].filter(key => JSON.stringify(mine[key]) !== JSON.stringify(theirs[key])).map(key => {
    const value = mine[key], label = key.replace(/([A-Z])/g, ' $1').toLowerCase();
    if (value === undefined || value === null || value === '') return `${label}: none`;
    if (/At$/.test(key) && time(value)) return `${label}: ${time(value)}`;
    if (Array.isArray(value)) return `${label}: ${value.length} ${value.length === 1 ? 'entry' : 'entries'}`;
    return typeof value === 'object' ? `${label}: different` : `${label}: ${String(value).slice(0, 160)}`;
  }).join('; ') + '.';
}
const losses = (copies: Copies, key: string, next: string | undefined) => ({
  browser: removedEntries(copies.local[key], next).map(entryName),
  account: removedEntries(copies.remote[key], next).map(entryName),
});
const BROWSER_LOSES = 'This browser loses:', ACCOUNT_LOSES = 'The account and its synced browsers lose:';

/** Everything that a button removes, in full, so that it can be read before the button is pressed. */
function ChoiceLosses({ copies, section, next }: { copies: Copies; section: string; next?: string }) {
  const lost = losses(copies, section, next);
  if (!lost.browser.length && !lost.account.length) return <p>No entry is removed.</p>;
  return <>{([[BROWSER_LOSES, lost.browser], [ACCOUNT_LOSES, lost.account]] as const).map(([title, names]) => names.length > 0 && <div key={title}>
    <p>{title}</p>
    <ul className="readable-copy-list">{names.map((name, index) => <li key={index}>{name}</li>)}</ul>
  </div>)}</>;
}

function SavedCopy({ value, section }: { value?: string; section: string }) {
  const summary = savedSectionSummary(value, section);
  return <div>
    <p>{summary.description}</p>
    {summary.entries.length > 0 && <ul className="readable-copy-list">
      {summary.entries.map((label, index) => <li key={index}>{label}</li>)}
    </ul>}
    {value !== undefined && <details><summary>Raw saved data</summary><pre>{value}</pre></details>}
  </div>;
}

export default function AccountSyncManager({ admin = false }: { admin?: boolean }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<State | null>(null);
  const [local, setLocal] = useState<Values>({});
  const [copies, setCopies] = useState<Copies>({ base: {}, local: {}, remote: {} });
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const reading = useRef<AbortController | null>(null);
  const endpoint = admin ? '/api/owner-research/yinyangeq/sync' : '/api/my-profile/sync?inspect=1';

  const load = useCallback(async (cursor?: Cursor) => {
    if (cursor && reading.current) return;
    reading.current?.abort();
    const controller = new AbortController();
    reading.current = controller;
    setLoading(true);
    setError('');
    if (!admin) setAccountSyncActivity('checking', 'Checking saved data…', 'review');
    const get: typeof fetch = (input, init) => fetch(input, { ...init, signal: controller.signal });
    try {
      const url = cursor
        ? (admin ? endpoint + '?' : '/api/my-profile/sync?activity=1&') +
          new URLSearchParams({ before: String(cursor.before), beforeId: cursor.beforeId })
        : endpoint;
      let result: State;
      if (admin || cursor) {
        const response = await get(url, { cache: 'no-store' });
        result = await response.json();
        if (!response.ok) throw Error((result as State & { error?: string }).error || 'Could not load saved data.');
      } else {
        result = await readAccountState(url, get, message => {
          if (!controller.signal.aborted) setAccountSyncActivity(message.startsWith('Downloading') ? 'downloading' : 'verifying', message, 'review');
        }) as State;
      }
      if (controller.signal.aborted) return;
      if (cursor) {
        setData(previous => previous && ({
          ...previous,
          activity: [...new Map([...(previous.activity || []), ...(result.activity || [])].map(row => [row.id, row])).values()],
          next: result.next,
        }));
      } else {
        const loaded = { ...result, values: result.values || {} };
        let compared: Copies = { base: {}, local: {}, remote: loaded.values };
        if (!admin) {
          await moveMissingRowsLocked(localStorage);
          let saved: Values = captureAccountValues(localStorage);
          if (loaded.enabled !== false) {
            const prior = await readSyncBase(localStorage).catch(() => null) as State | null;
            let found = await currentCopies(loaded, saved, prior, get);
            if (controller.signal.aborted) return;
            // Submissions of an earlier account and results that wait for an answer stay in this browser and are not compared.
            const other = !!found.elsewhere && !!loaded.accountKey && markOtherAccountRows(localStorage, loaded.accountKey, found.elsewhere, loaded.values);
            const waiting = !!found.missing && await moveMissingRowsLocked(localStorage, found.missing);
            if (other || waiting) {
              saved = captureAccountValues(localStorage);
              found = await currentCopies(loaded, saved, prior, get);
              if (controller.signal.aborted) return;
            }
            compared = found;
          }
          setLocal(saved);
        }
        setCopies(compared);
        setData(loaded);
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        setFeedback('');
        const message = loadError(cause, 'Could not load saved data.');
        setError(message.startsWith('Private test only:') ? 'Sync is unavailable in Private Test Mode. Your data stays in this browser.' : message);
      }
    } finally {
      if (reading.current === controller) {
        reading.current = null;
        setLoading(false);
        if (!admin) setAccountSyncActivity('idle', '', 'review');
      }
    }
  }, [admin, endpoint]);

  useEffect(() => {
    if (!open) return;
    let timer = setTimeout(() => void load(), 0);
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void load(), 750);
    };
    window.addEventListener('yinyang-data-changed', refresh);
    return () => {
      clearTimeout(timer);
      reading.current?.abort();
      reading.current = null;
      if (!admin) setAccountSyncActivity('idle', '', 'review');
      window.removeEventListener('yinyang-data-changed', refresh);
    };
  }, [admin, load, open]);

  async function resolveSection(key: string, choice: Choice) {
    if (!data || busy || loading) return;
    const next = sectionChoices(copies.base[key], copies.local[key], copies.remote[key])[choice];
    const lost = losses(copies, key, next);
    const warning = ([[BROWSER_LOSES, lost.browser], [ACCOUNT_LOSES, lost.account]] as const).filter(([, names]) => names.length)
      .map(([title, names]) => [title, ...names.slice(0, 10).map(name => '- ' + name), ...names.length > 10 ? [`and ${names.length - 10} more, listed on the page`] : []].join('\n'));
    if ((warning.length || next === undefined) && !window.confirm([next === undefined ? `Remove the section ${savedSectionName(key)}?` : `Continue with ${savedSectionName(key)}?`, ...warning].join('\n\n'))) return;
    setBusy(true);
    setError('');
    setFeedback('');
    setAccountSyncActivity('uploading', 'Saving your choice…', 'resolution');
    try {
      await navigator.locks.request('yinyang-account-auto-sync', async () => {
        if (captureAccountValues(localStorage)[key] !== local[key]) {
          throw Error('This browser’s copy changed. Reload the comparison before choosing.');
        }
        const prior = await readSyncBase(localStorage) as State | null;
        // This browser's copy can still hold submissions that were deleted. Choosing it must not bring them back.
        const now = await currentCopies(data, local, prior, fetch);
        const values = { ...now.remote };
        const chosen = sectionChoices(now.base[key], now.local[key], now.remote[key])[choice];
        if (chosen !== next) throw Error('Saved data changed since these copies were loaded. Reload the comparison before choosing.');
        if (chosen === undefined) delete values[key];
        else values[key] = chosen;
        const saved = await writeAccountState(data, values, fetch, message => {
          setAccountSyncActivity(message.startsWith('Verifying') ? 'verifying' : 'uploading', message, 'resolution');
        }) as State;
        const current = captureAccountValues(localStorage);
        if (current[key] !== local[key]) {
          throw Error('The browser copy changed while saving. Your new edits are still on this browser. Reload to review both copies.');
        }
        if (chosen !== local[key]) {
          if (chosen === undefined) delete current[key];
          else current[key] = chosen;
          applyAccountValues(localStorage, current);
        }
        // A decision acknowledges one section only. The other sections still need their original merge base.
        // After "delete all" they also need the identity of the earlier copy: it tells the next check what was erased.
        const earlier = now.reset ? prior : null;
        const base = { ...(earlier ? earlier.values : now.base) };
        // That check drops every section without rows that this base names, so a settled one is not named.
        if (chosen === undefined || earlier && !ACCOUNT_ARRAY_KEYS.includes(key)) delete base[key];
        else base[key] = chosen;
        await writeSyncBase(localStorage, { ...(earlier ?? saved), revision: -1, values: base });
      });
      setFeedback(`${savedSectionName(key)} updated.`);
      window.dispatchEvent(new Event('yinyang-data-changed'));
      // Without this the page asks for the choice again until the next ordinary check.
      window.dispatchEvent(new Event('yinyang-sync-check-now'));
    } catch (cause) {
      setError(saveError(cause, 'Your choice was not saved.', 'both copies'));
    } finally {
      setAccountSyncActivity('idle', '', 'resolution');
      setBusy(false);
    }
  }

  const { local: mine, remote: account } = copies;
  const sections = data ? [...new Set([...Object.keys(account), ...Object.keys(mine)])]
    .sort((first, second) => Number(account[second] !== mine[second]) - Number(account[first] !== mine[first])) : [];

  return <details className="profile-sync-manager" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{admin ? 'Private synced account data & activity' : 'Saved data and conflicts'}</summary>
    {open && <>
      <p>{admin || data?.protectedAccount ? 'Protected account data is retained until explicitly deleted.' :
        'Compare this browser’s saved data with the account copy. Differences that fit together are combined. You choose when both copies have a different version of the same entry.'}</p>
      {admin && <AccountDeviceStatus admin />}
      <button type="button" disabled={busy || loading} onClick={() => void load()}>{loading ? 'Loading…' : 'Reload saved copies'}</button>
      {error && <p role="alert">{error}</p>}
      {feedback && <p role="status">{feedback}</p>}
      {data?.enabled === false ? <p>{data.devicePaused ? 'Resume this browser to inspect saved copies.' : 'Turn on account sync in Data Choices to inspect saved copies.'}</p> : data && <>
        {!data.initialized && <p>Your account is waiting for its first sync.</p>}
        {data.initialized && !sections.length && <p>There’s no saved data to compare yet.</p>}
        {sections.map(key => {
          const name = savedSectionName(key);
          const differs = !admin && mine[key] !== account[key];
          const choices = sectionChoices(copies.base[key], mine[key], account[key]);
          return <details key={key} className="sync-saved-section">
            <summary>{name}{differs && <small className="sync-difference">Copies differ</small>}</summary>
            {differs ? <>
              {choices.rows ? <>
                <p>{choices.rows.length === 1 ? '1 entry is' : `${choices.rows.length} entries are`} different in the two copies. Your choice is only about {choices.rows.length === 1 ? 'this entry' : 'these entries'}, and the other version is not kept. All other changes and removals from both copies are combined.</p>
                <ul className="readable-copy-list">{choices.rows.map((row, index) => <li key={index}><strong>{entryName(row.account ?? row.browser)}</strong>
                  <br />Account copy: {versionText(row.account, row.browser)}
                  <br />Browser copy: {versionText(row.browser, row.account)}</li>)}</ul>
              </> : <p>{choices.merged !== undefined ? 'These copies fit together, so there is nothing to choose.' :
                account[key] === undefined || mine[key] === undefined ? 'Only one copy exists. Your choice applies to the whole section.' : 'These copies cannot be combined. Your choice applies to the whole section.'}</p>}
              <div className="sync-copies">
                <div><h3>Account Copy</h3><SavedCopy section={key} value={account[key]} />
                  {choices.merged === undefined && <><ChoiceLosses copies={copies} section={key} next={choices.account} />
                    <button disabled={busy || loading} onClick={() => void resolveSection(key, 'account')}>
                      {account[key] === undefined ? 'Remove this browser-only section' : 'Keep account copy'}
                    </button></>}
                </div>
                <div><h3>This Browser’s Copy</h3><SavedCopy section={key} value={mine[key]} />
                  {choices.merged === undefined && <><ChoiceLosses copies={copies} section={key} next={choices.browser} />
                    <button disabled={busy || loading} onClick={() => void resolveSection(key, 'browser')}>
                      {account[key] === undefined ? 'Add this browser’s copy to account' :
                        mine[key] === undefined ? 'Remove account section' : 'Keep browser copy'}
                    </button></>}
                </div>
              </div>
              {choices.merged !== undefined && <><ChoiceLosses copies={copies} section={key} next={choices.merged} />
                <button disabled={busy || loading} onClick={() => void resolveSection(key, 'merged')}>Combine both copies</button></>}
            </> : <SavedCopy section={key} value={account[key]} />}
          </details>;
        })}
        <details className="sync-activity-history">
          <summary>Private activity history</summary>
          <p>Activity is recorded while monitoring is enabled in Data Choices.</p>
          {data.activity?.length ? <ul>{data.activity.map(row =>
            <li key={row.id}><time dateTime={new Date(row.created_at).toISOString()}>{new Date(row.created_at).toLocaleString()}</time> {row.route} {row.event_type}</li>,
          )}</ul> : <p>No activity recorded.</p>}
          {data.next && <button type="button" disabled={loading || busy} onClick={() => void load(data.next!)}>Load older activity</button>}
        </details>
      </>}
    </>}
  </details>;
}
