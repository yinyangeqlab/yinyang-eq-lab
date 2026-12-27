"use client";

import { startAuthentication, browserSupportsWebAuthn } from '@simplewebauthn/browser';
import type { PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/browser';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { captureAccountValues, unsentRecordIds } from '@/lib/account-sync.mjs';
import { readSyncBase } from '@/lib/account-sync-cache.mjs';
import { saveError } from '@/lib/request-error';
import { useReturnFocus } from '@/lib/use-return-focus';
import './sync-recovery.css';

export const groupSyncValue = (value: string) => value.toUpperCase().match(/.{1,4}/g)?.join('-') ?? '';

export async function syncRecoveryRequest<T>(url: string, body?: Record<string, unknown>): Promise<T> {
  const response = await fetch(url, body ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store',
  } : { cache: 'no-store' });
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { error?: unknown } | null;
    const error = body?.error;
    throw Object.assign(new Error(typeof error === 'string' ? error : 'Sync recovery is temporarily unavailable.'), { status: response.status });
  }
  return response.json() as Promise<T>;
}

export function CopySyncValue({ value, label }: { value: string; label: string }) {
  const [status, setStatus] = useState('');
  return <>
    <div className="sync-recovery-value">
      <code>{groupSyncValue(value)}</code>
      <button type="button" onClick={async () => {
        try { await navigator.clipboard.writeText(groupSyncValue(value)); setStatus('Copied.'); }
        catch { setStatus('Select and copy the displayed text.'); }
      }}>Copy {label}</button>
    </div>
    <span role="status">{status}</span>
  </>;
}

const endpoint = '/api/sync-recovery';
const pausedKey = 'yinyang-account-sync-paused';

