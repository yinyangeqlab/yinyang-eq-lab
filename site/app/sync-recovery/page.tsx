"use client";

import SyncRecoveryForm from '@/components/sync-recovery-form';
import { navigateFresh } from '@/lib/browser-navigation';
import '../companion-link/link.css';

export default function SyncRecoveryPage() {
  return <main className="companion-approval">
    <a href="/account-sync">Sync &amp; devices</a>
    <h1>Recover your Sync account</h1>
    <p>Choose a saved passkey or enter your Sync ID and recovery code.</p>
    <SyncRecoveryForm onRecovered={() => navigateFresh('/account-sync?setup=1')} />
  </main>;
}
