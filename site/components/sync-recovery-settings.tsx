"use client";

import { browserSupportsWebAuthn, startRegistration, type PublicKeyCredentialCreationOptionsJSON } from '@simplewebauthn/browser';
import { useEffect, useRef, useState } from 'react';
import { loadError, saveError } from '@/lib/request-error';
import { useReturnFocus } from '@/lib/use-return-focus';
import { CopySyncValue, syncRecoveryRequest } from './sync-recovery-form';

type Settings = { available: boolean; reservedAccount: boolean; syncId: string | null; hasCode: boolean; passkeys: { id: string; label: string; createdAt: number }[] };
const endpoint = '/api/my-profile/sync-recovery';

export default function SyncRecoverySettings() {
  const [settings, setSettings] = useState<Settings>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [code, setCode] = useState('');
  const [label, setLabel] = useState('');
  const [confirmKey, setConfirmKey] = useState<string>();
  const [confirmCode, setConfirmCode] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const holdFocus = useReturnFocus(busy);

  useEffect(() => {
    let active = true;
    const load = () => void syncRecoveryRequest<Settings>(endpoint).then(data => { if (active) setSettings(data); }).catch(cause => {
      // The list of approved browsers above already says that this browser is signed out.
      if (active) setError((cause as { status?: number })?.status === 401 ? 'signed-out' : loadError(cause, 'Could not load Sync recovery settings.'));
    });
    load();
    // Recovery needs Sync, so the section follows when it is paused, resumed or turned on.
    window.addEventListener('yinyang-sync-permission-changed', load);
    return () => { active = false; window.removeEventListener('yinyang-sync-permission-changed', load); };
  }, []);

  async function update(action: 'enable' | 'new-code' | 'add-passkey' | 'remove-passkey', id?: string) {
    if (busy) return;
    holdFocus(() => title.current);
    setBusy(true);
    setError('');
    try {
      if (action === 'new-code') {
        const next = await syncRecoveryRequest<{ code: string }>(endpoint, { action });
        setCode(next.code);
        setSettings(current => current && { ...current, hasCode: true });
        setConfirmCode(false);
      } else if (action === 'add-passkey') {
        if (!browserSupportsWebAuthn()) throw new Error('Open Sync & Devices in a browser that supports passkeys.');
        const { options } = await syncRecoveryRequest<{ options: PublicKeyCredentialCreationOptionsJSON }>(endpoint, { action: 'start-passkey' });
        const credential = await startRegistration({ optionsJSON: options });
        setSettings(await syncRecoveryRequest<Settings>(endpoint, { action: 'finish-passkey', challenge: options.challenge, credential, label }));
        setLabel('');
      } else {
        setSettings(await syncRecoveryRequest<Settings>(endpoint, { action, id }));
        setConfirmKey(undefined);
      }
    } catch (cause) {
      const name = cause instanceof Error ? cause.name : '';
      if (name === 'NotAllowedError') setError('No passkey was saved. Try again when you are ready.');
      else if (name === 'InvalidStateError') setError('This device already has a passkey for this account.');
      else setError(saveError(cause, 'Could not update Sync recovery.', 'your recovery settings'));
    } finally {
      setBusy(false);
    }
  }

  return <section className="sync-recovery-panel" id="sync-recovery" aria-labelledby="sync-recovery-title">
    <h2 id="sync-recovery-title" ref={title} tabIndex={-1}>Account Recovery</h2>
    <p>Save a passkey to recover your account without typing a Sync ID. You can also keep a Sync ID and recovery code as a backup.</p>
    <a className="account-quiet-link" href="/sync-recovery">Recover an account</a>
    {!settings && !error && <p role="status">Checking recovery settings…</p>}
    {settings && !settings.available && <p>{settings.reservedAccount ? 'The reserved YinYangEQ account uses private recovery approvals.' : 'Enable Sync in Data Choices and use an approved browser to set up recovery.'}</p>}
    {settings?.available && !settings.syncId && <button type="button" disabled={busy} onClick={() => void update('enable')}>Set up recovery</button>}
    {settings?.syncId && <>
      <h3>Your Sync ID</h3>
      <CopySyncValue value={settings.syncId} label="Sync ID" />
      <h3>Recovery Code</h3>
      {code ? <div>
        <p>Save this code with your Sync ID somewhere you can access if you lose your devices. It’s shown once and can be used once.</p>
        <CopySyncValue value={code} label="recovery code" />
        <button type="button" onClick={() => setCode('')}>I’ve saved the code</button>
      </div> : confirmCode ? <div>
        <p>Generating a new code invalidates the code you saved earlier.</p>
        <div className="sync-recovery-actions">
          <button type="button" disabled={busy} onClick={() => void update('new-code')}>Generate new code</button>
          <button type="button" disabled={busy} onClick={() => setConfirmCode(false)}>Cancel</button>
        </div>
      </div> : <button type="button" disabled={busy} onClick={() => {
        if (settings.hasCode) setConfirmCode(true);
        else void update('new-code');
      }}>{settings.hasCode ? 'Replace recovery code' : 'Generate recovery code'}</button>}
      <h3>Passkeys</h3>
      {settings.passkeys.length > 0 && <ul className="sync-recovery-passkeys">{settings.passkeys.map(key => <li key={key.id}>
        <span>{key.label} <small>Added {new Date(key.createdAt).toLocaleDateString()}</small></span>
        {confirmKey === key.id ? <div className="sync-recovery-actions">
          <button type="button" disabled={busy} onClick={() => void update('remove-passkey', key.id)}>Remove passkey</button>
          <button type="button" disabled={busy} onClick={() => setConfirmKey(undefined)}>Cancel</button>
        </div> : <button type="button" aria-label={`Remove ${key.label}, added ${new Date(key.createdAt).toLocaleDateString()}`}
          disabled={busy} onClick={() => setConfirmKey(key.id)}>Remove</button>}
      </li>)}</ul>}
      <details>
        <summary>Add a passkey</summary>
        <label htmlFor="sync-passkey-name">Passkey name (optional)</label>
        <input id="sync-passkey-name" maxLength={60} autoComplete="off" disabled={busy} value={label} onChange={event => setLabel(event.target.value)} />
        <button type="button" disabled={busy} onClick={() => void update('add-passkey')}>Create passkey</button>
      </details>
    </>}
    {busy && <p role="status">Updating recovery settings…</p>}
    {error && error !== 'signed-out' && <p role="alert">{error}</p>}
  </section>;
}
