"use client";

import { useCallback, useEffect, useRef, useState } from 'react';
import AccountDeviceStatus from '@/components/account-device-status';
import { setAccountSyncActivity } from '@/lib/account-sync-activity';
import { readSyncBase, writeSyncBase } from '@/lib/account-sync-cache.mjs';
import { readAccountState, writeAccountState } from '@/lib/account-sync-transfer.mjs';
import { applyAccountValues, captureAccountValues } from '@/lib/account-sync.mjs';
import { savedSectionName, savedSectionSummary } from '@/lib/saved-section-summary';

type Cursor = { before: number; beforeId: string };
type Activity = { id: string; created_at: number; route: string; event_type: string };
type State = {
  enabled?: boolean; devicePaused?: boolean; protectedAccount?: boolean; accountKey?: string;
  epoch: string; revision: number; initialized: boolean; values: Record<string, string>;
  activity?: Activity[]; next?: Cursor | null;
};

function SavedCopy({ value }: { value?: string }) {
  const summary = savedSectionSummary(value);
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
  const [local, setLocal] = useState<Record<string, string>>({});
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
        if (!admin) setLocal(captureAccountValues(localStorage));
        setData({ ...result, values: result.values || {} });
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        const message = (cause as Error).message;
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

  async function resolveSection(key: string, useAccount: boolean) {
    if (!data || busy || loading) return;
    if ((useAccount ? data.values[key] : local[key]) === undefined && !window.confirm(useAccount
      ? 'Remove this section from this browser? There is no saved copy in your account.'
      : 'Remove this section from the account and its synced browsers? This browser has no saved copy.',
    )) return;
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
        const values = { ...data.values };
        const chosen = useAccount ? data.values[key] : local[key];
        if (chosen === undefined) delete values[key];
        else values[key] = chosen;
        const saved = await writeAccountState(data, values, fetch, message => {
          setAccountSyncActivity(message.startsWith('Verifying') ? 'verifying' : 'uploading', message, 'resolution');
        }) as State;
        const current = captureAccountValues(localStorage);
        if (current[key] !== local[key]) {
          throw Error('The browser copy changed while saving. Your new edits are still on this browser. Reload to review both copies.');
        }
        if (useAccount) {
          if (chosen === undefined) delete current[key];
          else current[key] = chosen;
          applyAccountValues(localStorage, current);
        }
        // A decision acknowledges one section only. The other sections still need their original merge base.
        const base = prior?.epoch === saved.epoch && prior.accountKey === saved.accountKey ? { ...prior.values } : {};
        if (chosen === undefined) delete base[key];
        else base[key] = chosen;
        await writeSyncBase(localStorage, { ...saved, revision: -1, values: base });
      });
      setFeedback(`${savedSectionName(key)} updated.`);
      window.dispatchEvent(new Event('yinyang-data-changed'));
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setAccountSyncActivity('idle', '', 'resolution');
      setBusy(false);
    }
  }

  const sections = data ? [...new Set([...Object.keys(data.values), ...Object.keys(local)])]
    .sort((first, second) => Number(data.values[second] !== local[second]) - Number(data.values[first] !== local[first])) : [];

  return <details className="profile-sync-manager" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{admin ? 'Private synced account data & activity' : 'Saved data and conflicts'}</summary>
    {open && <>
      <p>{admin || data?.protectedAccount ? 'Protected account data is retained until explicitly deleted.' :
        'Compare this browser’s saved data with the account copy. Each choice applies to one whole section.'}</p>
      {admin && <AccountDeviceStatus admin />}
      <button type="button" disabled={busy || loading} onClick={() => void load()}>{loading ? 'Loading…' : 'Reload saved copies'}</button>
      {error && <p role="alert">{error}</p>}
      {feedback && <p role="status">{feedback}</p>}
      {data?.enabled === false ? <p>{data.devicePaused ? 'Resume this browser to inspect saved copies.' : 'Turn on account sync in Data choices to inspect saved copies.'}</p> : data && <>
        {!data.initialized && <p>Your account is waiting for its first sync.</p>}
        {data.initialized && !sections.length && <p>There’s no saved data to compare yet.</p>}
        {sections.map(key => {
          const name = savedSectionName(key);
          const differs = !admin && local[key] !== data.values[key];
          return <details key={key} className="sync-saved-section">
            <summary>{name}{differs && <small className="sync-difference">Copies differ</small>}</summary>
            {differs ? <div className="sync-copies">
              <div><h3>Account copy</h3><SavedCopy value={data.values[key]} />
                <button disabled={busy || loading} onClick={() => void resolveSection(key, true)}>
                  {data.values[key] === undefined ? 'Remove this browser-only section' : 'Keep account copy'}
                </button>
              </div>
              <div><h3>This browser’s copy</h3><SavedCopy value={local[key]} />
                <button disabled={busy || loading} onClick={() => void resolveSection(key, false)}>
                  {data.values[key] === undefined ? 'Add this browser’s copy to account' :
                    local[key] === undefined ? 'Remove account section' : 'Keep browser copy'}
                </button>
              </div>
            </div> : <SavedCopy value={data.values[key]} />}
          </details>;
        })}
        <details className="sync-activity-history">
          <summary>Private activity history</summary>
          <p>Activity is recorded while monitoring is enabled in Data choices.</p>
          {data.activity?.length ? <ul>{data.activity.map(row =>
            <li key={row.id}><time dateTime={new Date(row.created_at).toISOString()}>{new Date(row.created_at).toLocaleString()}</time> {row.route} {row.event_type}</li>,
          )}</ul> : <p>No activity recorded.</p>}
          {data.next && <button type="button" disabled={loading || busy} onClick={() => void load(data.next!)}>Load older activity</button>}
        </details>
      </>}
    </>}
  </details>;
}