export default function SyncRecoveryForm({ onRecovered, onCancel }: { onRecovered: (syncId: string) => void; onCancel?: () => void }) {
  const [method, setMethod] = useState<'passkey' | 'code'>('passkey');
  const [syncId, setSyncId] = useState('');
  const [code, setCode] = useState('');
  const [accept, setAccept] = useState(false);
  const [disconnectOthers, setDisconnectOthers] = useState(false);
  const [reviewDisconnect, setReviewDisconnect] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [recovered, setRecovered] = useState<{ id: string; replacementCode: string | null; paused: boolean }>();
  const inFlight = useRef(false);
  const [shared, setShared] = useState(false);
  const holdFocus = useReturnFocus(busy);
  /** Sent with a saved code, so that asking again after a lost answer gives the same new code. */
  const request = useRef('');
  const pauseBefore = useRef<string | null | undefined>(undefined);
  const resultTitle = useRef<HTMLHeadingElement>(null);
  const disconnectToggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Browser storage can be read only after the page is mounted.
    try { setShared(unsentRecordIds(captureAccountValues(window.localStorage), {}).length > 0); } catch { /* Unreadable data is kept as it is. */ }
  }, []);
  useEffect(() => {
    if (recovered) resultTitle.current?.focus();
  }, [recovered]);

  async function recover(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || !accept) return;
    inFlight.current = true;
    holdFocus();
    setBusy(true);
    setError('');
    const common = { accept, disconnectOthers };
    let finalRequest = false;
    let previousPause: string | null = null;
    try {
      request.current ||= Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('');
      let proof: Record<string, unknown> = { action: 'use-code', syncId, code, request: request.current };
      if (method === 'passkey') {
        if (!browserSupportsWebAuthn()) throw new Error('Open this page in a browser that supports passkeys, or use your saved recovery code.');
        const { options } = await syncRecoveryRequest<{ options: PublicKeyCredentialRequestOptionsJSON }>(endpoint, { ...common, action: 'start-passkey' });
        const credential = await startAuthentication({ optionsJSON: options });
        proof = { action: 'finish-passkey', challenge: options.challenge, credential };
      }
      const store = window.localStorage;
      // After a lost answer the pause below is this form's own, not the listener's.
      previousPause = pauseBefore.current === undefined ? store.getItem(pausedKey) : pauseBefore.current;
      pauseBefore.current = previousPause;
      const baseExists = !!await readSyncBase(store).catch(() => true);
      const hasLocalData = baseExists || Object.keys(captureAccountValues(store)).length > 0;
      // Pause before a response can switch the session cookies for this browser and its other tabs.
      store.setItem(pausedKey, 'true');
      finalRequest = true;
      const recoveredAccount = await syncRecoveryRequest<{ syncId: string; replacementCode: string | null }>(endpoint, { ...common, ...proof });
      // Ordinary pages check only in a browser that is known to have an account.
      store.setItem('yinyang-account-sync-known', 'true');
      const paused = hasLocalData || previousPause === 'true';
      if (!paused) store.removeItem(pausedKey);
      setCode('');
      setRecovered({ id: recoveredAccount.syncId, replacementCode: recoveredAccount.replacementCode, paused });
    } catch (cause) {
      const failure = cause as Error & { status?: number };
      if (finalRequest && failure.status && failure.status < 500) try {
        if (previousPause === null) localStorage.removeItem(pausedKey);
        else localStorage.setItem(pausedKey, previousPause);
        pauseBefore.current = undefined;
      } catch { /* Leave sync paused if browser storage became unavailable. */ }
      setError(method === 'passkey' && failure.name === 'NotAllowedError'
        ? 'Passkey selection was cancelled or timed out. Try again or use your saved recovery code.'
        : saveError(failure, 'Recovery could not be completed. Try again.', 'Sync & Devices'));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  if (recovered) return <div className="sync-recovery-panel sync-recovery-done">
    <h2 ref={resultTitle} tabIndex={-1}>Sync Account Recovered</h2>
    <p>{recovered.paused ? 'Automatic browser sync is paused. Review this browser’s saved data in Sync & Devices before resuming.' : 'This browser can now restore the account’s synced data.'}</p>
    {disconnectOthers && <p>Previously linked devices were disconnected. Review your passkeys in Sync &amp; Devices and remove any you no longer trust.</p>}
    {recovered.replacementCode && <>
      <p><strong>Save this new recovery code with your Sync ID.</strong> It is shown once. Your previous code has been used.</p>
      <CopySyncValue value={recovered.id} label="Sync ID" />
      <CopySyncValue value={recovered.replacementCode} label="new recovery code" />
    </>}
    <button type="button" onClick={() => onRecovered(recovered.id)}>Continue</button>
  </div>;

  return <form className="sync-recovery-panel" onSubmit={recover} aria-label="Recover your Sync account">
    <fieldset disabled={busy}>
      <legend>Recovery method</legend>
      <label className="sync-recovery-choice"><input type="radio" name="recovery-method" checked={method === 'passkey'}
        onChange={() => { setMethod('passkey'); setCode(''); setError(''); }} /> Passkey</label>
      <label className="sync-recovery-choice"><input type="radio" name="recovery-method" checked={method === 'code'}
        onChange={() => { setMethod('code'); setError(''); }} /> Saved recovery code</label>
    </fieldset>
    {method === 'code' ? <>
      <label htmlFor="recover-sync-id">Sync ID</label>
      <input id="recover-sync-id" value={syncId} required maxLength={30} autoCapitalize="characters" autoComplete="off"
        spellCheck={false} disabled={busy} onChange={event => setSyncId(event.target.value)} />
      <label htmlFor="recover-sync-code">Your saved recovery code</label>
      <input id="recover-sync-code" type="password" value={code} required maxLength={48} autoComplete="off" disabled={busy}
        onChange={event => setCode(event.target.value)} />
      <p>Each code works once. If you recovered before, use the newer code you were shown then.</p>
    </> : <p>Use a saved passkey on this device or choose a nearby phone. If your browser shows a QR code, scan it with your phone’s camera.</p>}
    {shared && <p>Results shared from this browser stay with the account they were shared in. If you recover a different one, you can no longer delete them from this browser. Delete them in My Data first if you do not want to keep them.</p>}
    <label className="sync-recovery-choice"><input type="checkbox" required checked={accept} disabled={busy}
      onChange={event => setAccept(event.target.checked)} /> Use the recovered account in this browser. Keep this browser’s saved data for review.</label>
    {error && <p role="alert">{error}</p>}
    <div className="sync-recovery-actions">
      <button type="submit" disabled={busy}>{busy ? 'Verifying…' : `Recover with ${method === 'passkey' ? 'passkey' : 'code'}${disconnectOthers ? ' and disconnect devices' : ''}`}</button>
      {onCancel && <button type="button" disabled={busy} onClick={onCancel}>Back to device approval</button>}
    </div>
    <section className="sync-recovery-disconnect" aria-labelledby="sync-recovery-disconnect-title">
      <h2 id="sync-recovery-disconnect-title">Lost or Untrusted Devices</h2>
      {disconnectOthers ? <p role="status">Recovery will disconnect all previously linked devices.</p>
        : <p>You can remove access from other devices when you recover this account.</p>}
      <button ref={disconnectToggle} type="button" disabled={busy}
        aria-expanded={disconnectOthers ? undefined : reviewDisconnect}
        aria-controls={disconnectOthers ? undefined : 'sync-recovery-disconnect-options'} onClick={() => {
          if (disconnectOthers) setDisconnectOthers(false);
          else setReviewDisconnect(open => !open);
        }}>{disconnectOthers ? 'Keep linked devices' : 'Review device disconnection'}</button>
      <div id="sync-recovery-disconnect-options" hidden={!reviewDisconnect}>
        <p>Recovery will sign out every previously linked browser and disconnect all linked Android companions. Your saved account data will be kept. You’ll need to link trusted devices again.</p>
        <div className="sync-recovery-actions">
          <button className="sync-recovery-confirm-disconnect" type="button" disabled={busy} onClick={() => {
            setDisconnectOthers(true);
            setReviewDisconnect(false);
            disconnectToggle.current?.focus();
          }}>Confirm disconnection during recovery</button>
          <button type="button" disabled={busy} onClick={() => {
            setReviewDisconnect(false);
            disconnectToggle.current?.focus();
          }}>Cancel</button>
        </div>
      </div>
    </section>
  </form>;
}
